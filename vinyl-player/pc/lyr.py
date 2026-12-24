# Тексты песен с видеокартой: когда поётся каждая строка (есть простой текст) или слова на слух (текста нет).
# Запускает lyr.mjs, общается с ним строками JSON (stdin → stdout). Сеть нужна только для первой загрузки моделей.
#   1) отделяем голос от музыки (Demucs, видеокарта);
#   2) GigaAM-v4 (Сбер, русский и английский) даёт для каждых 40 мс вероятность каждой буквы — на процессоре, это быстро;
#      другие языки — MMS (Meta);
#   3) ищем лучший путь по буквам текста (align). Путь может вернуться к любой строке или пропустить её (за штраф):
#      в простых текстах припев часто записан один раз, а поётся трижды;
#   4) текста нет — слова пишет Whisper large-v3 (видеокарта), а время строк — снова 2–3. Строки, которых GigaAM в голосе
#      не слышит, выбрасываем: так отсеиваются выдумки Whisper в проигрышах.
# Проверено на JamendoLyrics (песни с ручной разметкой каждой строки): см. README, раздел «Тексты».
# Вопрос:  {"id", "file", "text"?, "lang"?}
# Ответ:   {"id", "ok", "kind": "align"|"asr", "s": [[сек, строка]…], "q": оценка 0–1, "why"?, "sec": секунд работы}
import sys, os, json, re, time, subprocess, unicodedata
import numpy as np

SR = 16000
HOPS = {'giga': 640 / SR, 'mms': 320 / SR}  # длина кадра модели, с
MMS = '-aienoutsrmkldghybpwcvjzf\'qx'
IDX = {c: i for i, c in enumerate(MMS)}

# ---------- текст ----------
CYR = {'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l',
       'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch',
       'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya', 'і': 'i', 'ї': 'yi', 'є': 'ye', 'ґ': 'g', 'ў': 'u'}
LAT = {'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'đ': 'd', 'ł': 'l', 'þ': 'th', 'ð': 'd', 'ı': 'i', '’': "'"}


GIGA = {c: i for i, c in enumerate("▁'abcdefghijklmnopqrstuvwxyzабвгдежзийклмнопрстуфхцчшщъыьэюя")}
GBLANK = len(GIGA)


def giga_letters(s):
    """строка → буквы GigaAM: кириллица и латиница как есть, слова через «▁»"""
    s = s.lower().replace('ё', 'е').replace('’', "'")
    s = unicodedata.normalize('NFC', ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c) or c == '\u0306'))
    s = ''.join(LAT.get(c, c) for c in s).replace('i\u0306', 'i')
    ws = [''.join(c for c in w if c in GIGA and c != '▁').strip("'") for w in re.split(r"[^\w']+|_", s)]
    return '▁'.join(w for w in ws if w)


def tokens(line, eng):
    return [GIGA[c] for c in giga_letters(line)] if eng == 'giga' else [IDX[c] for c in letters(line)]


def letters(s):
    """строка → буквы MMS (латиницей, без пробелов)"""
    s = s.lower()
    s = ''.join(CYR.get(c, c) for c in s)
    s = unicodedata.normalize('NFKD', s)
    s = ''.join(LAT.get(c, c) for c in s if not unicodedata.combining(c))
    return ''.join(c for c in s if c in IDX and c != '-').strip("'")


# «[Припев]», «Припев:», «Куплет 2», «(x2)», «2 раза» — пометки, а не слова песни
MARK = re.compile(r'^\W*(припев|куплет|проигрыш|соло|бридж|интро|аутро|кода|речитатив|инструментал|chorus|verse|bridge|intro|outro|solo|'
                  r'pre-?chorus|instrumental|hook|refrain|refr[aã]o|strophe)\b[\s\d.:)\]]*$', re.I)
BR = re.compile(r'\[[^\]]*\]')
REP = re.compile(r'\s*[(\[|/]*\s*(?:[xх×]\s*\d+|\d+\s*(?:[xх×]|раза?|times))\s*[)\]|/]*\s*$', re.I)


def clean_lines(text):
    out = []
    for l in text.replace('\r', '').split('\n'):
        l = BR.sub(' ', l)
        l = re.sub(r'^\s*(припев|chorus|refrain)\s*[:.]\s*', '', l, flags=re.I)
        l = REP.sub('', l)
        l = re.sub(r'\s+', ' ', l).strip(' \t|/*#_~')
        if not l or MARK.match(l) or len(letters(l)) < 2:
            continue
        out.append(l)
    return out


# ---------- путь по буквам ----------
GAP = 3.0      # цена кадра «поётся что-то не из текста» (не больше этого; в тишине — почти даром)
JUMP = 14.0    # цена перехода не к следующей строке
BONUS = 4.0    # очки за каждую букву текста: строку выгодно «спеть», если её буквы слышны лучше, чем exp(−BONUS)


def align(lp, lines, eng='giga', jump=JUMP, gap=GAP, bonus=BONUS):
    """lp — [кадры, буквы] логарифмы вероятностей; lines — строки. → [(номер строки, кадр начала, кадр конца, оценка)…]"""
    toks = [tokens(l, eng) for l in lines]
    keep = [i for i, t in enumerate(toks) if t]
    toks = [toks[i] for i in keep]
    n, T = len(toks), lp.shape[0]
    if not n or T < 10:
        return []
    # состояния: для каждой буквы — сама буква и «пусто» после неё; у последней буквы строки «пусто» — это пауза после строки
    ltok = np.concatenate([np.array(t, np.int32) for t in toks])
    N = len(ltok)
    first = np.cumsum([0] + [len(t) for t in toks[:-1]])
    last = np.cumsum([len(t) for t in toks]) - 1
    same = np.zeros(N, bool)
    same[1:] = ltok[1:] == ltok[:-1]
    same[first] = False
    isfirst = np.zeros(N, bool)
    isfirst[first] = True
    INF = -1e9
    ch = np.full(N, INF, np.float32)      # на букве
    bl = np.full(N, INF, np.float32)      # в «пусто» после буквы (внутри строки)
    g = np.full(n + 1, INF, np.float32)   # в паузе: g[i] — перед строкой i, g[n] — после последней
    g[0] = 0
    g[1:] = -jump
    bc = np.zeros((T, N), np.int8)        # откуда пришли на букву: 0 — та же, 1 — «пусто» перед ней, 2 — прошлая буква, 3 — пауза, 4 — прыжок
    bb = np.zeros((T, N), bool)           # «пусто»: 1 — с буквы
    bg = np.zeros((T, n + 1), bool)       # пауза: 1 — с последней буквы строки
    bj = np.zeros(T, np.int32)            # из какой паузы прыжок
    blank = lp[:, GBLANK if eng == 'giga' else 0]
    gapc = np.maximum(blank, -gap)
    prev = np.arange(N) - 1
    lineof = np.repeat(np.arange(n), [len(t) for t in toks])
    e = lp[:, ltok]
    for t in range(T):
        cand = np.full((5, N), INF, np.float32)
        cand[0] = ch
        cand[1, 1:] = bl[:-1] + bonus
        cand[2, 1:] = np.where(same[1:], INF, ch[:-1] + bonus)
        cand[1, first] = INF
        cand[2, first] = INF
        cand[3, first] = g[:n] + bonus
        j = int(np.argmax(g))
        cand[4, first] = g[j] - jump + bonus
        bj[t] = j
        k = np.argmax(cand, 0)
        nch = cand[k, np.arange(N)] + e[t]
        bc[t] = k
        fromc = ch > bl
        nbl = np.where(fromc, ch, bl) + blank[t]
        bb[t] = fromc
        ng = g.copy()
        c = ch[last]
        up = c > g[1:]
        ng[1:] = np.where(up, c, g[1:])
        bg[t, 1:] = up
        ng += gapc[t]
        ch, bl, g = nch, nbl, ng
    # конец: пауза после любой строки (не после последней — как прыжок) или последняя буква
    fin = g.copy()
    fin[:n] -= jump
    end = int(np.argmax(fin))
    out = []
    state, pos = 'g', end
    if ch[last[-1]] > fin[end]:
        state, pos = 'c', N - 1
    cur = None
    for t in range(T - 1, -1, -1):
        if state == 'g':
            if bg[t, pos]:
                state, pos = 'c', int(last[pos - 1])
            continue
        if cur is None or cur[0] != lineof[pos]:
            cur = [int(lineof[pos]), t, t, []]
        if state == 'c':
            cur[1] = t
            cur[3].append(e[t, pos])
            k = bc[t, pos]
            if k == 1:
                state, pos = 'b', pos - 1
            elif k == 2:
                pos -= 1
            elif k >= 3:
                out.append(cur)
                pos = int(lineof[pos]) if k == 3 else int(bj[t])
                cur = None
                state = 'g'
        else:
            if bb[t, pos]:
                state = 'c'
    if cur is not None and cur[3]:
        out.append(cur)
    out.reverse()
    return [(keep[i], a, b, float(np.exp(np.mean(p)))) for i, a, b, p in out]


# ---------- модели ----------
class Models:
    def __init__(self):
        import torch
        self.torch = torch
        self.dev = 'cuda' if torch.cuda.is_available() else 'cpu'
        self.sep = self.mms = self.asr = self.giga = None
        self.last = ('', None)
        if os.name == 'nt':  # CTranslate2 ищет библиотеки CUDA — они уже есть внутри torch
            d = os.path.join(os.path.dirname(torch.__file__), 'lib')
            os.add_dll_directory(d)
            os.environ['PATH'] = d + os.pathsep + os.environ.get('PATH', '')  # нужна сборка torch с CUDA 12 (cu128): cublas64_12.dll

    def load(self, path):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-map', '0:a:0', '-ac', '2', '-ar', '44100', '-f', 'f32le', '-'], capture_output=True)
        if len(raw.stdout) < 44100 * 8 * 20:
            raise ValueError('ffmpeg не открыл файл: ' + raw.stderr.decode('utf-8', 'replace').strip()[-160:])
        return np.frombuffer(raw.stdout, np.float32).reshape(-1, 2).T.copy()

    def vocals(self, wav):
        torch = self.torch
        if self.sep is None:
            from demucs.pretrained import get_model
            self.sep = get_model('htdemucs').to(self.dev).eval()
        from demucs.apply import apply_model
        x = torch.from_numpy(wav)
        ref = x.mean(0)
        m, s = ref.mean(), ref.std() + 1e-8
        with torch.inference_mode():
            y = apply_model(self.sep, ((x - m) / s)[None], device=self.dev, split=True, overlap=0.25, shifts=0)[0]
        v = (y[self.sep.sources.index('vocals')] * s + m).mean(0)
        # 44100 → 16000 тем же ffmpeg: качество хорошее, лишней библиотеки не нужно
        r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', '-', '-ar', str(SR), '-f', 'f32le', '-'], input=v.cpu().numpy().astype(np.float32).tobytes(), capture_output=True, check=True).stdout
        return np.frombuffer(r, np.float32).copy()

    def emit(self, v, eng):
        """голос → логарифмы вероятностей букв, кадр HOPS[eng]"""
        return self.emit_giga(v) if eng == 'giga' else self.emit_mms(v)

    def emit_giga(self, v):
        if self.giga is None:
            import onnx_asr
            m = onnx_asr.load_model('gigaam-v4-ctc', os.environ.get('LYR_GIGA') or None, providers=['CPUExecutionProvider'])
            self.giga = getattr(m, 'asr', None) or m
            assert self.giga is not None
        win, ctx, out = 60 * SR, 4 * SR, []
        for a in range(0, len(v), win):
            lo, hi = max(0, a - ctx), min(len(v), a + win + ctx)
            seg = v[lo:hi]
            if len(seg) < SR:
                seg = np.pad(seg, (0, SR - len(seg)))
            x, n = self.giga._preprocessor(seg[None].astype(np.float32), np.array([len(seg)]))
            lp = self.giga._encode(x, n)[0][0]
            off = (a - lo) // 640
            out.append(lp[off:off + min(win, len(v) - a) // 640])
        return np.concatenate(out)

    def emit_mms(self, v):
        torch = self.torch
        if self.mms is None:
            import torchaudio
            self.mms = torchaudio.pipelines.MMS_FA.get_model(with_star=False).to(self.dev).eval()
        win, ctx, out = 30 * SR, 2 * SR, []
        with torch.inference_mode():
            for a in range(0, len(v), win):
                lo, hi = max(0, a - ctx), min(len(v), a + win + ctx)
                seg = v[lo:hi]
                if len(seg) < SR:
                    seg = np.pad(seg, (0, SR - len(seg)))
                with torch.autocast(self.dev, dtype=torch.float16, enabled=self.dev == 'cuda'):
                    em = self.mms(torch.from_numpy(seg)[None].to(self.dev))[0][0]
                off = (a - lo) // 320
                out.append(em.float()[off:off + min(win, len(v) - a) // 320].cpu())
        return torch.cat(out).numpy()

    def words(self, v, lang, vad=True):
        """голос → слова Whisper: [[начало, конец, слово, новый кусок]…], язык"""
        if self.asr is None:
            from faster_whisper import WhisperModel
            name = os.environ.get('LYR_WHISPER', 'large-v3')
            if self.dev == 'cuda':
                self.torch.cuda.empty_cache()  # память Demucs — свободна, Whisper занимает ~5 ГБ из 8
            self.asr = WhisperModel(name, device=self.dev, compute_type='float16' if self.dev == 'cuda' else 'int8')
        segs, info = self.asr.transcribe(v, language=lang or None, beam_size=5, word_timestamps=True, condition_on_previous_text=False,
                                         vad_filter=vad, vad_parameters=dict(threshold=0.3, min_silence_duration_ms=1500, speech_pad_ms=400),
                                         no_speech_threshold=0.5, hallucination_silence_threshold=2.0)
        out = []
        for s in segs:
            if s.compression_ratio > 2.6 or s.avg_logprob < -1.3:
                continue
            for i, w in enumerate(s.words or []):
                out.append([w.start, w.end, w.word.strip(), i == 0])
        return [w for w in out if w[2]], info.language


# ---------- разбор одной песни ----------
def to_lrc(path, lines, T, eng):
    """путь → [[сек, строка]…]; в длинных проигрышах — пустая строка («♪» в плеере)"""
    s, hop = [], HOPS[eng]
    for k, (i, a, b, q) in enumerate(path):
        t = max(0.0, a * hop - LEAD[eng])
        if s and t <= s[-1][0]:
            t = s[-1][0] + 0.05
        s.append([round(t, 2), lines[i]])
        nxt = path[k + 1][1] if k + 1 < len(path) else T
        if (nxt - b) * hop > 7:
            s.append([round(b * hop + 1.0, 2), ''])
    return s


def quality(path):
    """средняя уверенность; оценка строки — средняя вероятность её букв, вес — длина"""
    if not path:
        return 0.0
    return float(np.average([q for *_, q in path], weights=[max(1, b - a) for _, a, b, _ in path]))


# обычные выдумки Whisper на тишине и проигрышах (субтитры, на которых он учился)
JUNK = re.compile(r'субтитр|редактор|корректор|dimatorzok|продолжение следует|спасибо за (просмотр|внимание)|подпис(ывайтесь|аться) на|amara\.org|'
                  r'thanks for watching|subtitles? by|подогнал|игорь негода', re.I)


# строка не кончается союзом или предлогом: «…и», «…the» уходят в начало следующей
WEAK = set('и а но да что как чтоб чтобы когда если где кто в во на с со к ко у о об от до за из по под над не ни то же без для про '
           'and but or that when if the a an to of in on at for with from by as is are my your his her our their we i you he she it'.split())


def split_words(ws, maxlen=46):
    """слова → строки песни: по фразам и паузам; длинные делим там, где пауза или запятая, обрывки — к соседней строке"""
    size = lambda c: sum(len(w[2]) + 1 for w in c) - 1
    upper = lambda w: w[:1].isupper() and w.split("'")[0] != 'I'
    joined = []
    for w in ws:  # «blood», «-red» → «blood-red»
        if joined and w[2].startswith('-') and len(w[2]) > 1:
            joined[-1] = [joined[-1][0], w[1], joined[-1][2] + w[2], joined[-1][3]]
        else:
            joined.append(list(w))
    parts = []
    for w in joined:
        c = parts[-1] if parts else None
        if c and not w[3] and w[0] - c[-1][1] <= 0.9 and not re.search(r'[.!?…]$', c[-1][2]):
            c.append(w)
        else:
            parts.append([w])

    def cut(c):
        if size(c) <= maxlen or len(c) < 4:
            return [c]
        half = size(c) / 2
        best = max(range(1, len(c)), key=lambda i: min(1.0, c[i][0] - c[i - 1][1]) * 2 + (0.8 if c[i - 1][2][-1] in ',;:—' else 0) - (0.7 if c[i - 1][2].lower().strip(',') in WEAK else 0) + (0.8 if upper(c[i][2]) else 0) - abs(size(c[:i]) - half) / half * 1.5)
        return cut(c[:best]) + cut(c[best:])
    parts = [x for c in parts for x in cut(c)]
    # Whisper начинает фразу с большой буквы: «How» — начало следующей строки, а не хвост прошлой
    short = lambda c: len(c) == 1 or size(c) < 9
    gap = lambda i: parts[i + 1][0][0] - parts[i][-1][1] if size(parts[i]) + 1 + size(parts[i + 1]) <= maxlen + 6 else 9
    i = 0
    while i < len(parts):
        if short(parts[i]):
            after = gap(i) if i + 1 < len(parts) else 9
            before = gap(i - 1) if i else 9
            if upper(parts[i][0][2]) and after < 4:
                after = min(after, before, 1.4)
            if min(after, before) < 1.5:
                j = i if after <= before + 0.1 else i - 1
                parts[j:j + 2] = [parts[j] + parts[j + 1]]
                i = j
                if not short(parts[i]):
                    i += 1
                continue
        i += 1
    res = []
    for c in parts:
        l = re.sub(r'\s+', ' ', ' '.join(w[2] for w in c)).strip(' ,.;:—–-')
        if l and not JUNK.search(l):
            res.append(l[0].upper() + l[1:])
    return res


# у моделей разные шкалы. На проверке чужой текст набирал не больше 0,07 (GigaAM) и 0,06 (MMS), свой — от 0,34 и 0,1
MIN_Q = {'giga': 0.20, 'mms': 0.08}
MIN_LINE = {'giga': 0.10, 'mms': 0.045}  # строка на слух, которой модель букв не слышит, — выдумка
LEAD = {'giga': 0.12, 'mms': 0.02}       # насколько модель в среднем опаздывает


def best_path(m, v, lines, **kw):
    """кириллица — GigaAM; латиница — ещё и MMS (немецкий, испанский, финский… GigaAM не знает): берём более уверенную"""
    a = [c for c in ' '.join(lines).lower() if c.isalpha()]
    cyr = sum('а' <= c <= 'я' or c == 'ё' for c in a) > len(a) * 0.3
    out = []
    for eng in (['giga'] if cyr else ['giga', 'mms']):
        lp = m.emit(v, eng)
        path = align(lp, lines, eng, **kw)
        out.append((quality(path) / MIN_Q[eng], eng, path, len(lp)))
    return max(out, key=lambda x: x[0])[1:]


def song(m, file, text=None, lang=None):
    if m.last[0] != file:  # тот же файл второй раз (проверка: с текстом и на слух) — голос уже отделён
        m.last = (file, m.vocals(m.load(file)))
    v = m.last[1]
    if text:
        lines = clean_lines(text)
        eng, path, T = best_path(m, v, lines)
        q = quality(path)
        used = len({p[0] for p in path}) / max(1, len(lines))
        r = {'kind': 'align', 'eng': eng, 'q': round(q, 3), 'used': round(used, 2), 'n': len(path)}
        if q < MIN_Q[eng] or used < 0.5 or len(path) < 4:
            return {**r, 'ok': False, 'why': 'текст не ложится на голос'}
        return {**r, 'ok': True, 's': to_lrc(path, lines, T, eng)}
    ws, lg = m.words(v, lang)
    lines = split_words(ws)
    eng, path, T = best_path(m, v, lines, jump=200.0)
    path = [p for p in path if p[3] >= MIN_LINE[eng]]
    q = quality(path)
    r = {'kind': 'asr', 'eng': eng, 'q': round(q, 3), 'n': len(path), 'heard': len(lines), 'lang': lg}
    if len(path) < 6 or q < MIN_Q[eng]:
        return {**r, 'ok': False, 'why': 'слов не слышно'}
    return {**r, 'ok': True, 's': to_lrc(path, lines, T, eng)}


def main():
    sys.stdin.reconfigure(encoding='utf-8')
    out = os.fdopen(os.dup(1), 'w', encoding='utf-8')
    os.dup2(2, 1)  # библиотеки печатают в stdout — уводим в stderr, чтобы не портить ответы
    m = Models()
    if '--warm' in sys.argv:  # установка: скачать модели и проверить, что всё считается на видеокарте
        def step(n, f):
            t = time.time()
            r = f()
            print(f'  ок   {n} ({time.time() - t:.0f} с)', file=sys.stderr, flush=True)
            return r
        print('  ' + ('ок   видеокарта: ' + m.torch.cuda.get_device_name(0) if m.dev == 'cuda' else 'НЕТ  torch не видит видеокарту'), file=sys.stderr, flush=True)
        x = (np.random.default_rng(1).standard_normal((2, 44100 * 12)) * 0.05).astype(np.float32)
        v = step('отделение голоса (Demucs)', lambda: m.vocals(x))
        step('буквы и время (GigaAM)', lambda: m.emit(v, 'giga'))
        step('другие языки (MMS)', lambda: m.emit(v, 'mms'))
        step('слова на слух (Whisper)', lambda: m.words(v + 0.01, 'ru', vad=False))
        sys.exit(0 if m.dev == 'cuda' else 1)

    def say(o):
        out.write(json.dumps(o, ensure_ascii=False) + '\n')
        out.flush()
    gpu = m.torch.cuda.get_device_name(0) if m.dev == 'cuda' else ''
    say({'ready': True, 'dev': m.dev, 'gpu': gpu})
    for line in sys.stdin:
        if not line.strip():
            continue
        q = json.loads(line)
        t0 = time.time()
        for a in (1, 2):
            try:
                r = song(m, q['file'], q.get('text'), q.get('lang'))
                break
            except Exception as e:  # одна битая песня не должна останавливать остальные
                r = {'ok': False, 'err': (type(e).__name__ + ': ' + str(e))[:300]}
                if m.dev != 'cuda' or 'out of memory' not in str(e).lower():
                    break
                m.sep = m.mms = m.asr = None  # память видеокарты занята (игра?) — выгружаем модели и пробуем ещё раз
                m.torch.cuda.empty_cache()
        say({'id': q['id'], **r, 'sec': round(time.time() - t0, 1)})


if __name__ == '__main__':
    main()
