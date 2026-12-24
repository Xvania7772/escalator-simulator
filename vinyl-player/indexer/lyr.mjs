// Время строк и тексты на слух для песен, у которых в LRCLIB нет разметки. Запускается на ПК с видеокартой NVIDIA.
//   1) песни: группа, лайки и то, что слушали 2+ раза (файлы лайков из «Избранного» твинка — берём только номера треков);
//   2) LRCLIB — тот же поиск, что у плеера (lyrmatch). Есть разметка — песня не нужна; есть простой текст — его и размечаем;
//   3) скачиваем файл, lyr.py (видеокарта) отвечает, когда поётся каждая строка, или пишет слова на слух; файл удаляем;
//   4) результат — файл вида `ly` в «Vinyl · каталог», плееры забирают его сами (player/src/lyrai.js).
// Ключ в файле — не номер поста, а «исполнитель|название» и длительность: подходит к любой копии той же записи.
// В окно и лог — только числа. Названия песен — в lyr/report.txt, он остаётся на ПК. В LRCLIB уходят исполнитель и название.
// Ключи — из окружения (TG_INDEXER, TG_WORK): руками запускать через run.mjs — node run.mjs --lyr --count
//   node lyr.mjs --count     — только посчитать, скольким песням нужна разметка (без видеокарты)
//   node lyr.mjs --check 12  — точность: песни, где разметка от людей уже есть; прячем время, размечаем сами, сравниваем.
//                              Ничего не выкладывает, список — lyr/check.txt
//   node lyr.mjs --trial 10  — проба: столько песен (поровну — с простым текстом и совсем без текста), выложить и показать
//   node lyr.mjs --redo      — вместе с --trial: ещё раз те же песни пробы
//   node lyr.mjs             — все по очереди, пока не кончится LYR_MINUTES (служба запускает сама, если есть lyr/on.txt)
//   node lyr.mjs --publish   — только выложить готовое
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { spawn, execFile } from 'node:child_process';
import readline from 'node:readline';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseKey, openCatalog, audioRow, WORK } from './index.mjs';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const near = (...p) => p.map((x) => path.join(DIR, x)).find((x) => fs.existsSync(x));
// рядом (папка на ПК) или в репозитории
const { findLrc, songKey } = await import(pathToFileURL(near('lyrmatch.mjs', '../../player/src/lyrmatch.js')).href);

const OUT = process.env.LYR_DIR || path.join(DIR, 'lyr');
const PY = process.env.LYR_PY || path.join(OUT, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const V = 1;                    // версия разметчика: подняли — неудачные песни пробуем ещё раз
const MAX_SONGS = 3000;         // предел файла (~1,5 КБ на песню); лишние — самые давние
const RECHECK_DAYS = 120;       // у песни уже есть разметка или она без слов — спросим снова не раньше
const BUDGET = parseInt(process.env.LYR_MINUTES || '0', 10) * 60000 || Infinity;
const PAUSE_FILE = process.env.ARCH_PAUSE_FILE || '';
const UA = 'MusicLyrics/1.0';
const T0 = Date.now(), DAY = 86400000;
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? 0 : parseInt(process.argv[i + 1], 10) || 1; };
const TRIAL = arg('--trial'), CHECK = arg('--check'), REDO = process.argv.includes('--redo'), COUNT = process.argv.includes('--count'), PUBLISH = process.argv.includes('--publish');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toISOString().slice(11, 19) + ' тексты: ' + m);
const errOf = (e) => (e && (e.errorMessage || e.message)) || String(e);
const stopNow = () => Date.now() - T0 > BUDGET || (PAUSE_FILE && fs.existsSync(PAUSE_FILE));

// ---------- что уже сделано ----------
const F_STATE = path.join(OUT, 'state.json'), F_SONGS = path.join(OUT, 'songs.json.gz'), F_REPORT = path.join(OUT, 'report.txt'), TMP = path.join(OUT, 'tmp');
const save = (f, buf) => { fs.writeFileSync(f + '.tmp', buf); fs.renameSync(f + '.tmp', f); };
let state = {}, songs = {}; // state: {ключ@длит: {r: 'sync'|'inst'|'tag'|'ai'|'ear'|'no', at, v}}, songs: {ключ@длит: {n, d, m, s, at}}
const LOCK = path.join(OUT, 'RUN.lock');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function loadAll() {
  fs.mkdirSync(TMP, { recursive: true });
  // две копии сразу (служба и проба руками) затёрли бы результаты друг друга
  let old = 0; try { old = parseInt(fs.readFileSync(LOCK, 'utf8'), 10); } catch (e) {}
  if (old && old !== process.pid && alive(old)) throw new Error('уже работает в другом окне (процесс ' + old + ')');
  fs.writeFileSync(LOCK, String(process.pid));
  process.on('exit', () => { try { fs.rmSync(LOCK, { force: true }); } catch (e) {} });
  for (const f of fs.readdirSync(TMP)) fs.rmSync(path.join(TMP, f), { force: true }); // недокачанное с прошлого раза (папка только наша)
  try { state = JSON.parse(fs.readFileSync(F_STATE, 'utf8')); } catch (e) {}
  try { songs = JSON.parse(zlib.gunzipSync(fs.readFileSync(F_SONGS)).toString('utf8')); } catch (e) {}
}
function saveAll() {
  const ks = Object.keys(songs);
  if (ks.length > MAX_SONGS) for (const k of ks.sort((a, b) => songs[a].at - songs[b].at).slice(0, ks.length - MAX_SONGS)) delete songs[k];
  save(F_SONGS, zlib.gzipSync(JSON.stringify(songs)));
  save(F_STATE, JSON.stringify(state));
}
const idOf = (t) => songKey(t.a, t.t) + '@' + t.d;

// ---------- Telegram ----------
const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
let tw = null, cat = null;
async function connectTwin() {
  const key = parseKey(process.env.TG_INDEXER), ss = new StringSession(key.session);
  ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
  tw = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 300, deviceModel: 'Vinyl · индексатор', systemVersion: 'ПК', appVersion: '1.0' });
  tw.setLogLevel('none');
  await tw.connect();
  if (!(await tw.checkAuthorization())) throw new Error('ключ TG_INDEXER не работает');
}
const search = (peer, x) => tw.invoke(new Api.messages.Search({ peer, q: '', filter: new Api.InputMessagesFilterEmpty(), minDate: 0, maxDate: 0, offsetId: 0, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0), ...x }));
const row = (src, r) => ({ key: src + r[0], src, id: r[0], a: r[1], t: r[2], d: Math.round(r[3] || 0), size: r[4] || 0 });
// группа с темами, где больше всего музыки (номер группы в код не пишем)
async function groupTracks() {
  let best = null;
  for await (const d of tw.iterDialogs({})) {
    if (!d.entity || !d.entity.forum || d.entity.broadcast) continue;
    const r = await search(d.inputEntity, { filter: new Api.InputMessagesFilterMusic(), limit: 1 });
    const n = r.count != null ? r.count : (r.messages || []).length;
    if (!best || n > best.n) best = { peer: d.inputEntity, n };
  }
  if (!best || !best.n) throw new Error('у твинка нет группы с темами и музыкой');
  const out = [], docs = new Map();
  for (let off = 0; ;) {
    const r = await search(best.peer, { filter: new Api.InputMessagesFilterMusic(), offsetId: off });
    const ms = (r.messages || []).filter((m) => m.className === 'Message');
    if (!(r.messages || []).length) break;
    for (const m of ms) { const x = audioRow(m); if (x) { const t = row('g', x); t.peer = best.peer; out.push(t); docs.set(t.key, m); } }
    off = Math.min(...r.messages.map((m) => m.id));
    await sleep(250);
  }
  return out;
}
// лайки и прослушивания: только номера треков и сколько раз слушали. Чьи — не смотрим
async function wanted() {
  const score = new Map(), add = (k, n) => score.set(k, (score.get(k) || 0) + n);
  try {
    const r = await search(new Api.InputPeerSelf(), { q: '#vlib_' });
    for (const m of r.messages || []) {
      if (m.className !== 'Message' || !/^#vlib_/.test(m.message || '') || !m.media || !m.media.document) continue;
      let j; try { j = JSON.parse((await tw.downloadMedia(m, {})).toString('utf8')); } catch (e) { continue; }
      for (const k of (j.lib && j.lib.likes) || []) add(k, 5);
      for (const p of (j.lib && j.lib.playlists) || []) for (const k of p.tracks || []) add(k, 2);
      for (const [k, v] of Object.entries((j.s && j.s.t) || {})) if (v[0] >= 2) add(k, v[0]);
    }
  } catch (e) { say('лайки прочитать не вышло (' + errOf(e) + ') — беру только группу'); }
  return score;
}
// треки каналов по номерам — из готового каталога
async function channelTracks(keys) {
  const out = [], by = { c: new Set(), m: new Set(), a: new Set(), h: new Set() };
  for (const k of keys) { const m = /^([cmah])(\d+)$/.exec(k); if (m) by[m[1]].add(+m[2]); }
  const all = await cat.listAll();
  for (const [src, pre] of [['c', ''], ['m', 'm:'], ['a', 'a:'], ['h', 'h:']]) {
    if (!by[src].size) continue;
    for (const kind of ['base', 'delta']) {
      const f = all[pre + kind] && all[pre + kind][0];
      if (!f) continue;
      for (const r of (await cat.load(f)).A) if (by[src].delete(r[0])) out.push(row(src, r));
    }
  }
  return out;
}
const peers = {};
async function peerOf(t) {
  if (t.peer) return [tw, t.peer];
  const cl = WORK ? cat.client : tw;
  if (!peers[t.src]) {
    if (t.src === 'm') peers.m = await cl.getInputEntity('musicbox161');
    else if (t.src === 'a') { for await (const d of cl.iterDialogs({})) if (d.isChannel && d.title === 'Vinyl · архивы') peers.a = d.inputEntity; }
    else {
      const c = await cl.getInputEntity('clubfanlossless');
      if (t.src === 'c') peers.c = c;
      else {
        const full = await cl.invoke(new Api.channels.GetFullChannel({ channel: c }));
        const x = (full.chats || []).find((y) => String(y.id) === String(full.fullChat.linkedChatId || ''));
        if (x) peers.h = new Api.InputPeerChannel({ channelId: x.id, accessHash: x.accessHash });
      }
    }
  }
  if (!peers[t.src]) throw new Error('канал не найден');
  return [cl, peers[t.src]];
}
async function fetchFile(t) {
  const [cl, peer] = await peerOf(t);
  const m = (await cl.getMessages(peer, { ids: [t.id] }))[0];
  const doc = m && m.media && m.media.document;
  if (!doc) throw new Error('пост удалён');
  const f = path.join(TMP, t.key + '.audio'), fd = fs.openSync(f, 'w'), size = Number(doc.size), CH = 1048576;
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  let next = 0;
  // 2 куска сразу, не больше: группа качается с твинка — его скорость нужна плеерам семьи
  const run = async () => {
    for (let o; (o = next) < size;) {
      next += CH;
      for (let a = 1; ; a++) {
        try {
          const r = await cl.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(o), limit: CH, precise: false, cdnSupported: false }), doc.dcId);
          fs.writeSync(fd, r.bytes, 0, r.bytes.length, o); break;
        } catch (e) { const w = e.seconds || +(/WAIT_(\d+)/.exec(errOf(e)) || [])[1] || 0; if (a >= 6) throw e; await sleep((w + a) * 1000); }
      }
    }
  };
  try { await Promise.all([run(), run()]); } catch (e) { fs.closeSync(fd); fs.rmSync(f, { force: true }); throw e; }
  fs.closeSync(fd);
  return f;
}

// ---------- LRCLIB ----------
async function ask(params) {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) throw Object.assign(new Error('LRCLIB ' + r.status), { hard: true });
      throw new Error('LRCLIB ' + r.status);
    } catch (e) { if (e.hard || a >= 4) throw e; await sleep(4000 * a); }
  }
}
// текст в тегах файла: с разметкой — плеер возьмёт сам, простой — размечаем
const tagText = (f) => new Promise((res) => execFile('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', f], { maxBuffer: 4e6, encoding: 'utf8' }, (e, out) => {
  let tags = {}; try { tags = JSON.parse(out).format.tags || {}; } catch (er) {}
  const l = Object.entries(tags).filter(([k, v]) => /lyrics/i.test(k) && v.length > 60).map((x) => x[1]);
  const s = l.find((x) => (x.match(/^\s*\[\d+:\d+/gm) || []).length > 4);
  res(s ? { sync: true } : { text: l[0] || '' });
}));

// ---------- видеокарта ----------
let py = null; const waits = new Map();
function startPy() {
  if (!fs.existsSync(PY)) throw new Error('не установлен Python для текстов (' + PY + ') — см. README, раздел «Тексты»');
  return new Promise((res, rej) => {
    const ch = spawn(PY, [near('lyr.py', '../pc/lyr.py')], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', HF_HUB_DISABLE_TELEMETRY: '1', HF_HOME: path.join(OUT, 'models', 'hf'), TORCH_HOME: path.join(OUT, 'models', 'torch') }, windowsHide: true });
    py = ch; let err = '';
    ch.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
    readline.createInterface({ input: ch.stdout }).on('line', (l) => {
      let j; try { j = JSON.parse(l); } catch (e) { return; }
      if (j.ready) { if (j.dev !== 'cuda' && !process.env.LYR_CPU) { ch.kill(); return rej(new Error('Python не видит видеокарту (torch без CUDA?)')); } say('разметчик готов: ' + (j.gpu || 'процессор')); return res(); }
      const w = waits.get(j.id); if (w) { waits.delete(j.id); w.res(j); }
    });
    ch.on('close', (c) => {
      py = null; const e = new Error('разметчик закрылся (код ' + c + '): ' + err.trim().split('\n').slice(-3).join(' | ').slice(0, 400));
      rej(e); for (const w of waits.values()) w.rej(e); waits.clear();
    });
    ch.on('error', rej);
  });
}
const work = (q) => new Promise((res, rej) => { if (!py) return rej(new Error('разметчик не запущен')); waits.set(q.id, { res, rej }); py.stdin.write(JSON.stringify(q) + '\n'); });
// видеокарта занята игрой — ждём (меряем, пока сами ничего не считаем)
const gpuBusy = () => new Promise((res) => execFile('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], { timeout: 8000, windowsHide: true }, (e, out) => res(e ? 0 : parseInt(out, 10) || 0)));
async function waitGpu() {
  if (TRIAL || CHECK || process.env.LYR_CPU) return;
  for (let told = false; ;) {
    let max = 0;
    for (let i = 0; i < 3; i++) { max = Math.max(max, await gpuBusy()); if (max < 40) break; await sleep(1500); }
    if (max < 40 || stopNow()) return;
    if (!told) { say('видеокарта занята — подожду, пока освободится'); told = true; }
    await sleep(60000);
  }
}

// ---------- файл для плееров ----------
export function encodeSongs(list) {
  const ls = list.map((x) => JSON.stringify({ n: x.n, d: x.d, m: x.m, s: x.s }));
  return zlib.gzipSync(Buffer.from([JSON.stringify({ v: 1, n: ls.length }), ...ls].join('\n')), { level: 9 });
}
async function publish() {
  const list = Object.values(songs);
  if (!list.length) return;
  const buf = encodeSongs(list), old = (await cat.listAll()).ly || [];
  if (old[0] && old[0].meta.n === list.length && old[0].meta.bytes === buf.length) { say('файл для плееров не изменился (' + list.length + ')'); return; }
  await cat.send('ly.json.gz', buf, { kind: 'ly', v: 1, n: list.length, bytes: buf.length, built: Math.floor(Date.now() / 1000) });
  await cat.drop(old);
  say('выложил для плееров: песен ' + list.length + ', из них на слух ' + list.filter((x) => x.m === 2).length + ', ' + Math.round(buf.length / 1024) + ' КБ');
}

// ---------- проверка точности на песнях с готовой разметкой ----------
const flat = (x) => x.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
export function compare(ref, got) {
  const by = new Map(); for (const [t, x] of got) if (x) { const k = flat(x); by.set(k, (by.get(k) || []).concat(t)); }
  const rows = ref.filter((r) => flat(r[1])).map(([t, x]) => { const c = (by.get(flat(x)) || []).map((y) => y - t).sort((a, b) => Math.abs(a) - Math.abs(b)); return c.length ? c[0] : null; });
  const ok = rows.filter((x) => x != null), off = med(ok), e = ok.map((x) => Math.abs(x - off)); // off — постоянный сдвиг: другое издание записи
  return { lines: rows.length, off, med: med(e), in05: e.filter((x) => x <= 0.5).length / Math.max(1, rows.length), in1: e.filter((x) => x <= 1).length / Math.max(1, rows.length) };
}
export function wer(ref, hyp) {
  const r = flat(ref).split(' '), h = flat(hyp).split(' '); let d = h.map((_, i) => i + 1); d.unshift(0);
  for (let i = 1; i <= r.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= h.length; j++) { const q = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (r[i - 1] === h[j - 1] ? 0 : 1)); p = q; } }
  return d[h.length] / r.length;
}
async function check(list) {
  // вперемешку и не больше двух песен исполнителя — чтобы проверка была не на одной группе
  const mix = list.map((t) => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), per = new Map(), rep = [], R = [];
  for (const t of mix) {
    if (R.length >= CHECK) break;
    const an = flat(t.a); if ((per.get(an) || 0) >= 2) continue;
    let f = null;
    try {
      const r = await findLrc({ a: t.a, t: t.t, d: t.d }, [t.a], ask); await sleep(400);
      if (!r || !r.syncedLyrics || Math.abs(r.duration - t.d) > 2) continue;
      const ref = r.syncedLyrics.split('\n').map((l) => /^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(l)).filter((m) => m && m[3].trim()).map((m) => [+m[1] * 60 + +m[2], m[3].trim()]);
      if (ref.length < 8) continue;
      per.set(an, (per.get(an) || 0) + 1);
      f = await fetchFile(t);
      if (!py) await startPy();
      const text = ref.map((x) => x[1]).join('\n'), lang = CYR.test(t.a + t.t + text) ? 'ru' : '';
      const a = await work({ id: t.key, file: f, text, lang }), e = await work({ id: t.key, file: f, lang });
      if (a.err || e.err) throw new Error(a.err || e.err);
      const c = a.ok ? compare(ref, a.s) : { lines: ref.length, off: 0, med: 99, in05: 0, in1: 0 }, w = e.ok ? wer(text, e.s.map((x) => x[1]).join(' ')) : 1;
      R.push({ ...c, w, ok: a.ok });
      rep.push('=== ' + t.a + ' — ' + t.t + '\nвремя: оценка ' + a.q + ', строк ' + c.lines + ', точнее 0,5 с — ' + Math.round(c.in05 * 100) + '%, точнее 1 с — ' + Math.round(c.in1 * 100) + '%, средняя ошибка ' + c.med.toFixed(2) + ' с, сдвиг ' + c.off.toFixed(2) + (a.ok ? '' : ' — ОТКЛОНЕНА') +
        '\nна слух: ' + (e.ok ? 'ошибок в словах ' + Math.round(w * 100) + '%\n' + e.s.slice(0, 12).map((x) => '   ' + x[1]).join('\n') : 'не вышло (' + e.why + ')') + '\n');
      say('проверка ' + R.length + ' из ' + CHECK + ' (' + Math.round((a.sec || 0) + (e.sec || 0)) + ' с)');
    } catch (e) { say('пропускаю песню: ' + errOf(e)); if (!py && f) throw e; } finally { if (f) fs.rmSync(f, { force: true }); }
  }
  if (py) py.stdin.end();
  const avg = (k) => Math.round(R.reduce((x, r) => x + r[k], 0) / Math.max(1, R.length) * 100) + '%';
  const sum = 'песен ' + R.length + ', отклонено ' + R.filter((x) => !x.ok).length + '; строк точнее 0,5 с — ' + avg('in05') + ', точнее 1 с — ' + avg('in1') + '; на слух: ошибок в словах ' + avg('w');
  fs.writeFileSync(path.join(OUT, 'check.txt'), '\ufeff' + sum + '\n\n' + rep.join('\n'));
  say('проверка: ' + sum);
}

// ---------- главное ----------
const CYR = /[а-яё]/i;
const NOVOICE = /\b(instrumental|karaoke|minus|backing track)\b|инструментал|караоке|минус(овка)?\b/i;
const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
async function main() {
  loadAll();
  await connectTwin();
  cat = await openCatalog();
  if (PUBLISH) return publish();
  const g = await groupTracks(), sc = await wanted();
  const ch = await channelTracks([...sc.keys()].filter((k) => k[0] !== 'g'));
  const seen = new Set(), list = [];
  for (const t of [...g.reverse(), ...ch].sort((a, b) => (sc.get(b.key) || 0) - (sc.get(a.key) || 0))) {
    if (t.d < 45 || t.d > 900 || NOVOICE.test(t.t)) continue;
    const id = idOf(t); if (seen.has(id)) continue; seen.add(id); t.sid = id; list.push(t);
  }
  if (CHECK) return check(list);
  const todo = list.filter((t) => {
    const s = state[t.sid];
    if (REDO) return s && s.trial;
    if (!s) return true;
    if (s.r === 'sync' || s.r === 'inst' || s.r === 'tag') return Date.now() - s.at > RECHECK_DAYS * DAY;
    if (s.r === 'no') return s.v !== V;
    return !songs[t.sid] && s.r !== 'err' || (s.r === 'err' && Date.now() - s.at > DAY);
  });
  say('песен: в группе ' + g.length + ', из лайков и прослушанного ' + ch.length + ', разных ' + list.length + '; ещё не смотрел ' + todo.length);
  const N = { sync: 0, inst: 0, tag: 0, ai: 0, ear: 0, no: 0, err: 0 }, rep = [];
  let secs = 0, since = 0, needP = 0, needN = 0;
  const done = (t, r, x) => { state[t.sid] = { r, at: Date.now(), v: V, ...(TRIAL ? { trial: 1 } : {}), ...x }; N[r]++; };
  const half = Math.ceil(TRIAL / 2), got = { p: 0, n: 0 };
  const full = () => TRIAL && !REDO && got.p >= half && got.n >= TRIAL - half;
  // подготовка: LRCLIB и файл. Идёт на одну песню впереди видеокарты
  async function prepare(it) {
    for (;;) {
      if (stopNow() || full()) return null;
      const { value: t, done: end } = it.next();
      if (end) return null;
      try {
        const r = await findLrc({ a: t.a, t: t.t, d: t.d }, [t.a], ask);
        await sleep(400);
        if (r && r.syncedLyrics && !REDO) { done(t, 'sync'); continue; }
        if (r && r.instrumental && !r.plainLyrics) { done(t, 'inst'); continue; }
        t.text = (r && r.plainLyrics) || '';
        if (COUNT) { t.text ? needP++ : needN++; continue; }
        const kind = t.text ? 'p' : 'n';
        if (TRIAL && !REDO) { if (got[kind] >= (kind === 'p' ? half : TRIAL - half)) continue; got[kind]++; t.kind = kind; }
        t.file = await fetchFile(t);
        const tg = await tagText(t.file);
        if (tg.sync && !REDO) { done(t, 'tag'); fs.rmSync(t.file, { force: true }); if (t.kind) got[kind]--; continue; }
        if (!t.text && tg.text) t.text = tg.text;
        return t;
      } catch (e) {
        if (t.file) fs.rmSync(t.file, { force: true });
        if (t.kind) got[t.kind]--;
        done(t, 'err', { e: errOf(e).slice(0, 80) });
        if (/LRCLIB|fetch|TIMEOUT/i.test(errOf(e)) && N.err > 20) throw e;
      }
    }
  }
  const it = todo[Symbol.iterator]();
  if (COUNT) { await prepare(it); saveAll(); say('разметка уже есть у ' + N.sync + ', без слов ' + N.inst + '; нужно: расставить время ' + needP + ', записать на слух ' + needN + (N.err ? ', ошибок ' + N.err : '')); return; }
  let nextP = prepare(it), falls = 0;
  try {
    for (;;) {
      const t = await nextP;
      if (!t) break;
      nextP = prepare(it); nextP.catch(() => {});
      await waitGpu();
      if (stopNow()) { fs.rmSync(t.file, { force: true }); break; }
      if (!py) await startPy();
      const lang = CYR.test(t.a + t.t) ? 'ru' : '';
      // разметчик упал (память, драйвер) — песню помечаем ошибкой, а не бросаем проход: иначе он вставал бы на ней каждый раз
      const r = await work({ id: t.key, file: t.file, text: t.text, lang }).then((x) => { falls = 0; return x; }, (e) => {
        if (++falls >= 3) { fs.rmSync(t.file, { force: true }); throw e; }
        say('разметчик упал, запускаю заново: ' + errOf(e).slice(0, 200)); return { ok: false, err: errOf(e) };
      });
      fs.rmSync(t.file, { force: true });
      secs += r.sec || 0;
      if (r.err) done(t, 'err', { e: r.err.slice(0, 80) });
      else if (!r.ok) done(t, 'no', { q: r.q });
      else { songs[t.sid] = { n: songKey(t.a, t.t), d: t.d, m: r.kind === 'asr' ? 2 : 1, s: r.s, at: Date.now() }; done(t, r.kind === 'asr' ? 'ear' : 'ai', { q: r.q }); since++; }
      rep.push('=== ' + t.a + ' — ' + t.t + ' (' + mmss(t.d) + ')\n' + (r.err ? 'ОШИБКА: ' + r.err : (r.ok ? (r.kind === 'asr' ? 'НА СЛУХ' : 'время расставлено') : 'не вышло: ' + r.why) + '; оценка ' + r.q + ', строк ' + r.n + (r.used != null ? ', текста использовано ' + Math.round(r.used * 100) + '%' : '') + ', ' + r.sec + ' с') +
        (r.ok ? '\n' + r.s.map(([a, x]) => mmss(a) + ' ' + (x || '♪')).join('\n') : '') + '\n');
      saveAll();
      const n = rep.length;
      if (TRIAL || n % 25 === 0) say(n + (TRIAL ? ' из ' + (REDO ? todo.length : TRIAL) : '') + ': время ' + N.ai + ', на слух ' + N.ear + ', не вышло ' + N.no + (N.err ? ', ошибок ' + N.err : '') + ' (' + Math.round(secs / n) + ' с на песню)');
      if (N.err >= 10 && N.err > n / 2) throw new Error('слишком много ошибок подряд: ' + (r.err || ''));
      if (since >= 100) { since = 0; await publish(); }
    }
  } finally {
    saveAll();
    if (rep.length) fs.writeFileSync(F_REPORT, '\ufeff' + rep.join('\n')); // последний запуск; BOM — чтобы Блокнот показал кириллицу
    if (py) { py.stdin.end(); }
  }
  await publish();
  say('итог: разметка уже была у ' + N.sync + ', без слов ' + N.inst + ', в самом файле ' + N.tag + '; время расставлено ' + N.ai + ', на слух ' + N.ear + ', не вышло ' + N.no + ', ошибок ' + N.err + (rep.length ? '; список — ' + F_REPORT : ''));
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const bye = async (c) => { try { if (py) py.kill(); } catch (e) {} try { await tw.disconnect(); } catch (e) {} try { await cat.close(); } catch (e) {} process.exit(c); };
  main().then(() => bye(0)).catch((e) => { console.log('тексты: ошибка — ' + errOf(e)); bye(1); });
}
