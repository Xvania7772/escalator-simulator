import { log, store, sleep, busy, ukey, isGone, markGone, aliveMark, APP } from './util.js';
import { C, trackByKey, isLiked, likedTracks, coverUrl, artistByKey, artName, altCopy, goneNoted } from './catalog.js';
import { lib, isBanned, saveNow, loadNows } from './cloud.js';
import { hist, skips, plays, markListened, markFinished, markSkipped, addListenSec, flushSec, markPart } from './stats.js';
import { resolveMix, filterTracks, popularTracks, affinity, similar, followTracks, weekly, artistBest, warmWave, partsInfo, waveMode } from './mixes.js';
import * as off from './offline.js';
import { isOffline, noNet } from './net.js';
import { levelOn, levelJob } from './level.js';
import { createStream, streamCodec, streamKind, rawTime, isFlac } from './stream.js';
import { getLyrics, lineAt, fileLyrics, onLyrics } from './lyrics.js';
import { probeFrames } from './flac.js';

let B = null;
export function setPlayerBackend(b) { B = b; }

export const audio = new Audio();
audio.preload = 'auto';
audio.setAttribute('playsinline', '');
document.body.appendChild(audio);

// ---------- состояние ----------
export const P = {
  queue: [],      // [{t, manual}]
  qi: -1,
  ctx: null,      // {type, id, title, list:[tracks]}
  shuffle: store.get(ukey('shuffle')) !== '0',
  repeat: store.get(ukey('repeat')) || 'off', // off | all | one
  loading: false,
  progress: 0,    // 0..1 загрузки текущего
};
const listeners = new Set();
export function onPlayer(fn) { listeners.add(fn); }
function emit() { listeners.forEach((f) => { try { f(); } catch (e) { log('ui: ' + e.message); } }); }
export const current = () => (P.qi >= 0 && P.queue[P.qi] ? P.queue[P.qi].t : null);

// ---------- статистика ----------
export function recent(n = 30) {
  const out = [], seen = new Set();
  for (let i = hist.length - 1; i >= 0 && out.length < n; i--) {
    const t = trackByKey(hist[i]);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  return out;
}
export function topPlayed(n = 30) {
  return Object.entries(plays).sort((a, b) => b[1] - a[1]).map(([k]) => trackByKey(k)).filter(Boolean).slice(0, n);
}

// ---------- контексты ----------
// Контекст = откуда играем. Подборки возвращают ещё и доли (parts) для перемешки
export function resolveCtx(desc) {
  const m = resolveMix(desc);
  if (m) return m;
  return { list: ctxList(desc) };
}
export function ctxList(desc) {
  const m = resolveMix(desc);
  if (m) return m.list;
  switch (desc.type) {
    case 'all': return C.tracks.filter((t) => t.src === 'g');
    case 'likes': return likedTracks();
    case 'topic': { const x = C.topics.find((z) => String(z.id) === String(desc.id)); return x ? x.tracks : []; }
    case 'artist': { const a = artistByKey(desc.id); return a ? artistTracks(a) : []; }
    case 'album': { const a = C.albums.get(desc.id); return a ? a.tracks : []; }
    case 'playlist': { const p = lib.playlists.find((z) => z.id === desc.id); return p ? p.tracks.map(trackByKey).filter(Boolean) : []; }
    case 'offline': return off.cachedKeys().map(trackByKey).filter(Boolean);
    case 'genre': { const g = C.genres.get(desc.id); return g ? g.albums.flatMap((a) => a.tracks) : []; }
    case 'popular': return popularTracks();
    case 'follows': return followTracks();
    case 'best': { const a = artistByKey(desc.id); return a ? artistBest(a, 10) : []; }
    case 'weekly': return weekly() || [];
    case 'filter': {
      // огромный результат (весь канал) — случайные 20 тыс.: выбор следующего трека проходит весь список, на iPhone это заметно
      let l; try { l = filterTracks(JSON.parse(desc.id)); } catch (e) { return []; }
      const CAP = 20000;
      if (l.length > CAP) { for (let i = 0; i < CAP; i++) { const j = i + Math.floor(Math.random() * (l.length - i)); const x = l[i]; l[i] = l[j]; l[j] = x; } l.length = CAP; }
      return l;
    }
    default: return desc.list || [];
  }
}
export function artistTracks(a) {
  return a.tracks.slice().sort((x, y) => (y.src === 'g') - (x.src === 'g') || (y.al ? +y.al.year || 0 : 0) - (x.al ? +x.al.year || 0 : 0) || x.t.localeCompare(y.t));
}

// ---------- умная перемешка ----------
// Вес трека: 1/√(число треков артиста) — чтобы большой артист не забивал эфир,
// ×1.8 за лайк, ÷(1+пропуски), ×1.25 если ни разу не дослушан;
// в миксах и «Моей музыке» ещё × любовь к артисту (affinity: 0.4 пропускаете … 2.5 слушаете постоянно).
// Нельзя: треки из недавней истории, тот же артист, что в последних K треках.
// strict — только без повторов (иначе null); K — сколько последних артистов не повторять (по умолчанию — по этому списку)
const TASTE_TYPES = ['wave', 'all', 'amix', 'gmix', 'radio', 'popular'];

// ---------- волна слушает вас прямо сейчас ----------
// За этот запуск: пропустили трек в первые 30 с — его артиста (и чуть меньше — похожих) реже;
// дослушали — чуть чаще; ♥ — заметно чаще. Только в памяти, до закрытия плеера.
// После пропуска или ♥ уже набранные наперёд треки выбираются заново — реакция сразу, а не через 4 трека.
const sess = new Map();
const sessW = (an) => { const v = sess.get(an); return v ? Math.min(4, Math.max(0.15, Math.exp(0.35 * v))) : 1; };
function nudge(t, v) {
  if (!t) return;
  const ars = t.ars || [t.pa];
  for (const a of ars) sess.set(a, Math.max(-6, Math.min(6, (sess.get(a) || 0) + v)));
  try { for (const r of similar(t.pa, 4)) if (!ars.includes(r)) sess.set(r, Math.max(-6, Math.min(6, (sess.get(r) || 0) + v / 2))); } catch (e) {}
}
function repickAhead() {
  if (!P.ctx || !P.shuffle || !TASTE_TYPES.includes(P.ctx.type)) return;
  const keep = P.queue.slice(0, P.qi + 2); // следующий уже мог начать скачиваться — его оставляем
  P.queue = keep.concat(P.queue.slice(P.qi + 2).filter((x) => x.manual));
  ensureAhead();
}
// «Не нравится» из интерфейса: из очереди наперёд убираем скрытое (кроме поставленного вручную и того,
// что уже ждёт переключения), добираем новое; если скрыли то, что играет, — сразу дальше
export function onBanned(t, isCur) {
  nudge(t, -2);
  P.queue = P.queue.filter((x, j) => j <= P.qi || x.manual || (pend && pend.x === x) || !isBanned(x.t));
  ensureAhead();
  if (isCur) next(); else emit();
}
// ♥ / снять ♥ из интерфейса
export function feedback(t, liked) {
  nudge(t, liked ? 3 : -1);
  if (liked && P.ctx && TASTE_TYPES.includes(P.ctx.type)) { repickAhead(); emit(); }
}
// ---------- нет сети ----------
// Играем только то, что уже в памяти телефона: волна и перемешка выбирают из скачанного, «вперёд» перешагивает
// нескачанное, а не ждёт по две минуты на каждом треке
let notice = () => {};
export const onNotice = (f) => { notice = f; };
const anyReady = () => off.offStats().n > 0;
// true — выбирать только из скачанного. Телефон сам говорит «сети нет» — всегда; сеть будто есть, а Telegram
// не отвечает — если в этой подборке есть хоть что-то скачанное
function onlyReady() { return isOffline() && (noNet() || !!(P.ctx && P.ctx.list && P.ctx.list.some(readyNow))); }
// что-нибудь скачанное: сначала из того, что играет, потом любое; недавнее — только если другого нет
function anyCached() {
  const seen = P.queue.map((x) => x.t.key), last = new Set(seen.slice(-40)), cur = seen[P.qi];
  const ok = (t) => t && readyNow(t) && !isBanned(t) && t.key !== cur;
  const from = [P.ctx && P.ctx.list ? P.ctx.list.filter(ok) : [], off.cachedKeys().map(trackByKey).filter(ok)];
  for (const l of from.map((x) => x.filter((t) => !last.has(t.key))).concat(from)) if (l.length) return l[Math.floor(Math.random() * l.length)];
  return null;
}
// следующий по очереди j не скачан — кто вместо него (номер в очереди)
function offPick(j) {
  const want = P.queue[j];
  if (want && readyNow(want.t)) return j;
  for (let k = j + 1; k < P.queue.length; k++) {
    if (!readyNow(P.queue[k].t) || (!P.queue[k].manual && isBanned(P.queue[k].t))) continue;
    if (!P.shuffle) { log('нет сети: пропускаю нескачанное — дальше «' + P.queue[k].t.t + '»'); return k; }
    P.queue.splice(j, 0, P.queue.splice(k, 1)[0]);
    return j;
  }
  const t = anyCached();
  if (!t) return j;
  log('нет сети: дальше — «' + t.t + '» из скачанного');
  P.queue.splice(j, 0, { t, manual: false });
  return j;
}
// сеть вернулась — следующие снова можно качать заранее
window.addEventListener('online', () => setTimeout(() => { if (current() && !audio.paused) prefetch(); }, 3000));

function pick(list, { strict = false, K: Kc } = {}) {
  if (!list.length) return null;
  const inMem = onlyReady();
  const cnt = new Map();
  for (const t of list) cnt.set(t.pa, (cnt.get(t.pa) || 0) + 1);
  const nArt = cnt.size;
  const K = Kc !== undefined ? Kc : Math.min(4, nArt - 1);
  const qKeys = P.queue.map((x) => x.t.key);
  const avoidN = Math.min(Math.floor(list.length * 0.85), 800);
  const recentKeys = new Set(qKeys.concat(hist).slice(-avoidN));
  const lastArt = P.queue.slice(-K).flatMap((x) => x.t.ars || [x.t.an]);
  const ctxFav = P.ctx && P.ctx.type === 'likes';
  const veryRecent = new Set(qKeys.slice(-Math.min(list.length - 1, 20)));
  const last = P.queue.length ? P.queue[P.queue.length - 1].t : null;
  const byTaste = P.ctx && TASTE_TYPES.includes(P.ctx.type);
  const hits = P.ctx && P.ctx.hits;
  const aff = new Map();
  if (byTaste) for (const a of cnt.keys()) aff.set(a, affinity(a));
  for (const relax of [0, 1, 2]) {
    const cand = [], ws = [];
    let sum = 0;
    for (const t of list) {
      if (inMem && !readyNow(t)) continue;
      if (isBanned(t)) continue; // «Не нравится» — никогда, даже если больше нечего
      if (relax === 0 && (recentKeys.has(t.key) || (K > 0 && (t.ars || [t.an]).some((a) => lastArt.includes(a))))) continue;
      if (relax === 1 && veryRecent.has(t.key)) continue;
      if (relax === 2 && t === last && list.length > 1) continue;
      let w = 1 / Math.sqrt(cnt.get(t.pa));
      if (!ctxFav && isLiked(t)) w *= 1.8;
      w /= 1 + (skips[t.key] || 0);
      if (!plays[t.key]) w *= 1.25;
      if (byTaste) w *= aff.get(t.pa) * sessW(t.pa);
      if (hits && hits.has(t.key)) w *= 2.5; // хит артиста по Deezer
      cand.push(t); ws.push(w); sum += w;
    }
    if (!cand.length) { if (strict) return null; continue; }
    let r = Math.random() * sum;
    for (let i = 0; i < cand.length; i++) { r -= ws[i]; if (r <= 0) return cand[i]; }
    return cand[cand.length - 1];
  }
  const ok = list.filter((t) => !isBanned(t) && (!inMem || readyNow(t)));
  return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
}

// Подборка из частей («ваше», «похожее», «новое»…): часть выбираем по долям.
// Правило «не тот же артист, что недавно» — по всей подборке: если в выбранной части только недавние артисты
// (например, человек пока слушал одного исполнителя), берём из другой части, а не ставим его подряд.
function mixK() {
  const c = P.ctx;
  if (!c) return 4;
  if (c._k === undefined) { const s = new Set(); for (const t of c.list) { s.add(t.pa); if (s.size > 5) break; } c._k = Math.min(4, s.size - 1); }
  return c._k;
}
function pickParts(parts) {
  const live = parts.filter((x) => x.list.length);
  if (!live.length) return null;
  const tot = live.reduce((a, x) => a + x.p, 0);
  let r = Math.random(), sum = 0, first = live[live.length - 1];
  for (const x of live) { sum += x.p / tot; if (r <= sum) { first = x; break; } }
  const order = [first, ...live.filter((x) => x !== first)];
  const K = mixK();
  for (const x of order) { const t = pick(x.list, { strict: true, K }); if (t) { pickedPart = x.id; return t; } }
  for (const x of order) { const t = pick(x.list, { K }); if (t) { pickedPart = x.id; return t; } }
  return null;
}
// «Проба волны» (Настройки → Лог): какие 30 треков волна поставила бы сейчас, из какой части и почему.
// Ничего не играет и очередь не трогает: выбор идёт на копии очереди, потом всё возвращается как было
const PROBE_PART = { lib: 'группа', liked: '♥', fol: 'подписки', near: 'похожее', disc: 'новое', mine: 'своё', family: 'семья' };
export function waveProbe(n = 30) {
  const r = resolveMix({ type: 'wave' });
  if (!r || !r.list.length) { log('проба волны: волна пустая (каталог ещё не готов?)'); return; }
  const save = { q: P.queue, qi: P.qi, ctx: P.ctx };
  const lines = [];
  try {
    P.queue = P.queue.slice(0, P.qi + 1); P.qi = P.queue.length - 1;
    P.ctx = { type: 'wave', list: r.list, parts: r.parts, hits: r.hits };
    for (let i = 0; i < n; i++) {
      pickedPart = undefined;
      const t = pickParts(r.parts);
      if (!t) break;
      P.queue.push({ t, manual: false });
      const why = [];
      if (r.hits && r.hits.has(t.key)) why.push('хит по Deezer');
      if (isLiked(t)) why.push('♥');
      const af = affinity(t.pa); if (af !== 1) why.push('вкус ×' + af.toFixed(1));
      const sw = sessW(t.pa); if (sw !== 1) why.push('сейчас ×' + sw.toFixed(1));
      if (plays[t.key]) why.push('дослушан ' + plays[t.key]); else why.push('ещё не дослушивали');
      if (skips[t.key]) why.push('пропущен ' + skips[t.key]);
      lines.push((i + 1) + '. ' + (PROBE_PART[pickedPart] || pickedPart || '?') + ' · ' + (t.a || t.pa) + ' — ' + t.t + (t.al && t.al.title ? ' [' + t.al.title + (t.al.year ? ', ' + t.al.year : '') + ']' : '') + ' · ' + why.join(', '));
    }
  } finally { P.queue = save.q; P.qi = save.qi; P.ctx = save.ctx; }
  // проверка счётчиков: дослушанные (до конца) треки находятся в каталоге? сколько из ♥ дослушано?
  const pk = Object.keys(plays), found = pk.filter((k) => C.byKey.get(k)).length;
  const lk = likedTracks(), lkDone = lk.filter((t) => plays[t.key]).length;
  const lines0 = 'дослушано до конца (за всё время на этом устройстве): ' + pk.length + ' треков, в каталоге нашлись ' + found + '; из ♥ дослушано ' + lkDone + ' из ' + lk.length + '; последних прослушиваний в истории ' + hist.length + ' (недавние волна не повторяет)';
  log('проба волны (' + waveModeName() + '): ' + partsInfo(r.parts) + '\n' + lines0 + '\n' + lines.join('\n'));
}
// n треков, которые волна поставила бы сейчас, — чтобы скачать их в дорогу. Уже скачанные не берём
export function waveSet(n) {
  const r = resolveMix({ type: 'wave' });
  if (!r || !r.list.length) return [];
  const save = { q: P.queue, qi: P.qi, ctx: P.ctx }, out = [], have = new Set();
  try {
    P.queue = P.queue.slice(0, P.qi + 1); P.qi = P.queue.length - 1;
    P.ctx = { type: 'wave', list: r.list, parts: r.parts, hits: r.hits };
    for (let i = 0; out.length < n && i < n * 4; i++) {
      const t = r.parts ? pickParts(r.parts) : pick(r.list);
      if (!t) break;
      P.queue.push({ t, manual: false });
      if (have.has(t.key) || isGone(t.key) || off.isPinned(t.key)) continue;
      have.add(t.key); out.push(t); out.part = pickedPart;
    }
  } finally { P.queue = save.q; P.qi = save.qi; P.ctx = save.ctx; pickedPart = undefined; }
  return out;
}
const waveModeName = () => ({ fam: 'больше знакомого', new: 'больше нового' })[waveMode()] || 'баланс';
// из какой части волны взят трек — чтобы потом засчитать части «дослушали / пропустили» (stats.js: wstat)
let pickedPart;
const partOf = () => (P.ctx && P.ctx.type === 'wave' ? pickedPart : undefined);
// Обычно вперёд выбраны 4 трека, но на открытой очереди это выглядело обрезанным списком — пока она на экране, их 25
// (в короткой подборке — сколько есть без повторов)
let depth = 4;
export function setQueueDepth(open) { depth = open ? 25 : 4; if (open) ensureAhead(); }
function ensureAhead() {
  if (!P.ctx) return;
  if (!P.shuffle) { autoContinue(); return; }
  const list = P.ctx.list, want = Math.max(4, Math.min(depth, Math.floor(list.length * 0.85) - 1));
  // удалённые посты (каталог ещё не пересобран) без живой копии в очередь не ставим
  for (let tries = 0; P.queue.length - P.qi - 1 < want && list.length && tries < want + 36; tries++) {
    pickedPart = undefined;
    const t = P.ctx.parts ? pickParts(P.ctx.parts) : pick(list);
    if (!t) break;
    if (isGone(t.key) && !altCopy(t)) continue;
    P.queue.push({ t, manual: false, part: partOf() });
  }
}

// Альбом/плейлист доигрывает последний трек — заранее ставим в очередь радио по нему,
// чтобы в машине не было тишины и следующий трек успел скачаться
export const autoplayOn = () => store.get(ukey('autoplay')) !== '0';
// «Вечер с альбомом»: после последней песни — тишина, а не радио и не повтор
let stopKeys = null;
export function stopAfter(keys) { stopKeys = keys; }
const stopHere = () => !!(stopKeys && P.queue.length && P.qi >= P.queue.length - 1 && stopKeys.has(P.queue[P.queue.length - 1].t.key));
function autoContinue() {
  if (stopHere()) return;
  if (P.repeat !== 'off' || !autoplayOn() || !P.queue.length) return;
  if (P.queue.length - P.qi - 1 > 0) return;
  const seed = P.queue[P.queue.length - 1].t;
  const r = resolveMix({ type: 'radio', id: seed.key });
  if (!r || r.list.length < 2) return;
  log('дальше — радио по «' + seed.t + '»');
  P.ctx = { type: 'radio', id: seed.key, title: 'Радио: ' + seed.t, list: r.list, parts: r.parts };
  P.shuffle = true; // только на этот раз, настройку не меняем
  ensureAhead();
}

// ---------- волна наготове ----------
// Первый трек следующей «Моей волны» выбран и скачан заранее: ▶ играет сразу после открытия плеера — не ждёт ни
// каталога, ни связи с Telegram, ни загрузки файла. Хранится localStorage `wnext` {k: ключ, p: часть волны, m: режим},
// сам файл — в обычном кеше музыки (в его лимите). Сыграл — выбирается следующий
const WN = 'wnext';
function waveNext() {
  const o = store.json(ukey(WN), null);
  if (!o || !o.k || o.m !== waveMode() || isGone(o.k) || hist.slice(-60).includes(o.k)) return null;
  const t = trackByKey(o.k);
  return t && !isBanned(t) ? { t, part: o.p } : null;
}
export const waveNextKey = () => (store.json(ukey(WN), null) || {}).k;
let wnKey = ''; // готовится или готов в этом запуске — cleanup его не трогает
// true — выбран новый трек (снимок для быстрого старта надо пересохранить). Качается экономно и только когда
// запас текущей музыки уже скачан
export function prepWave() {
  if (!C.full || document.hidden || P.loading || busy.loading || noNet() || off.job.active || off.limitMB() <= 0 || store.get('prefetch') === '0') return false;
  if (P.ctx && P.ctx.type === 'wave' && !audio.paused && P.queue.length - P.qi < 2) return false;
  if (!audio.paused) for (let j = 0; j <= ahead(); j++) { const x = P.queue[P.qi + j], e = x && cache.get(x.t.key); if (x && !(e && e.done)) return false; }
  let w = waveNext(), fresh = false;
  if (!w) {
    const l = waveSet(1);
    if (!l.length) return false;
    w = { t: l[0], part: l.part }; fresh = true;
    store.setJson(ukey(WN), { k: w.t.key, p: w.part, m: waveMode() });
  }
  if (wnKey !== w.t.key && !(off.isCached(w.t.key) && (off.isLevelled(w.t.key) || !levelOn()))) {
    wnKey = w.t.key;
    const ent = entry(w.t, false);
    if (!ent.done) ent.patient = true;
    ent.p.then(() => log('волна наготове: «' + w.t.t + '»'), () => { if (wnKey === w.t.key) wnKey = ''; });
  }
  return fresh;
}
// каталог дочитан: то, что включили раньше него (выбор был из группы и снимка), — пересобрать по полному
let earlyCtx = null;
export function catalogReady() {
  const c = earlyCtx; earlyCtx = null;
  if (!c || P.ctx !== c) return;
  if (MIX_TYPES.includes(c.type)) { refreshMix(); warmWave(refreshMix).catch(() => {}); return; }
  if (c.type === 'search' || c.type === 'list') return;
  const r = resolveCtx(c);
  if (r.list.length > c.list.length) { c.list = r.list; c._k = undefined; if (P.shuffle) repickAhead(); }
}

// Начать играть контекст. start — трек, с которого начать (или null)
const MIX_TYPES = ['wave', 'amix', 'gmix', 'radio'];
export function playContext(desc, start, opts = {}) {
  const r = resolveCtx(desc);
  const wn = desc.type === 'wave' && !start ? waveNext() : null;
  const rdy = wn && readyNow(wn.t) ? wn : null;
  const list = r.list.length || !rdy ? r.list : [rdy.t];
  if (!list.length) { if (!C.full) notice('Каталог ещё открывается — пара секунд'); return; }
  if (noNet()) {
    if (start && !readyNow(start)) { notice('Нет сети — этот трек не скачан'); return; }
    if (!start && !rdy && !list.some(readyNow)) { notice(anyReady() ? 'Нет сети, а отсюда ничего не скачано. Скачанное — в Медиатеке' : 'Нет сети, а скачанной музыки ещё нет'); return; }
  }
  if (MIX_TYPES.includes(desc.type) && opts.shuffle == null) opts.shuffle = true; // миксы всегда перемешаны
  if (opts.shuffle != null) { P.shuffle = opts.shuffle; store.set(ukey('shuffle'), P.shuffle ? '1' : '0'); }
  P.ctx = { ...desc, list, parts: r.parts, hits: r.hits };
  if (!C.full) earlyCtx = P.ctx;
  if (MIX_TYPES.includes(desc.type)) warmWave(refreshMix).catch(() => {});
  if (P.shuffle) {
    P.queue = P.queue.slice(Math.max(0, P.qi - 30), P.qi + 1); // хвост истории для «назад»
    P.qi = P.queue.length - 1;
    pickedPart = undefined;
    const inMem = onlyReady();
    if (rdy) { log('волна: первый трек был наготове'); store.del(ukey(WN)); }
    const first = start || (rdy && rdy.t) || (r.first && (!inMem || readyNow(r.first)) && r.first) || (r.parts ? pickParts(r.parts) : pick(list));
    if (!first) { P.qi = P.queue.length - 1; notice('Здесь нечего играть'); return; }
    P.queue.push({ t: first, manual: false, part: start ? undefined : rdy ? rdy.part : partOf() });
    if (desc.type === 'wave' && r.parts) log('волна: ' + partsInfo(r.parts));
    P.qi = P.queue.length - 1;
    ensureAhead();
  } else {
    P.queue = list.map((t) => ({ t, manual: false }));
    P.qi = Math.max(0, start ? list.indexOf(start) : onlyReady() ? list.findIndex(readyNow) : 0);
  }
  playAt(P.qi);
}

// Пересобрать играющий микс (пришли похожие/хиты из Deezer, сменили режим волны): играющий и следующий остаются
export function refreshMix() {
  if (!P.ctx || !MIX_TYPES.includes(P.ctx.type)) return;
  const r = resolveMix(P.ctx);
  if (!r || !r.list.length) return;
  P.ctx.list = r.list; P.ctx.parts = r.parts; P.ctx.hits = r.hits; P.ctx._k = undefined;
  repickAhead();
  emit();
}

export function setShuffle(on) {
  P.shuffle = on;
  store.set(ukey('shuffle'), on ? '1' : '0');
  if (!P.ctx) { emit(); return; }
  const cur = current();
  const manual = P.queue.slice(P.qi + 1).filter((x) => x.manual);
  P.queue = P.queue.slice(0, P.qi + 1).concat(manual);
  if (!on) {
    const i = cur ? P.ctx.list.indexOf(cur) : -1;
    P.queue = P.queue.concat(P.ctx.list.slice(i + 1).map((t) => ({ t, manual: false })));
  } else ensureAhead();
  prefetch();
  emit();
}
export function cycleRepeat() {
  P.repeat = P.repeat === 'off' ? 'all' : P.repeat === 'all' ? 'one' : 'off';
  store.set(ukey('repeat'), P.repeat);
  emit();
}

export function playNext(t) {
  P.queue.splice(P.qi + 1, 0, { t, manual: true });
  if (P.qi < 0) { P.qi = 0; playAt(0); }
  prefetch(); emit();
}
export function addToQueue(t) {
  let i = P.qi + 1;
  while (i < P.queue.length && P.queue[i].manual) i++;
  P.queue.splice(i, 0, { t, manual: true });
  if (P.qi < 0) { P.qi = 0; playAt(0); }
  prefetch(); emit();
}
// перетащили в очереди: трек становится «вашим» (manual), если лёг среди добавленных вами
export function moveInQueue(i, j) {
  if (i <= P.qi || j <= P.qi || i >= P.queue.length || j >= P.queue.length || i === j) return;
  const x = P.queue.splice(i, 1)[0];
  P.queue.splice(j, 0, x);
  const prev = P.queue[j - 1], nx = P.queue[j + 1];
  x.manual = !!((j - 1 > P.qi && prev && prev.manual) || (nx && nx.manual));
  prefetch(); emit();
}
export function removeFromQueue(i) {
  if (i <= P.qi || i >= P.queue.length) return;
  P.queue.splice(i, 1);
  ensureAhead(); prefetch(); emit();
}

// ---------- загрузка ----------
const cache = new Map(); // key -> {p, ctl, pre, done}
const blobType = (m) => (/flac/i.test(m) ? 'audio/flac' : m);
// Быстрый старт (играть начало, пока докачивается) кончается подменой файла посреди песни — на iPhone это слышно.
// Поэтому ждём полный файл до QUICK_WAIT секунд от нажатия (обычно трек целиком качается за 3–5 с);
// начало играем сразу, только если загрузка явно медленная (по оценке — дольше QUICK_SLOW секунд).
const QUICK_WAIT = 8, QUICK_SLOW = 20;
// сколько текущий трек ждёт выравнивания громкости уже скачанного файла (потом играет как есть)
const LEVEL_WAIT = 4;
// первые секунды песни телефон не качает следующие треки (расшифровка — тяжёлая работа для телефона)
const QUIET_MS = 6000;
let quietUntil = 0, quietT = null;
// файл из памяти телефона — в фоновый поток кусками по 2 МБ (сразу целиком — лишняя копия в памяти)
async function feedAll(lv, blob, bytes) {
  if (bytes) { lv.feed(bytes, bytes.length, true); return; }
  const n = blob.size, step = 2 * 1048576;
  for (let o = 0; o < n && !lv.failed; o += step) {
    const u = new Uint8Array(await blob.slice(o, Math.min(n, o + step)).arrayBuffer());
    lv.feedPart(u, o + u.length >= n);
  }
}
// noLevel — трек включают прямо сейчас и играть будут файлом (не потоком): не выравниваем, чтобы не ждать
// формат файла для лога: по первым байтам (подпись файла), иначе по типу из Telegram
function fmtName(mime, b) {
  const s4 = b && b.length > 4 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : '';
  if (s4 === 'fLaC') return 'FLAC';
  if (s4.slice(0, 3) === 'ID3' || (b && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'MP3';
  if (s4 === 'RIFF') return 'WAV';
  if (s4 === 'OggS') return 'OGG';
  if (b && b.length > 8 && String.fromCharCode(b[4], b[5], b[6], b[7]) === 'ftyp') return 'M4A';
  return (mime || '?').replace(/^audio\//, '');
}
function entry(t, isCurrent, noLevel) {
  if (cache.has(t.key)) { const e = cache.get(t.key); if (isCurrent && e.promote) e.promote(); return e; }
  const ctl = { cancelled: false, prefixBytes: 2 * 1048576 };
  let preRes;
  const pre = new Promise((r) => { preRes = r; });
  // «начало файла» играло бы без выравнивания громкости — с выравниванием ждём файл (или поток)
  const levelling = levelOn() && !noLevel;
  ctl.skipPic = !levelling; // вшитую в файл обложку качать последней (выравниванию нужен файл подряд)
  if (isCurrent && store.get('quick') !== '0' && !canStream() && !levelling) ctl.onPrefix = (bytes, mime, eta) => { ent.eta = eta; preRes(URL.createObjectURL(new Blob([bytes], { type: blobType(mime) }))); };
  const ent = { ctl, pre, done: false, last: null, sink: null };
  // эту песню ждут прямо сейчас: текущая — или та, на которую переключили с экрана блокировки и ждём (pend, см. go).
  // Раньше ждущая pend считалась запасом: качалась «экономно» (~384 КБ/с), а если текущая ещё докачивалась
  // (играла потоком), вставала в очередь за ней — а та на паузе: переключение не происходило до конца песни (20.12)
  const wanted = () => (pend ? pend.t === t : current() === t && !ent.patient);
  // скачанное подряд начало — для потокового воспроизведения (и тем, кто подключится позже).
  // С выравниванием громкости поток получает уже исправленные байты из фонового потока.
  const toSink = (b, end, fin) => { ent.last = [b, end, fin]; if (ent.sink) ent.sink(b, end, fin); };
  let lv, raw = null;
  const mkLevel = (size, blob) => {
    lv = levelJob(t.key, t.t, size, (b, end, fin) => { ent.lvSent = true; if (!ent.dl && current() === t) { P.progress = Math.min(1, end / size); P.lvl = !fin; emitProgress(); } toSink(b, end, fin); },
      (got) => { if (!got && raw) toSink(raw[0], raw[1], raw[2]); }, isCurrent, blob);
    ent.lv = lv;
  };
  // Бросить выравнивание («не успело», нажали ▶, экран заблокирован). Поток получает байты из выравнивания,
  // и раньше, если его бросали, когда поток уже играл выровненное, поток так и оставался с половиной песни:
  // звук вставал посреди (11.12, ПК: «Лесная царевна» встала на 2:30, через 15 с сторож переключил на файл).
  // Теперь: поток уже играет выровненное — выравнивание доделывается для него; иначе поток получит исходник
  ent.dropLevel = (why) => {
    if (!lv || lv.failed) return;
    if (ent.sink && ent.lvSent) { log('громкость «' + t.t + '»: поток уже играет выровненное — досчитываю для него'); return; }
    log(why); lv.cancel();
    if (raw) toSink(raw[0], raw[1], raw[2]); else ent.last = null;
  };
  // Громкость по ходу загрузки (по уже скачанному началу) — только у трека, который ждут сейчас.
  // Предзагрузка выравнивается, когда скачана целиком: по всему файлу, без поправки посреди песни
  let progressive = isCurrent;
  ctl.onContig = (b, end, fin) => {
    raw = [b, end, fin];
    if (lv === undefined) { if (!levelling) lv = null; else if (progressive) mkLevel(b.length); }
    if (lv && !lv.failed) lv.feed(b, end, fin); else toSink(b, end, fin);
  };
  // предзагрузка стала текущим треком посреди загрузки — выравниваем уже по ходу, с того, что скачано
  ent.promote = () => {
    if (lv && lv.hurry) lv.hurry();
    if (progressive) return;
    progressive = true;
    if (lv === undefined && levelling && raw && !raw[2]) { ent.last = null; mkLevel(raw[0].length); if (lv && !lv.failed) lv.feed(raw[0], raw[1], raw[2]); else if (raw) toSink(raw[0], raw[1], raw[2]); }
  };
  // готовый файл: с выравниванием — исправленный (подождём фоновый поток, но не вечно)
  const finalUrl = async (blob, bytes, saved) => {
    // трек уже убрали из очереди (пока читался файл) — не выравниваем впустую
    if (ctl.cancelled) return URL.createObjectURL(blob);
    if (lv === undefined && levelling) { mkLevel(bytes ? bytes.length : blob.size, bytes ? null : blob); if (lv) await feedAll(lv, blob, bytes); }
    if (lv && !lv.failed) {
      // трек, который ждут прямо сейчас, ждёт не дольше LEVEL_WAIT: лучше сыграть как есть, чем молчать.
      // (предзагрузка может стать текущим треком посреди ожидания — поэтому проверяем каждую секунду)
      const TICK = {};
      let all = 0, mine = 0, out = TICK;
      // экран заблокирован: без звука iOS усыпляет плеер — ждём не больше секунды
      // ждут переключения с экрана блокировки (pend) — текущая песня звучит, тишины нет: можно подождать как на виду
      while (out === TICK && all < 60 && mine < (document.hidden && !(pend && pend.t === t) ? 1 : LEVEL_WAIT)) {
        out = await Promise.race([lv.done, sleep(1000).then(() => TICK)]);
        all++; if (wanted()) { mine++; if (lv.hurry) lv.hurry(); } // patient — трек готовят заранее, его ещё никто не ждёт
      }
      // на диск вместо исходного — только точно выровненный (по началу — следующий раз выровняется заново)
      if (out && out !== TICK) return diskUrl(t, out, lv.exact ? saved : null);
      if (!lv.failed) ent.dropLevel('громкость «' + t.t + '»: не успела за ' + all + ' с — играю как есть');
    }
    return URL.createObjectURL(blob);
  };
  ent.p = (async () => {
    const cb = await off.getBlob(t.key);
    if (cb) {
      ent.got = true;
      if (off.isLevelled(t.key)) { log('«' + t.t + '» — из памяти телефона, громкость уже выровнена'); return URL.createObjectURL(cb); }
      log('«' + t.t + '» — из памяти телефона'); return finalUrl(cb, null, Promise.resolve(true));
    }
    const t0 = performance.now();
    // текущий трек — во много потоков, предзагрузка — скромнее, чтобы не мешать
    const threads = isCurrent ? parseInt(store.get('threads') || '12', 10) : 6;
    ctl.isNow = () => wanted() && !ent.done; // эту песню ждут — у неё приоритет в загрузках
    // экономная загрузка (dlsched.js): ровным темпом качается всё, что не ждут прямо сейчас, — запас следующих,
    // трек с прошлого раза и конец текущего, когда скачано больше чем на PACE_AHEAD с вперёд от того, что звучит.
    // Перемотали дальше скачанного, переключили на этот трек — снова на полной скорости
    ctl.dur = t.d || 0;
    ctl.pace = (have, size) => {
      if (store.get('pace') === '0') return false;
      if (!wanted()) return true;
      // текущий — только если он уже играет потоком: без потока плеер ждёт весь файл, и его надо качать быстро
      if (!curStream || curStream.ent !== ent) return false;
      const d = t.d || audio.duration;
      if (!d || !size || !isFinite(d)) return false;
      return (have / size) * d - posNow() > PACE_AHEAD;
    };
    ctl.boost = () => { const x = P.queue[P.qi + 1], c = current(), e = c && cache.get(c.key); return !!(x && x.t === t && e && e.done && (document.hidden || Date.now() - skipAt < 60000)); };
    ctl.paceLog = (kbs, mb) => log('«' + t.t + '»: дальше качаю экономно, ~' + kbs + ' КБ/с (скачано ' + mb + ' МБ' + (wanted() ? ', запас больше ' + PACE_AHEAD + ' с' : ', его ещё не ждут') + ')');
    ent.dl = true; // пока качается — полоса показывает загрузку, потом — выравнивание громкости
    const r = await B.download(t.src, t.id, (done, total) => {
      if (current() === t) { P.progress = done / total; emitProgress(); }
    }, ctl, threads);
    ent.dl = false;
    const sec = (performance.now() - t0) / 1000;
    log('скачан «' + t.t + '»: ' + (r.bytes.length / 1048576).toFixed(1) + ' МБ ' + fmtName(r.mime, r.bytes) + ' за ' + sec.toFixed(1) + ' с' + (isCurrent ? '' : ' (предзагрузка)'));
    ent.got = true;
    fileLyrics(t.key, r.bytes);
    const blob = new Blob([r.bytes], { type: blobType(r.mime) });
    const saved = off.save(t.key, blob).catch(() => false);
    return finalUrl(blob, r.bytes, saved);
  })();
  ent.p.then(() => {
    // файл готов — копии байтов для потока больше не нужны (память телефона: иначе +1 файл на каждый трек в запасе)
    ent.last = null; raw = null; ent.lv = null; lv = null;
    ent.done = true; preRes(null); if (current() === t) busy.loading = false; onDownloaded(t); }, (e) => {
    preRes(null);
    if (current() === t) busy.loading = false;
    if (cache.get(t.key) === ent) cache.delete(t.key);
    if (!ctl.cancelled) log('ошибка загрузки «' + t.t + '»: ' + (e.errorMessage || e.message || e));
    // Предзагрузка сорвалась (тоннель, трасса) — раньше её больше никто не повторял, и когда песня кончалась
    // на заблокированном экране, следующий качался при выключенном звуке: iOS усыплял плеер, музыка вставала.
    // Теперь повторяем, пока звучит текущая
    // удалённый пост повторять бессмысленно (лог: 7 минут «сообщение не найдено» каждые 4–8 с) — подменит prefetch
    const gone = (e && e.gone) || /не найдено|MEDIA_EMPTY/i.test((e && (e.errorMessage || e.message)) || '');
    if (gone) { markGone(t.key); goneNoted(); }
    if (!ctl.cancelled && current() !== t) { clearTimeout(pfRetryT); pfRetryT = setTimeout(prefetch, gone ? 0 : 8000); }
  });
  cache.set(t.key, ent);
  return ent;
}
// Выровненный трек — на диск телефона вместо исходного, играем оттуда. Раньше каждый трек очереди лежал
// в оперативной памяти страницы (~30 МБ), а во время выравнивания следующего — ещё 3–4 копии сразу.
// Вместе с каталогом (~220 МБ) это и могло быть причиной, по которой iOS закрывал плеер в машине.
async function diskUrl(t, out, saved) {
  const b = new Blob([out], { type: 'audio/flac' });
  try {
    if (saved && (await saved) && (await off.replace(t.key, b, { lv: 1 }))) {
      const d = await off.getBlob(t.key);
      if (d) return URL.createObjectURL(d);
    }
  } catch (e) { log('громкость «' + t.t + '»: на диск не записалось (' + (e.message || e) + ') — держу в памяти'); }
  return URL.createObjectURL(b);
}
let progT = 0;
function emitProgress() { const n = performance.now(); if (n - progT > 300) { progT = n; emit(); } }

const ahead = () => Math.max(0, Math.min(5, parseInt(store.get('ahead') || '2', 10)));
const PACE_AHEAD = 45; // с: на столько вперёд скачанного хватает, чтобы пережить паузу Telegram (9–16 с) с запасом
function cleanup() {
  const keep = new Set();
  const cur = current();
  if (cur) keep.add(cur.key);
  if (pend) keep.add(pend.t.key);
  if (wnKey && wnKey === waveNextKey()) keep.add(wnKey);
  for (let j = 1; j <= Math.max(1, ahead()); j++) { const x = P.queue[P.qi + j]; if (x) keep.add(x.t.key); }
  for (const [k, v] of cache) {
    if (!keep.has(k)) {
      v.ctl.cancelled = true;
      if (v.lv) v.lv.cancel();
      v.p.then((u) => setTimeout(() => URL.revokeObjectURL(u), 3000)).catch(() => {});
      cache.delete(k);
    }
  }
}
// Качаем строго по одному: текущий → следующий → через один. Так ничто не делит канал,
// а в запасе лежат готовые треки на случай тоннеля или плохой связи
let pfRetryT = null, pfCheckAt = 0;
function prefetch() {
  // очередь кончается (альбом, плейлист) — продолжение-радио добавляем заранее, а не в момент окончания:
  // иначе первый трек радио ещё не скачан, а в фоне качать при выключенном звуке iPhone не даёт
  if (P.queue.length && P.qi >= P.queue.length - 1 && (document.hidden || (audio.duration && audio.duration - audio.currentTime < 120))) autoContinue();
  cleanup();
  if (store.get('prefetch') === '0') return;
  clearTimeout(quietT);
  const wait = quietUntil - Date.now();
  // в фоне (CarPlay, экран заблокирован) следующие качаем сразу: там важнее запас, чем плавность интерфейса
  if (wait > 0 && !document.hidden) { quietT = setTimeout(prefetch, wait); return; }
  const cur = current();
  let prevDone = !!(cur && cache.get(cur.key) && cache.get(cur.key).done);
  for (let j = 1; j <= ahead() && prevDone; j++) {
    const x = P.queue[P.qi + j];
    if (!x) break;
    // удалённый пост: та же песня из другого поста; нет такой — не качаем, playAt его пропустит
    if (isGone(x.t.key) && !swapGone(x)) continue;
    if (noNet() && !readyNow(x.t)) break; // без сети качать нечего; появится — продолжим
    const e = entry(x.t, false);
    prevDone = e.done;
  }
}
// удалённый пост в очереди — подменить той же песней из другого поста. true — подменили
function swapGone(x) {
  if (!x || !x.t || !isGone(x.t.key)) return false;
  const alt = altCopy(x.t);
  if (!alt) return false;
  log('«' + x.t.t + '» удалён — играю ту же песню из другого поста' + (alt.src !== x.t.src ? ' (из ' + ({ g: 'группы', c: 'канала', m: 'MusicBox', h: 'чата', a: 'архивов' }[alt.src] || alt.src) + ')' : ''));
  x.t = alt;
  goneNoted();
  return true;
}
function onDownloaded(t) { const i = P.queue.findIndex((x, j) => j >= P.qi && x.t === t); if (i >= P.qi && i <= P.qi + ahead()) prefetch(); }

// ---------- потоковое воспроизведение ----------
// Трек играет, пока качается, из одного потока — без подмены файла (stream.js).
// Не вышло (телефон не умеет, не FLAC) — ждём полный файл, как раньше.
let curStream = null, streamSaid = false;
function canStream() {
  if (store.get('quick') === '0' || store.get('stream') === '0') return false;
  const c = streamCodec();
  if (!streamSaid) { streamSaid = true; log('поток: ' + streamKind() + (c ? ', FLAC (' + c + ')' : ', FLAC не умеет')); }
  return !!c && store.get('stream_bad') !== String(window.APP_VER || '');
}
function openStream(ent) {
  const st = createStream(audio, log);
  st.ent = ent;
  curStream = st; // ошибка аудио ещё до старта — тоже через st.fail
  endSilence();
  setSrc(st.url);
  ent.sink = (b, end, fin) => st.push(b, end, fin);
  if (ent.last) st.push(ent.last[0], ent.last[1], ent.last[2]);
  return st;
}
// ---------- без пауз между песнями (компьютер) ----------
// Следующая песня дописывается в тот же поток сразу за последним сэмплом этой: браузер играет их как одну запись,
// перехода не слышно. Один <audio> — одна общая шкала времени на несколько песен, поэтому на компьютере
// audio.currentTime и audio.duration подменены временем внутри текущей песни: остальному плееру знать об этом не нужно.
// iPhone не трогаем: там поток капризный, а фон только что стабилизирован.
let tBase = 0, seam = null, seamT = null, seamBusy = false; // seam: { x — элемент очереди, t, ent, p — песня в потоке }
export const canSeam = () => canVolume() && !window.ManagedMediaSource && !!window.MediaSource;
export const seamOn = () => canSeam() && store.get('seam') !== '0';
function setSrc(u) { tBase = 0; seam = null; srcAt = Date.now(); audio.src = u; }
// готовый файл — тоже потоком: только к потоку можно дописать следующую песню. null — играть файлом
async function seamStream(ent, url, my) {
  try {
    const u = new Uint8Array(await (await fetch(url)).arrayBuffer());
    if (my !== req || !isFlac(u)) return null;
    ent.last = null;
    const st = openStream(ent);
    st.whole(u);
    const w = await Promise.race([st.ready.then(() => ''), st.failed, sleep(4000).then(() => 'долго открывается')]);
    if (!w && my === req) return st;
    closeStream(st);
    if (w) { log('без пауз: поток не пошёл (' + w + ') — играю файлом'); if (streamBroken(w)) store.set('stream_bad', String(window.APP_VER || '')); }
  } catch (e) { log('без пауз: ' + e.message + ' — играю файлом'); }
  return null;
}
// что пойдёт следом без паузы: то же, что выбрал бы next(); спорные случаи — обычным путём
function seamNext() {
  if (!seamOn() || pend || sleepTrack || P.repeat === 'one' || P.partial || waitingFull || silent || P.loading) return null;
  const x = P.queue[P.qi + 1];
  return x && x.noSeam !== x.t && (x.manual || !isBanned(x.t)) && !isGone(x.t.key) ? x : null;
}
function seamTick() {
  const st = curStream;
  if (!st || !st.alive() || seamBusy) return;
  if (seam) {
    if (seam.p.bad) { log('без пауз: «' + seam.t.t + '» — ' + seam.p.bad + ', начнётся как обычно'); seam.x.noSeam = seam.t; seam = null; return; }
    if (seamNext() !== seam.x || seam.x.t !== seam.t) { seam = null; st.unchain(); return; } // очередь поменяли
    const at = seam.p.base, left = at == null ? 1 : at - rawTime(audio);
    if (left <= 0.001) crossSeam();
    else if (left < 0.6 && !seamT && !audio.paused) seamT = setTimeout(() => { seamT = null; seamTick(); }, left * 1000 + 8);
    return;
  }
  const d = audio.duration;
  if (audio.paused || !d || d - audio.currentTime > 25) return;
  const x = seamNext(), e = x && cache.get(x.t.key);
  if (!e || !e.done) return;
  const my = req, t = x.t;
  seamBusy = true;
  e.p.then((u) => fetch(u)).then((r) => r.arrayBuffer()).then((b) => {
    if (my !== req || curStream !== st || !st.alive() || seamNext() !== x || x.t !== t) return;
    const u = new Uint8Array(b);
    if (!isFlac(u)) { x.noSeam = t; return; }
    seam = { x, t, ent: e, p: st.chain(u) };
  }).catch((er) => { x.noSeam = t; log('без пауз: ' + er.message); }).finally(() => { seamBusy = false; });
}
// Звук уже идёт дальше сам — остаётся перевести на новую песню всё остальное
function crossSeam() {
  const s = seam, st = curStream, old = current();
  seam = null; clearTimeout(seamT); seamT = null;
  if (old) { if (!curCountedPlay) countPlay(old); markFinished(old.key); chores.push(() => nudge(old, 1)); }
  const my = ++req;
  if (st.ent.sink) st.ent.sink = null;
  st.ent = s.ent; tBase = s.p.base; st.advance();
  P.qi++; P.progress = 1; P.lvl = false; curCountedPlay = false; fails = 0; goneSkips = 0; starve = null; lastCT = 0;
  st.failed.then((why) => streamFailed(st, why, s.t, s.ent, my));
  setMeta(s.t);
  log('играет «' + s.t.t + '» (без паузы)');
  playStartedAt = Date.now(); quietUntil = Date.now() + QUIET_MS;
  chores.push(ensureAhead);
  emit();
  setTimeout(() => { if (my !== req) return; doChores(); watchStart(); prefetch(); emit(); persist(); }, 0);
}
audio.addEventListener('timeupdate', seamTick);
function closeStream(st) {
  if (!st) return;
  st.close();
  if (st.ent.sink) st.ent.sink = null;
  if (curStream === st) curStream = null;
}
// поломка самого механизма (а не одного файла) — до следующей версии плеера играем по-старому
// (в фоне iOS может не открыть поток — это не поломка)
const streamBroken = (why) => /addSourceBuffer|буфер|аудио|не открылся|Error/.test(why) && !/не FLAC|STREAMINFO|кадр|частота/.test(why) && !document.hidden;
function streamFailed(st, why, t, ent, my) {
  if (curStream !== st || my !== req) return;
  if (streamBroken(why)) store.set('stream_bad', String(window.APP_VER || ''));
  const pos = audio.currentTime;
  log('поток сломался (' + why + ', позиция ' + pos.toFixed(1) + ' с) — доигрываю из полного файла');
  P.loading = !ent.done; waitingFull = true; emit();
  ent.p.then((full) => { if (my === req && current() === t && curStream === st) { closeStream(st); audio.disableRemotePlayback = false; swapToFull(full, null); } }).catch(() => {});
}

// ---------- тишина вместо паузы ----------
// Экран заблокирован (CarPlay, карман): если между песнями звук останавливается, iPhone через несколько секунд
// усыпляет Telegram — докачка встаёт, и музыка молчит, пока не откроешь телефон. Поэтому, пока следующий трек
// качается (или связь пропала посреди песни), тот же аудиоканал играет тишину по кругу: для iPhone музыка идёт.
// Тишина — WAV на 1 секунду (16 КБ в памяти, один на всё время работы).
let silenceUrl = null, silent = false;
function silenceSrc() {
  if (silenceUrl) return silenceUrl;
  const rate = 8000, n = rate * 2, b = new ArrayBuffer(44 + n), v = new DataView(b);
  const str = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n, true);
  silenceUrl = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  return silenceUrl;
}
function keepAlive() {
  if (silent) return;
  silent = true;
  audio.loop = true;
  audio.disableRemotePlayback = false;
  setSrc(silenceSrc());
  audio.play().then(() => log('экран заблокирован — пока качается, играю тишину'), (e) => { silent = false; audio.loop = false; log('тишина не включилась: ' + e.message); });
}
function endSilence() { if (silent) { silent = false; audio.loop = false; } }

// ---------- воспроизведение ----------
let skipAt = 0; // когда последний раз пропустили песню
const chores = []; // отложенное до начала звука (см. playAt)
function doChores() {
  const q = new Set([repickAhead, ensureAhead]), all = chores.splice(0), l = all.filter((f) => !q.has(f)); // сначала учёт, потом один подбор
  for (const f of q) if (all.includes(f)) l.push(f);
  for (const f of l) { try { f(); } catch (e) { log('очередь: ' + e.message); } }
}
let pend = null; // переключение, ждущее скачивания (см. go): { x: элемент очереди, t: трек, cur: загрузка текущего на паузе }
let req = 0, playStartedAt = 0, fails = 0, curCountedPlay = false, goneSkips = 0;
export async function playAt(i, { autoplay = true, seek = 0 } = {}) {
  if (i < 0 || i >= P.queue.length) return;
  dropPend();
  const prev = current();
  let skipped = false;
  if (prev && i !== P.qi && audio.currentTime < 30 && audio.currentTime > 0 && !curCountedPlay && P.qi >= 0) {
    const part = P.queue[P.qi] && P.queue[P.qi].t === prev ? P.queue[P.qi].part : undefined;
    skipped = i > P.qi; skipAt = Date.now();
    chores.push(() => { markSkipped(prev.key); markPart(part, false); nudge(prev, -2); });
  }
  P.qi = i;
  // Учёт пропуска и подбор следующих проходят всю волну: на заблокированном iPhone это 0,4–1,1 с, и раньше они шли ДО смены
  // звука (лог 22.12: кнопка 287,4 → смена 288,5, хотя трек был готов). Теперь — после того, как новая песня зазвучала;
  // сразу — только если впереди в очереди почти пусто
  if (skipped) chores.push(repickAhead);
  chores.push(ensureAhead);
  if (P.queue.length - P.qi - 1 < 2 || !P.queue[i]) doChores();
  swapGone(P.queue[i]);
  const t = current();
  // пост удалён (уже знаем) и другой копии нет — пропускаем сразу, без запросов
  if (t && autoplay && isGone(t.key)) {
    ++req;
    if (++goneSkips > 60) { goneSkips = 0; log('подряд одни удалённые треки — остановился'); endSilence(); pausedAt = Date.now(); audio.pause(); P.loading = false; emit(); return; }
    log('«' + t.t + '» удалён, другой копии нет — пропускаю');
    setTimeout(() => next(true), 0);
    return;
  }
  // нет сети, а трек не скачан — не ждём: дальше то, что есть в памяти
  if (t && autoplay && noNet() && !readyNow(t) && anyReady() && !document.hidden) {
    ++req;
    log('нет сети, «' + t.t + '» не скачан — играю скачанное');
    notice('Нет сети — играю скачанное');
    endSilence(); pausedAt = Date.now(); audio.pause(); P.loading = false;
    setTimeout(() => next(true), 0);
    return;
  }
  const my = ++req;
  quietUntil = Date.now() + 60000; // пока трек не заиграл (и ещё QUIET_MS после) — следующие не качаем
  P.loading = true; P.progress = 0; P.lvl = false; curCountedPlay = false;
  const ready0 = cache.get(t.key);
  starve = null;
  closeStream(curStream);
  if (autoplay && !holdPlay && document.hidden && !(ready0 && ready0.done)) keepAlive();
  else { endSilence(); pausedAt = Date.now(); audio.pause(); }
  if (autoplay && !holdPlay) setPlaying(true);
  setMeta(t);
  // песня готова — сначала звук, перерисовка сразу после него (setTimeout сработает уже после audio.play)
  if (ready0 && ready0.done) setTimeout(emit, 0); else emit();
  cleanup();
  const t0 = performance.now();
  // Выравнивание громкости никогда не задерживает старт: если трек пойдёт не потоком (перемотка, фон,
  // телефон без потока), он играет как есть, а выравниваются следующие — пока играет этот.
  const willStream = !seek && !document.hidden && store.get('quick') !== '0' && canStream();
  // В фоне (экран заблокирован, CarPlay) трек и так играет только целиком скачанным, а выравнивание идёт
  // параллельно загрузке и кончается через ~1 с после неё — поэтому там выравниваем: громкость в машине
  // не должна прыгать на +10 дБ. «Как есть» — только на виду, когда иначе пришлось бы ждать
  // в фоне ждать нельзя (без звука iOS усыпляет плеер): трек из памяти телефона, которого нет среди
  // подготовленных, — сразу как есть; скачанный, но ещё выравниваемый, — тоже (см. ниже)
  const bgNow = document.hidden && !cache.has(t.key) && off.isCached(t.key);
  const noLevel = (!willStream && !document.hidden) || bgNow;
  if (levelOn() && noLevel && !cache.has(t.key)) log('громкость «' + t.t + '»: этот трек — как есть, чтобы не ждать (следующие выровняю заранее)');
  const ent = entry(t, true, noLevel);
  // нажали ▶, пока трек из прошлого запуска ещё выравнивался заранее: не ждём — этот раз как есть
  if (ent.patient) { ent.patient = false; if (!ent.done && ent.lv && !ent.lv.failed) ent.dropLevel('громкость «' + t.t + '»: ещё не готова — этот раз как есть'); }
  else if (document.hidden && ent.got && !ent.done && ent.lv && !ent.lv.failed) ent.dropLevel('экран заблокирован: громкость «' + t.t + '» ещё выравнивается — играю как есть, ждать нельзя');
  if (willStream && !ent.done) ent.ctl.headFirst = true; // сначала начало файла — поток заиграет раньше
  busy.loading = !ent.done;
  let url, partial = false, st = null;
  try {
    // экран заблокирован / CarPlay / Telegram свёрнут: iPhone может притормозить докачку — тогда песня встанет
    // посреди. Поэтому в фоне играем только целиком скачанный файл (лучше пауза между песнями, чем внутри)
    if (seamOn() && canStream() && (ent.done || document.hidden || seek)) {
      url = await ent.p;
    } else if (ent.done || store.get('quick') === '0' || document.hidden) url = await ent.p;
    else if (!seek && canStream()) {
      // играть из потока, как только впереди есть пара секунд звука; полный файл раньше — играем его
      st = openStream(ent);
      const w = await Promise.race([st.ready.then(() => 'поток'), st.failed, ent.p.then(() => 'файл')]);
      if (my !== req) { closeStream(st); return; }
      if (w !== 'поток') {
        if (w !== 'файл') { log('поток не пошёл: ' + w + ' — жду полный файл'); if (streamBroken(w)) store.set('stream_bad', String(window.APP_VER || '')); }
        closeStream(st); st = null;
        url = await ent.p;
      }
    } else {
      // что раньше: начало файла (быстрый старт) или весь файл
      const pre = await Promise.race([ent.pre, ent.p.then(() => null)]);
      // ждём полный файл: подмена файла посреди песни даёт слышимую запинку
      if (pre && !ent.done && !(ent.eta > QUICK_SLOW)) {
        const left = QUICK_WAIT * 1000 - (performance.now() - t0);
        if (left > 0) await Promise.race([ent.p.catch(() => null), sleep(left)]);
        if (!ent.done && my === req) log('полный файл не успел за ' + QUICK_WAIT + ' с — играю начало');
      }
      if (pre && !ent.done) { url = pre; partial = true; } else url = await ent.p;
    }
    if (!st && url && !partial && my === req && seamOn() && canStream()) { st = await seamStream(ent, url, my); if (st && seek) audio.currentTime = seek; }
  } catch (e) {
    closeStream(st);
    if (my !== req) return;
    P.loading = false; emit();
    if (!autoplay) return;
    const msg = (e && (e.errorMessage || e.message)) || '';
    const missing = /не найдено|FILE_REFERENCE|MEDIA_EMPTY/i.test(msg);
    // нет связи (тоннель, лифт) — ждём и повторяем тот же трек до ~2 минут; битый трек — пропускаем
    const delays = [2, 3, 5, 8, 12, 15, 15, 20, 20, 20];
    // пост удалён — та же песня из другого поста, если есть (иначе пропускаем, как раньше)
    if (missing) { if (e && e.gone) markGone(t.key); if (swapGone(P.queue[i])) { playAt(i, { seek }); return; } }
    // сети нет, а скачанное есть — музыка не должна молчать две минуты
    if (!missing && isOffline() && (noNet() || fails >= 1) && anyReady()) {
      fails = 0; log('нет сети — играю скачанное'); if (!document.hidden) notice('Нет сети — играю скачанное');
      next(true); return;
    }
    if (!missing && fails < delays.length) {
      const d = delays[fails++];
      log('нет связи? повтор через ' + d + ' с (' + fails + '/' + delays.length + ')');
      await sleep(d * 1000);
      if (my === req) playAt(i, { seek });
    } else { fails = 0; log('трек недоступен, пропускаю'); next(true); }
    return;
  }
  if (my !== req) { if (st) closeStream(st); return; }
  fails = 0; goneSkips = 0;
  P.partial = partial; waitingFull = false;
  if (st) {
    st.failed.then((why) => streamFailed(st, why, t, ent, my));
  } else {
    endSilence();
    audio.disableRemotePlayback = false;
    setSrc(url);
    if (seek) { try { audio.currentTime = seek; } catch (e) {} }
  }
  P.loading = false;
  if (autoplay && holdPlay) { holdPlay = false; log('на паузе — не включаю'); }
  else if (autoplay) {
    const tp = performance.now();
    // play() в фоне может зависнуть навсегда (iPhone не дал запустить звук) — тогда хотя бы видно в логе
    const playWarn = setTimeout(() => { if (my === req) log('звук не запустился за 6 с (' + (document.hidden ? 'экран заблокирован' : 'на виду') + ', готовность ' + audio.readyState + ')'); }, 6000);
    try {
      await audio.play();
      clearTimeout(playWarn);
      mediaButtons();
      const now = performance.now(), inPlay = (now - tp) / 1000;
      log('играет «' + t.t + '» (ожидание ' + ((now - t0) / 1000).toFixed(1) + ' с' + (partial ? ', быстрый старт' : st ? ', поток' : '') + steps(ent.ctl, t0) +
        (inPlay >= 0.3 ? ', из них запуск звука ' + inPlay.toFixed(1) + ' с' : '') + ')');
    }
    catch (e) { clearTimeout(playWarn); log('play(): ' + e.name + ' ' + e.message); }
  }
  if (partial) {
    ent.p.then((full) => { if (my === req && current() === t) swapToFull(full, url); }).catch(() => resumeAfterBreak(t, my, url));
  } else if (st) ent.p.catch(() => resumeAfterBreak(t, my, null));
  if (my !== req) return; // уже переключили дальше — остальное сделает новая песня
  playStartedAt = Date.now();
  quietUntil = Date.now() + QUIET_MS;
  doChores();
  watchStart();
  prefetch();
  emit();
  persist();
}

// из чего сложилось ожидание: пост найден → первый кусок → начало файла (2 МБ) → звук
function steps(c, t0) {
  const f = (x) => (x && x >= t0 ? ((x - t0) / 1000).toFixed(1) : null);
  const a = [['пост', f(c.tMsg)], ['1-й кусок', f(c.tFirst)], ['2 МБ', f(c.tHead)]].filter((x) => x[1] != null);
  const pic = c.audioAt > 1048576 ? ', звук в файле с ' + (c.audioAt / 1048576).toFixed(1) + ' МБ — обложку отложил' : '';
  return a.length ? ': ' + a.map((x) => x[0] + ' ' + x[1]).join(', ') + pic : '';
}

// Диагностика запинок: первые 15 с песни следим, не замирает ли интерфейс (тогда это видно в логе с позицией)
let watchT = null;
function watchStart() {
  clearInterval(watchT);
  let last = performance.now();
  const end = last + 15000;
  watchT = setInterval(() => {
    const now = performance.now(), gap = now - last - 100;
    last = now;
    if (gap > 300 && !document.hidden && !audio.paused) log('интерфейс замер на ' + Math.round(gap) + ' мс (позиция ' + audio.currentTime.toFixed(1) + ' с)');
    if (now > end) clearInterval(watchT);
  }, 100);
}

// Диагностика «звук есть, а полоска стоит» (ПК, «Атлантида»): позиция не двигается ≥5 с, хотя плеер играет и
// данные есть. Раз на трек — в лог: готовность, длительность, файл/поток, сколько пришло timeupdate, и для
// файла — номера первых кадров FLAC (по ним браузер считает время)
let tuN = 0, stuckPos = -1, stuckAt = 0, stuckTu = 0, stuckSaid = null;
audio.addEventListener('timeupdate', () => { tuN++; });
setInterval(() => {
  const t = current();
  if (!t || audio.paused || audio.ended || audio.readyState < 3 || silent || P.loading) { stuckPos = -1; return; }
  const pos = audio.currentTime, now = Date.now();
  if (Math.abs(pos - stuckPos) > 0.05) { stuckPos = pos; stuckAt = now; stuckTu = tuN; return; }
  if (now - stuckAt < 5000 || stuckSaid === t) return;
  stuckSaid = t;
  const isFile = !curStream, src = audio.src || '';
  log('позиция стоит на ' + pos.toFixed(1) + ' с уже ' + Math.round((now - stuckAt) / 1000) + ' с, а плеер играет: «' + t.t + '», готовность ' + audio.readyState +
    ', длительность ' + audio.duration + ', ' + (isFile ? 'файл' : 'поток') + ', timeupdate за это время: ' + (tuN - stuckTu) + (document.hidden ? ', экран скрыт' : ''));
  if (!isFile || !src.startsWith('blob:')) return;
  fetch(src).then((r) => r.blob()).then((bl) => bl.slice(0, 1 << 20).arrayBuffer()).then((ab) => {
    const b = new Uint8Array(ab), p = probeFrames(b, b.length);
    if (!p) { log('кадры «' + t.t + '»: заголовок не прочитан'); return; }
    log('кадры «' + t.t + '»: ' + p.rate + ' Гц, всего сэмплов ' + p.total + ', ' + (p.varBlock ? 'переменный размер (номер = сэмпл)' : 'постоянный размер (номер = кадр)') +
      ', первые: ' + p.frames.map((f) => f[0] + '/' + f[1]).join(' '));
  }).catch((e) => log('кадры «' + t.t + '»: не прочитать — ' + (e && e.message)));
}, 1000);

// Песня уже играет (поток или начало файла), а докачка оборвалась — пропала связь (тоннель, трасса).
// Раньше песня так и висела. Теперь качаем заново, сколько-то подождав, и продолжаем с того же места;
// за ~5 минут не вышло — следующий трек.
async function resumeAfterBreak(t, my, preUrl) {
  if (my !== req || current() !== t || pend) return;
  const wasPlaying = !audio.paused;
  const pos = starve && starve.t === t ? starve.pos : audio.currentTime;
  log('докачка «' + t.t + '» оборвалась на ' + pos.toFixed(1) + ' с — повторяю');
  // в фоне звук вот-вот встанет и iPhone усыпит Telegram — сразу на тишину, место в песне помним
  if (document.hidden && wasPlaying) { closeStream(curStream); keepAlive(); }
  for (const d of [2, 3, 5, 8, 12, 15, 20, 30, 30, 30, 45, 45, 60]) {
    await sleep(d * 1000);
    if (my !== req || current() !== t) return;
    try {
      const full = await entry(t, true).p;
      if (my !== req || current() !== t) return;
      closeStream(curStream);
      audio.disableRemotePlayback = false;
      if (holdPlay) { holdPlay = false; waitingFull = false; } else waitingFull = wasPlaying || waitingFull; // пока ждали, нажали паузу
      swapToFull(full, preUrl, pos);
      return;
    } catch (e) { log('докачка снова не вышла: ' + (e.errorMessage || e.message || e)); }
  }
  log('«' + t.t + '» так и не докачался — следующий');
  if (!silent) { pausedAt = Date.now(); audio.pause(); }
  next(true);
}

// Экран заблокирован, песня играет потоком (или началом файла), а докачка не успевает — звук встал.
// Тогда iPhone через несколько секунд считает, что музыка кончилась, и усыпляет Telegram: кнопки на экране
// блокировки перестают работать, а потом iOS закрывает плеер. Поэтому сразу — тишина, место в песне помним,
// когда файл докачается — продолжаем с того же места (не докачается — resumeAfterBreak).
let starve = null;
function onStarve() {
  if (canSeam()) return; // свёрнутое окно компьютера не усыпляют: поток дождётся данных сам
  const t = current();
  if (!t || pend || silent || starve || audio.paused || P.loading || audio.seeking || (!curStream && !P.partial)) return;
  const ent = cache.get(t.key);
  if (!ent) return;
  if (ent.done) { streamToFull(t, ent); return; }
  const my = req, wasStream = !!curStream;
  starve = { t, pos: audio.currentTime };
  log('экран заблокирован, а «' + t.t + '» ещё качается — звук встал на ' + starve.pos.toFixed(1) + ' с; играю тишину, место помню');
  closeStream(curStream);
  keepAlive();
  // начало файла и так ждёт полный файл (swapToFull в playAt); поток — ждём здесь, ошибки ловит resumeAfterBreak
  if (wasStream) ent.p.then((full) => { if (my !== req || current() !== t || !starve) return; waitingFull = !holdPlay; holdPlay = false; swapToFull(full, null); }, () => {});
}

// Экран заблокирован, звук потока встал, а файл уже скачан целиком. Буфер потока iPhone держит недолго
// (30–60 с вперёд), а дописывать его в фоне телефон может не дать — раньше тут ждали 15 с сторожа,
// и за это время iOS успевала усыпить Telegram. Теперь сразу — на полный файл с того же места
function streamToFull(t, ent) {
  const st = curStream;
  if (!st || st.toFull) return;
  st.toFull = true;
  log('экран заблокирован: поток «' + t.t + '» встал на ' + audio.currentTime.toFixed(1) + ' с, файл уже скачан — играю его');
  ent.p.then((full) => { if (current() !== t || curStream !== st) return; closeStream(st); audio.disableRemotePlayback = false; waitingFull = true; swapToFull(full, null); }).catch(() => {});
}

// Сторож: звук стоит дольше 15 с, хотя файл уже скачан целиком (поток или начало файла не подхватили остаток) —
// переключаемся на полный файл с того же места
let stallAt = 0, stallPos = -1;
setInterval(() => {
  const t = current();
  if (!t || audio.paused || P.loading || (!curStream && !P.partial)) { stallAt = 0; return; }
  if (!stallAt || audio.currentTime !== stallPos) { stallPos = audio.currentTime; stallAt = Date.now(); return; }
  const ent = cache.get(t.key);
  if (document.hidden && !canSeam() && Date.now() - stallAt > (ent && ent.done ? 1500 : 4000) && ent) { stallAt = 0; onStarve(); return; }
  // файл уже весь скачан — ждать нечего: на полный через 3–6 с (раньше 15 с тишины и на виду)
  if (stallAt && Date.now() - stallAt > 3000 && ent && ent.done) {
    log('звук стоит ' + Math.round((Date.now() - stallAt) / 1000) + ' с, а файл уже скачан — переключаюсь на полный');
    stallAt = 0;
    ent.p.then((full) => { if (current() !== t) return; closeStream(curStream); audio.disableRemotePlayback = false; waitingFull = true; swapToFull(full, null); }).catch(() => {});
  }
}, 1000); // раз в секунду: при проверке раз в 3 с остановку ловили только через 6 с

// Сторож файла: трек играет целиком из памяти, плеер думает «играет», а время стоит (iPhone молча
// остановил звук — событий нет, в логе тишина). Через 6 с ставим место заново, ещё через 6 — открываем
// файл с диска заново, и пишем в лог, что было
let fsAt = 0, fsPos = -1, fsFix = 0;
setInterval(() => {
  const t = current();
  // первые 6 с после смены файла за звуком следит swapCheck (проверяет на 5-й). Раньше здесь было 12 с, и
  // остановка сразу после «звук идёт» (так было 10.12 в 1922: стоп через ~4 с после проверки) ~13 с никем не ловилась
  if (!t || audio.paused || audio.ended || audio.seeking || P.loading || curStream || P.partial || silent || pend || (Date.now() - srcAt < 6000 && fsFix === 0)) { fsAt = 0; fsFix = 0; fsPos = -1; return; }
  // пошло — если время ушло дальше, чем наш собственный толчок на 0,05 с
  if (Math.abs(audio.currentTime - fsPos) > 0.3) { fsPos = audio.currentTime; fsAt = Date.now(); fsFix = 0; return; }
  // на заблокированном экране ждём 4 с, а не 6: в машине каждая секунда тишины слышна
  if (Date.now() - fsAt < (document.hidden ? 4000 : 6000) || fsFix > 2) return;
  fsAt = Date.now();
  const pos = audio.currentTime;
  const st = '«' + t.t + '» на ' + pos.toFixed(1) + ' с, готовность ' + audio.readyState + ', сеть ' + audio.networkState + (audio.error ? ', ошибка ' + audio.error.code : '') + (document.hidden ? ', экран заблокирован' : '');
  if (fsFix === 0) {
    fsFix = 1;
    log('звук стоит ' + (document.hidden ? 4 : 6) + ' с (' + st + ') — ставлю место заново');
    try { audio.currentTime = pos + 0.05; } catch (e) {}
    audio.play().catch((e) => log('play(): ' + e.message));
  } else if (fsFix === 1) {
    fsFix = 2;
    log('звук всё ещё стоит (' + st + ') — открываю файл заново');
    off.getBlob(t.key).then((b) => {
      if (current() !== t) return;
      if (b) { if (rawUrl) URL.revokeObjectURL(rawUrl); rawFor = t; rawUrl = URL.createObjectURL(b); swapToFull(rawUrl, null, pos); }
      else { const ent = cache.get(t.key); if (ent) ent.p.then((u) => { if (current() === t) swapToFull(u, null, pos); }, () => {}); }
    }, () => {});
  } else { fsFix = 3; log('звук так и не пошёл (' + st + ') — жду нажатия'); }
}, 3000);

// Быстрый старт: играли начало файла — теперь подменяем на полный с той же позиции
let waitingFull = false;
function swapToFull(full, preUrl, at) {
  const pos = at != null ? at : starve && starve.t === current() ? starve.pos : audio.currentTime;
  const wasPlaying = !audio.paused || waitingFull;
  starve = null;
  endSilence();
  P.partial = false; waitingFull = false; P.loading = false;
  const onMeta = () => {
    audio.removeEventListener('loadedmetadata', onMeta);
    try { audio.currentTime = pos; } catch (e) {}
    if (wasPlaying) audio.play().catch((e) => log('play(): ' + e.message));
  };
  audio.addEventListener('loadedmetadata', onMeta);
  setSrc(full);
  if (preUrl) setTimeout(() => URL.revokeObjectURL(preUrl), 5000);
  log('переключился на полный файл (позиция ' + pos.toFixed(1) + ' с)');
  emit();
  if (wasPlaying) swapCheck(current(), pos, srcAt, 0);
}
// Переход посреди песни — самое хрупкое место в фоне (так зависал звук в машине). Через 5 с проверяем,
// что звук пошёл; нет — ставим то же место заново, потом — исходный файл из памяти телефона
function swapCheck(t, pos, at, n) {
  setTimeout(async () => {
    if (current() !== t || srcAt !== at || pausedAt > at || P.loading) return;
    const moved = audio.currentTime - pos;
    if (!audio.paused && moved > 1) { log('после переключения звук идёт (' + audio.currentTime.toFixed(1) + ' с)'); return; }
    log('после переключения звук не пошёл (позиция ' + audio.currentTime.toFixed(1) + ' с, ' + (audio.paused ? 'пауза' : 'стоит') + ', готовность ' + audio.readyState + ')' + (n ? ' — беру исходный файл' : ' — ставлю место заново'));
    if (!n) {
      try { audio.currentTime = pos + 0.05; } catch (e) {}
      audio.play().catch((e) => log('play(): ' + e.message));
      swapCheck(t, pos, at, 1);
      return;
    }
    if (rawFor === t) { log('и с исходным файлом звук не пошёл — жду нажатия'); return; }
    const b = await off.getBlob(t.key).catch(() => null);
    if (!b || current() !== t || srcAt !== at) { if (!b) log('исходного файла в памяти нет'); return; }
    if (rawUrl) URL.revokeObjectURL(rawUrl);
    rawFor = t; rawUrl = URL.createObjectURL(b);
    swapToFull(rawUrl, null, pos);
  }, 5000);
}
let rawFor = null, rawUrl = null;

// «Играть» и «пауза» — отдельно (кнопки CarPlay, наушников, экрана блокировки шлют именно их, а не «переключить»).
// Раньше обе шли через toggle: если песня зависла (телефон считал, что она играет), Play в CarPlay ставил паузу.
let holdPlay = false; // нажали паузу, пока трек качался, — когда докачается, не включать
export function play() {
  const t = current();
  if (!t) return;
  holdPlay = false;
  if (P.loading) { setPlaying(true); return; } // качается — заиграет сам
  if (starve && starve.t === t) { // звук встал в фоне и ждём докачку — продолжим с того же места
    const ent = cache.get(t.key);
    if (ent && ent.done) { waitingFull = true; ent.p.then((full) => { if (current() === t) swapToFull(full, null); }).catch(() => {}); }
    else if (document.hidden) keepAlive();
    else { const pos = starve.pos; starve = null; endSilence(); playAt(P.qi, { seek: pos }); }
    setPlaying(true);
    return;
  }
  const pos = audio.currentTime || pendingSeek;
  // файла нет или он сломан — загрузить заново с того же места
  if (!audio.src || audio.error) { log('play: перезапускаю «' + t.t + '» с ' + pos.toFixed(1) + ' с'); playAt(P.qi, { seek: pos }); pendingSeek = 0; return; }
  // играет, но звук стоит (ждёт данных) — полный файл уже есть: на него; нет — заново с того же места
  if (!audio.paused && audio.readyState < 3) {
    const ent = cache.get(t.key);
    if (ent && ent.done) { ent.p.then((full) => { if (current() !== t) return; closeStream(curStream); audio.disableRemotePlayback = false; waitingFull = true; swapToFull(full, null); }).catch(() => {}); }
    else { log('play: звук стоит — перезапускаю с ' + pos.toFixed(1) + ' с'); playAt(P.qi, { seek: pos }); }
    return;
  }
  audio.play().catch((e) => { log('play(): ' + e.name + ' ' + e.message + ' — перезапускаю'); playAt(P.qi, { seek: pos }); });
}
export function pause() {
  pausedAt = Date.now(); sysPause = null;
  if (P.loading || silent || pend) holdPlay = true;
  waitingFull = false;
  endSilence();
  audio.pause();
  setPlaying(false);
}
function setPlaying(on) { try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused'; } catch (e) {} }
export function toggle() {
  if (!current()) return;
  if (!audio.src && !P.loading) { playAt(P.qi, { seek: pendingSeek }); pendingSeek = 0; return; }
  if (P.loading) { if (holdPlay) play(); else pause(); return; }
  if (audio.paused) play(); else pause();
}
export function next(auto = false) {
  // трек кончился, пока ждали скачивания выбранного с экрана блокировки, — сразу к нему
  if (pend && auto) { const x = pend.x; dropPend(); const k = P.queue.indexOf(x); if (k >= 0) return playAt(k); }
  if (P.repeat === 'one' && auto) { audio.currentTime = 0; audio.play(); return; }
  const base = pendIdx();
  // «Не нравится» в альбоме или плейлисте по порядку — перешагиваем (поставленное вручную играет)
  let j = base + 1;
  while (j < P.queue.length - 1 && !P.queue[j].manual && isBanned(P.queue[j].t)) j++;
  if (j < P.queue.length) return go(isOffline() && anyReady() ? offPick(j) : auto && document.hidden ? bgPick(j) : j);
  if (P.repeat === 'all' && P.queue.length && !stopHere()) return go(isOffline() && anyReady() ? offPick(0) : 0);
  autoContinue();
  if (base + 1 >= P.queue.length && isOffline() && (!auto || autoplayOn()) && anyReady()) return go(offPick(base + 1));
  if (base + 1 < P.queue.length) return go(base + 1);
  if (auto) { log('очередь закончилась'); emit(); }
}
// предыдущий; без сети — ближайший скачанный (-1 — такого нет)
function backIdx(i) { let b = i - 1; if (noNet()) while (b >= 0 && !readyNow(P.queue[b].t)) b--; return b; }
export function prev() {
  if (pend) { const b = pendIdx(); return go(Math.max(0, b - 1)); }
  const b = backIdx(P.qi);
  if (audio.currentTime > 4 || b < 0) { audio.currentTime = 0; return; }
  go(b);
}
// свайп обложки вправо — именно предыдущий трек (без «сначала в начало этого»); false — предыдущего нет
export function prevTrack() {
  const b = backIdx(pend ? pendIdx() : P.qi);
  if (b < 0) return false;
  go(b);
  return true;
}

// ---------- песня кончилась на заблокированном экране ----------
// В фоне iPhone держит плеер живым, только пока звучит музыка: включить можно лишь то, что уже есть целиком.
// Качать следующий при выключенном звуке — iOS усыпляет плеер, и музыка стоит до разблокировки (у папы в машине).
// Поэтому, если следующий не готов: другой уже скачанный из очереди (неготовый сыграет после него),
// а в миксе («Моя волна», радио) — трек этого микса из памяти телефона
const readyNow = (t) => { const e = cache.get(t.key); return !!(e && (e.done || e.got)) || off.isCached(t.key); };
function bgPick(j) {
  const want = P.queue[j];
  if (!want || readyNow(want.t)) return j;
  for (let k = j + 1; k < Math.min(P.queue.length, j + 8); k++) {
    if (!readyNow(P.queue[k].t) || (!P.queue[k].manual && isBanned(P.queue[k].t))) continue;
    const [x] = P.queue.splice(k, 1);
    P.queue.splice(j, 0, x);
    log('экран заблокирован: «' + want.t.t + '» ещё не скачан — сначала «' + x.t.t + '» (уже скачан)');
    return j;
  }
  if (P.ctx && P.ctx.list && MIX_TYPES.includes(P.ctx.type)) {
    // не то, что уже впереди в очереди; недавно игравшее — только если другого нет
    const ahead = new Set(P.queue.slice(P.qi).map((x) => x.t.key)), recent = new Set(P.queue.slice(Math.max(0, P.qi - 15), P.qi).map((x) => x.t.key));
    const all = P.ctx.list.filter((t) => off.isCached(t.key) && !ahead.has(t.key) && !isBanned(t));
    const fresh = all.filter((t) => !recent.has(t.key)), c = fresh.length ? fresh : all;
    if (c.length) {
      const t = c[Math.floor(Math.random() * c.length)];
      P.queue.splice(j, 0, { t, manual: false });
      log('экран заблокирован: «' + want.t.t + '» ещё не скачан — играю «' + t.t + '» из памяти телефона');
      return j;
    }
  }
  log('экран заблокирован: «' + want.t.t + '» ещё не скачан, а запасного в памяти телефона нет — качаю (iPhone может усыпить плеер)');
  return j;
}

// ---------- «вперёд» / «назад» на заблокированном экране ----------
// В фоне iPhone держит Telegram живым, только пока звучит музыка. Раньше «вперёд» сразу глушил песню и, пока
// следующий трек качается, ставил тишину-заглушку. На iPhone в фоне она не запускается ни разу (во всех логах),
// звук пропадает — и iOS тут же усыпляет плеер: докачка встаёт до разблокировки (лог: нажатие дошло в 46 с,
// следующая строка — только в 64 с, когда открыли телефон). Работает в фоне только одно: смена песни на уже
// скачанный файл (так идут все переходы «трек закончился → следующий»). Поэтому: выбранный трек уже скачан —
// переключаем сразу; ещё нет — текущая песня продолжает звучать (на экране блокировки уже новое название),
// её докачка ставится на паузу (весь канал — новому), и как только новый скачан — переключаемся.
function pendIdx() { if (!pend) return P.qi; const k = P.queue.indexOf(pend.x); return k >= 0 ? k : P.qi; }
function dropPend() { if (!pend) return; for (const e of pend.held) e.ctl.paused = false; pend = null; }
function go(j) {
  const x = P.queue[j];
  if (!x) return;
  const had = !!pend, oldT = pend && cache.get(pend.t.key);
  dropPend();
  if (j === P.qi && had) { setMeta(current()); log('вернулся к «' + current().t + '» — играет дальше'); return; }
  const e = cache.get(x.t.key);
  if (!document.hidden || audio.paused || silent || P.loading || j === P.qi || (e && e.done)) return playAt(j);
  pend = { x, t: x.t, held: [] };
  // весь канал — выбранному: докачка текущего и ранее выбранного (нажали «вперёд» несколько раз) — на паузу
  const hold = (e2) => { if (e2 && !e2.done && !e2.ctl.paused) { e2.ctl.paused = true; pend.held.push(e2); } };
  hold(cache.get(current().key));
  log('экран заблокирован: «' + x.t.t + '» ещё не готов (качается или подстраивается громкость) — пока звучит текущая, доделываю и сразу переключу');
  setMeta(x.t, 'загружается…');
  const ent = entry(x.t, true);
  ent.ctl.paused = false;
  if (oldT !== ent) hold(oldT);
  const t0 = performance.now();
  const fire = () => {
    if (!pend || pend.x !== x) return;
    dropPend();
    const k = P.queue.indexOf(x);
    if (k < 0) return;
    log('«' + x.t.t + '» готов через ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с — переключаю');
    playAt(k);
  };
  ent.p.then(fire, fire);
}
// ---------- таймер сна ----------
// Через N минут — пауза (или в конце текущего трека). Проверяется и по таймеру, и по ходу песни: в фоне
// таймеры iPhone редки, а timeupdate идёт, пока играет звук. Только в памяти: после перезапуска плеера выключен.
let sleepAt = 0, sleepTrack = false;
const sleepL = new Set();
export function onSleep(f) { sleepL.add(f); return () => sleepL.delete(f); }
const sleepEmit = () => sleepL.forEach((f) => f());
export function setSleep(min) { // 0 — выключить, -1 — в конце трека
  sleepTrack = min === -1;
  sleepAt = min > 0 ? Date.now() + min * 60000 : 0;
  log(min > 0 ? 'таймер сна: пауза через ' + min + ' мин' : min === -1 ? 'таймер сна: пауза в конце трека' : 'таймер сна выключен');
  sleepEmit();
}
export const sleepLeft = () => (sleepTrack ? -1 : sleepAt ? Math.max(0, sleepAt - Date.now()) : 0);
function sleepCheck() {
  if (!sleepAt || Date.now() < sleepAt) return;
  sleepAt = 0;
  log('таймер сна: пауза');
  pause();
  sleepEmit();
}
setInterval(sleepCheck, 1000);

// ---------- громкость (компьютер) ----------
// iPhone не даёт странице менять громкость (только кнопками телефона) — там регулятора нет
export const canVolume = () => !/^(ios|android)$/.test((window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.platform) || '') && !/iPhone|iPad|Android/.test(navigator.userAgent);
// время внутри песни вместо времени потока — см. «без пауз между песнями»
if (canSeam()) {
  const D = (k) => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, k), ct = D('currentTime'), du = D('duration');
  Object.defineProperty(audio, 'currentTime', { configurable: true, get() { const v = ct.get.call(audio); return tBase ? Math.max(0, v - tBase) : v; }, set(v) { ct.set.call(audio, v + tBase); } });
  Object.defineProperty(audio, 'duration', { configurable: true, get() { return (curStream && audio.readyState >= 1 && curStream.partDur()) || du.get.call(audio); } });
}
export function getVolume() { const v = parseFloat(store.get('vol')); return isNaN(v) ? 1 : Math.max(0, Math.min(1, v)); }
let volT = null;
export function setVolume(v) {
  v = Math.max(0, Math.min(1, v));
  if (v > 0) store.set('vol_last', String(v));
  audio.volume = v * v; // на слух ровнее, чем прямая шкала
  clearTimeout(volT); volT = setTimeout(() => store.set('vol', String(v)), 300);
  emitVol();
}
export function toggleMute() { const v = getVolumeNow(); setVolume(v > 0 ? 0 : parseFloat(store.get('vol_last')) || 1); }
let volNow = null;
export const getVolumeNow = () => (volNow == null ? getVolume() : volNow);
const volL = new Set();
export function onVolume(f) { volL.add(f); return () => volL.delete(f); }
function emitVol() { volNow = Math.sqrt(audio.volume); volL.forEach((f) => f(volNow)); }
if (canVolume()) { audio.volume = getVolume() ** 2; volNow = getVolume(); }
// iOS не грузит файл до первого ▶: длительности ещё нет, и перемотка (по тексту, полосой) раньше молча
// ничего не делала. Теперь позиция запоминается и ставится, как только файл откроется (или при запуске)
export function seek(sec) {
  const t = current(), d = audio.duration || (t && t.d) || 0;
  sec = Math.max(0, d ? Math.min(d - 0.5, sec) : sec);
  if (audio.duration && audio.readyState >= 1) { audio.currentTime = sec; return; }
  pendingSeek = sec;
  if (audio.src) audio.addEventListener('loadedmetadata', () => { try { if (pendingSeek && current() === t) audio.currentTime = pendingSeek; } catch (e) {} }, { once: true });
  persist(); emitProgress();
}
// где сейчас трек: до загрузки файла — запомненная позиция
export const posNow = () => (audio.readyState >= 1 ? audio.currentTime : pendingSeek || audio.currentTime || 0);

audio.addEventListener('ended', () => {
  if (P.partial) { waitingFull = true; P.loading = true; log('начало сыграно, жду докачку'); emit(); return; }
  const t = current();
  if (t) { if (!curCountedPlay) countPlay(t); markFinished(t.key); chores.push(() => nudge(t, 1)); }
  if (sleepTrack) { sleepTrack = false; log('таймер сна: трек закончился — пауза'); dropPend(); setPlaying(false); sleepEmit(); emit(); return; }
  log('трек закончился → следующий');
  next(true);
});
// трек засчитан как прослушанный (≥30 с или доиграл) — и части волны, из которой он взят
function countPlay(t) {
  curCountedPlay = true; markListened(t.key, t.ars || [t.pa]);
  const x = P.queue[P.qi];
  if (x && x.t === t) markPart(x.part, true);
}
let lastCT = 0;
audio.addEventListener('seeking', () => { lastCT = audio.currentTime; });
audio.addEventListener('loadstart', () => { lastCT = 0; });
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSec(); });
audio.addEventListener('timeupdate', () => {
  const t = current();
  if (t && !curCountedPlay && !audio.paused && audio.currentTime > 30) countPlay(t);
  // минуты для «Итогов»: только то, что реально звучало (перемотка вперёд не считается — шаг больше 5 с)
  const ct = audio.currentTime;
  if (!audio.paused && !silent && ct > lastCT) addListenSec(ct - lastCT);
  lastCT = ct;
  if (sleepAt) sleepCheck();
  posState();
  carLyrTick();
  // раз в 20 с: следующие треки скачаны или качаются (сорвавшиеся — заново)
  if (!audio.paused && !silent && Date.now() - pfCheckAt > 20000) { pfCheckAt = Date.now(); prefetch(); }
});
for (const ev of ['play', 'pause', 'playing', 'waiting']) audio.addEventListener(ev, () => {
  // звук остановился посреди трека в ожидании данных — это и есть запинка
  if (ev === 'waiting' && !P.loading && !audio.seeking && audio.currentTime > 0.2) log('звук запнулся: ждёт данных (позиция ' + audio.currentTime.toFixed(1) + ' с' + (P.partial ? ', играет начало файла' : curStream ? ', поток' : '') + ')');
  emit();
  if (ev === 'pause') persist();
  if (ev === 'playing') pendingSeek = 0; // позиция из прошлого запуска больше не нужна
  if (ev === 'play' || ev === 'pause') aliveMark(!audio.paused);
  if (ev === 'waiting' && document.hidden) onStarve();
  // пока следующий трек качается, для CarPlay мы «играем» (иначе он покажет паузу посреди очереди)
  setPlaying(!audio.paused || (P.loading && !holdPlay));
});
audio.addEventListener('error', () => {
  if (silent) { silent = false; audio.loop = false; log('тишина: ошибка аудио'); return; }
  if (curStream && curStream.alive()) { curStream.fail('ошибка аудио: код ' + (audio.error && audio.error.code)); return; }
  if (P.partial) { waitingFull = true; P.loading = true; log('начало файла не играется, жду докачку'); emit(); return; }
  log('ошибка аудио: код ' + (audio.error && audio.error.code));
});

// ---------- звук остановила система ----------
// В машине звук перебивают подсказки навигатора, звонки, Siri: iOS ставит плеер на паузу, а веб-плеер сам
// не продолжает — со стороны «зависло посреди песни». Прерывание видно по navigator.audioSession.state
// ('interrupted'); когда оно кончилось — продолжаем. Если пауза не наша и не прерывание (отключили наушники
// или CarPlay) — не продолжаем: иначе музыка заиграет из динамика в кармане.
let srcAt = 0, pausedAt = 0, sysPause = null, sysT = null;
const AS = navigator.audioSession || null;
function sysResume(why) {
  clearTimeout(sysT);
  const sp = sysPause;
  if (!sp) return;
  if (current() !== sp.t || pausedAt > sp.at || !audio.paused) { sysPause = null; return; }
  if (Date.now() - sp.at > 15 * 60000) { log('звук не вернулся за 15 мин после прерывания — жду нажатия'); sysPause = null; return; }
  if (AS && AS.state === 'interrupted') { sysT = setTimeout(() => sysResume('проверка'), 3000); return; }
  audio.play().then(() => { log('продолжаю после прерывания (' + why + ', через ' + Math.round((Date.now() - sp.at) / 1000) + ' с)'); sysPause = null; setPlaying(true); },
    (e) => { if (++sp.tries <= 200) sysT = setTimeout(() => sysResume('повтор'), 3000); else { log('после прерывания звук не включается: ' + e.message); sysPause = null; } });
}
if (AS) {
  try { AS.addEventListener('statechange', () => { log('аудиосессия: ' + AS.state + (document.hidden ? ' (экран заблокирован)' : '')); if (AS.state !== 'interrupted' && sysPause) sysResume('прерывание кончилось'); }); } catch (e) {}
}
audio.addEventListener('pause', () => {
  const now = Date.now();
  if (audio.ended || silent || P.loading || pend || !current() || now - pausedAt < 1500 || now - srcAt < 1500) return;
  const where = ' на ' + audio.currentTime.toFixed(1) + ' с' + (document.hidden ? ', экран заблокирован' : '');
  if (AS && AS.state === 'interrupted') {
    log('звук прервала система (навигатор, звонок, Siri?)' + where + ' — продолжу, когда отпустит');
    sysPause = { at: now, t: current(), tries: 0 };
    sysT = setTimeout(() => sysResume('проверка'), 3000);
  } else log('звук остановлен не кнопкой плеера' + where + (AS ? ' (аудиосессия: ' + AS.state + ' — похоже, отключили наушники или CarPlay)' : ' (iPhone не говорит почему)'));
});

// ---------- экран блокировки ----------
let posT = 0;
function posState() {
  const n = Date.now();
  if (n - posT < 2000 || !('mediaSession' in navigator) || !audio.duration || silent || pend) return;
  posT = n;
  try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 }); } catch (e) {}
}
// Строчка песни во второй строке экрана блокировки / CarPlay (вместо исполнителя, пока звучат слова)
// По умолчанию выключено: каждая строчка — новые данные экрана блокировки с обложкой целиком, телефон
// перерисовывает их всю песню, пока экран заблокирован (подозрение в зависаниях в машине, 10.12)
export const carLyrOn = () => store.get('carLyr2') === '1';
let meta = null; // { t, md, art, line } — что сейчас отдано системе
function pushMeta() {
  if (!meta) return;
  const md = meta.line ? { ...meta.md, artist: meta.line } : meta.md;
  try { navigator.mediaSession.metadata = new MediaMetadata(meta.art ? { ...md, artwork: meta.art } : md); } catch (e) {}
  posT = 0; posState(); // iPhone после смены данных иногда сбрасывает полосу времени
}
function setMeta(t, note) {
  if (!('mediaSession' in navigator) || !t) return;
  const md = { title: t.t, artist: note ? note + ' ' + (artName(t) || '') : artName(t), album: t.al ? t.al.title : '' };
  const keep = meta && meta.t === t && meta.art;
  meta = { t, md, art: keep ? meta.art : null, line: '', lines: meta && meta.t === t ? meta.lines : null };
  pushMeta();
  if (!note) carLyrLoad(t);
  if (keep) return;
  coverUrl(t).then(async (u) => {
    if (!u || current() !== t) return;
    let src = u;
    try {
      // data:URL надёжнее blob: для экрана блокировки и CarPlay
      const b = await (await fetch(u)).blob();
      src = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(u); r.readAsDataURL(b); });
    } catch (e) {}
    if (current() === t && meta && meta.t === t) { meta.art = [{ src, sizes: '320x320', type: 'image/jpeg' }]; pushMeta(); }
  });
}
let carN = 0, carLast = -2;
function carLyrLoad(t) {
  if (!carLyrOn() || !meta || meta.lines) return;
  const ar = artistByKey(t.pa || t.an);
  getLyrics(t, [...new Set([t.a, ar && ar.name].filter(Boolean))]).then((v) => {
    if (!meta || meta.t !== t || !v.s || !v.s.length) return;
    meta.lines = v.s; carLast = -2;
    if (!carN++) log('текст на экране блокировки: строчки идут (' + v.s.length + ')');
    carLyrTick();
  }, () => {});
}
onLyrics((k) => { if (meta && !meta.lines && meta.t && meta.t.key === k) carLyrLoad(meta.t); });
function carLyrTick() {
  if (!meta || !meta.lines || meta.t !== current() || !carLyrOn()) return;
  const i = lineAt(meta.lines, audio.currentTime + 0.25);
  if (i === carLast) return;
  carLast = i;
  // до первой строки — исполнитель; паузы без слов — «♪»
  const line = i < 0 ? '' : (meta.lines[i][1] || '♪');
  if (line === meta.line) return;
  meta.line = line;
  pushMeta();
}
export function carLyrSet(on) {
  store.set('carLyr2', on ? '1' : '0');
  if (!meta) return;
  if (on) { carLast = -2; meta.lines ? carLyrTick() : carLyrLoad(meta.t); } else if (meta.line) { meta.line = ''; pushMeta(); }
}
// Кнопки экрана блокировки / CarPlay / наушников. Каждое нажатие — в лог (в фоне иначе не понять,
// дошло ли оно до плеера). iPhone может «забыть» кнопки при смене источника звука (поток ↔ файл ↔ тишина) —
// поэтому они ставятся заново при каждом запуске трека и при блокировке экрана
const BTN = { play: 'играть', pause: 'пауза', stop: 'стоп', nexttrack: 'вперёд', previoustrack: 'назад', seekto: 'перемотка' };
function btn(a, f) { return (d) => { if (document.hidden || a !== 'seekto') log('кнопка «' + BTN[a] + '» (экран блокировки / наушники)'); f(d); }; }
function mediaButtons() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const set = (a, f) => { try { ms.setActionHandler(a, btn(a, f)); } catch (e) {} };
  set('play', () => play());
  set('pause', () => pause());
  set('stop', () => pause());
  set('nexttrack', () => next());
  set('previoustrack', () => prev());
  set('seekto', (d) => seek(d.seekTime));
}
mediaButtons();

// ---------- сохранение и восстановление ----------
let pendingSeek = 0;
function persist() {
  const from = Math.max(0, P.qi - 20);
  store.setJson(ukey('pstate'), {
    q: P.queue.slice(from, P.qi + 40).map((x) => x.t.key), qi: P.qi - from,
    pos: starve && starve.t === current() ? starve.pos : silent ? 0 : (audio.currentTime || pendingSeek || 0),
    ctx: P.ctx ? { type: P.ctx.type, id: P.ctx.id, title: P.ctx.title } : null,
  });
}
// ---------- «Продолжить с другого устройства» (облако: cloud.js, saveNow/loadNows) ----------
const onPhone = !!(window.Telegram && window.Telegram.WebApp && /^(ios|android)$/.test(window.Telegram.WebApp.platform || '')) || /iPhone|iPad|Android/.test(navigator.userAgent);
let nowAt = 0, nowSig = '';
function pushNow(force) {
  const t = current();
  if (!t || silent) return;
  const now = Date.now(), pl = audio.paused ? 0 : 1, sig = t.key + ':' + pl;
  if (sig === nowSig ? now - nowAt < (force ? 15000 : 60000) : !force && now - nowAt < 60000) return;
  nowAt = now; nowSig = sig;
  if (pl) store.set(ukey('nowAt'), String(now)); // когда это устройство последний раз само играло
  const c = P.ctx;
  saveNow({ t: now, ph: onPhone ? 1 : 0, pl, sh: P.shuffle ? 1 : 0, pos: Math.floor(posNow()),
    q: P.queue.slice(P.qi, P.qi + 40).map((x) => x.t.key),
    ctx: c ? { type: c.type, id: c.id, title: c.title } : null }, !pl || document.hidden && force).catch(() => {});
}
audio.addEventListener('playing', () => { if (!silent) { if (handoff) { handoff = null; hoffEmit(); } pushNow(true); } });
audio.addEventListener('pause', () => { if (!silent && current()) setTimeout(() => { if (audio.paused) pushNow(true); }, 1500); });
let handoff = null; // { o: запись другого устройства, q: её треки в нашем каталоге, from: 'с компьютера' | 'из Telegram' | … }
// приложение и Telegram обычно на одном и том же телефоне — называем не телефон, а откуда продолжаем
const fromName = (o) => (!!o.ph !== onPhone ? (o.ph ? 'с телефона' : 'с компьютера') : !!o.ap !== APP ? (o.ap ? 'из приложения' : 'из Telegram') : onPhone ? 'с другого телефона' : 'с другого компьютера');
const hoffL = new Set();
export function onHandoff(f) { hoffL.add(f); }
export const getHandoff = () => handoff;
function hoffEmit() { hoffL.forEach((f) => { try { f(); } catch (e) {} }); }
let hoffAt = 0;
export async function checkHandoff(now) {
  if (!C.full) { setTimeout(() => checkHandoff(now), 5000); return; }
  if (now !== true && Date.now() - hoffAt < 20000) return;
  hoffAt = Date.now();
  let list;
  try { list = await loadNows(); } catch (e) { return; }
  const mine = +store.get(ukey('nowAt')) || 0, seen = +store.get(ukey('hoffX')) || 0;
  let o = null;
  for (const x of list) if (x.t > mine + 5000 && x.t > seen && (!o || x.t > o.t)) o = x;
  const q = o ? o.q.map((k) => trackByKey(k)).filter(Boolean) : [];
  const was = handoff;
  handoff = q.length && audio.paused ? { o, q, from: fromName(o) } : null;
  if (handoff && (!was || was.o.t !== o.t)) log('можно продолжить ' + handoff.from + ' (' + (o.pl ? 'играло' : 'пауза') + ', ' + Math.round((Date.now() - o.t) / 60000) + ' мин назад): «' + q[0].t + '» ' + mmss(o.pos) + ', в очереди ' + q.length);
  if (handoff || was) hoffEmit();
}
export function dropHandoff() {
  if (!handoff) return;
  store.set(ukey('hoffX'), String(handoff.o.t));
  handoff = null; hoffEmit();
}
export function resumeHandoff() {
  const hf = handoff;
  if (!hf) return;
  dropHandoff();
  const { o, q } = hf;
  P.shuffle = !!o.sh; store.set(ukey('shuffle'), P.shuffle ? '1' : '0');
  const c = o.ctx;
  const r = c && c.type !== 'search' && c.type !== 'list' ? resolveCtx(c) : null;
  P.ctx = { ...(c || { type: 'list', title: 'С другого устройства' }), list: r && r.list.length ? r.list : q, parts: r && r.parts, hits: r && r.hits };
  P.queue = q.map((t) => ({ t, manual: false }));
  // альбом или плейлист по порядку: после 40 треков очереди — остаток списка
  if (!P.shuffle && r && r.list.length) { const j = r.list.indexOf(q[q.length - 1]); if (j >= 0) P.queue = P.queue.concat(r.list.slice(j + 1).map((t) => ({ t, manual: false }))); }
  P.qi = 0;
  if (P.shuffle && MIX_TYPES.includes(P.ctx.type)) ensureAhead();
  const first = trackByKey(o.q[0]) === q[0];
  log('продолжаю ' + hf.from + ': «' + q[0].t + '»' + (first && o.pos ? ' с ' + mmss(o.pos) : ''));
  playAt(0, { seek: first ? o.pos || 0 : 0 });
}
const mmss = (x) => (isFinite(x) ? Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0') : '?');
setInterval(() => { const t = current(); aliveMark(!audio.paused, t ? '«' + t.t + '» ' + mmss(audio.currentTime) + ' из ' + mmss(audio.duration) : ''); if (!audio.paused) { persist(); pushNow(false); } }, 5000);
// Когда время трека последний раз двигалось — чтобы по логу было видно, в какой момент встал звук
let moveAt = 0, movePos = -1, hidAt = 0;
audio.addEventListener('timeupdate', () => { if (Math.abs(audio.currentTime - movePos) > 0.2) { movePos = audio.currentTime; moveAt = Date.now(); } });
// в фоне — что сообщает сам звук (раньше при остановке в логе была тишина)
const bgEv = new Set();
audio.addEventListener('loadstart', () => bgEv.clear());
for (const ev of ['waiting', 'stalled', 'emptied', 'abort']) audio.addEventListener(ev, () => {
  if (!document.hidden || bgEv.has(ev) || !current()) return;
  bgEv.add(ev);
  log('звук: ' + ev + ' («' + current().t + '» на ' + audio.currentTime.toFixed(1) + ' с, готовность ' + audio.readyState + (curStream ? ', поток' : '') + ')');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hidAt = Date.now(); return; }
  const t = current();
  if (!t || !hidAt) return;
  const ago = moveAt ? (Date.now() - moveAt) / 1000 : -1;
  log('развернули через ' + ((Date.now() - hidAt) / 1000).toFixed(0) + ' с: «' + t.t + '» ' + mmss(audio.currentTime) + ', ' + (audio.paused ? 'пауза' : 'играет') +
    ', готовность ' + audio.readyState + (ago >= 0 ? ', время шло ' + (ago < 2 ? 'только что' : ago.toFixed(0) + ' с назад') : ''));
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && pend) { const x = pend.x; dropPend(); const k = P.queue.indexOf(x); if (k >= 0) playAt(k); return; }
  if (!document.hidden) { if (hidAt && Date.now() - hidAt > 30000) checkHandoff(); return; }
  persist(); pushNow(true); prefetch(); mediaButtons();
  // что было в момент блокировки — чтобы по логу понять паузы в фоне
  const t = current();
  if (!t || audio.paused) return;
  const ce = cache.get(t.key), nx = P.queue[P.qi + 1], ne = nx && cache.get(nx.t.key);
  log('свернули: «' + t.t + '» ' + (curStream ? 'потоком' : P.partial ? 'началом файла' : 'файлом') + (ce && !ce.done ? ', ещё качается' : '') +
    '; следующий ' + (!nx ? '— нет' : ne && ne.done ? 'готов' : ne ? 'качается' : 'ещё не начат'));
});
// Раньше (9–10 дек.) при блокировке поток сам переходил на скачанный файл «на всякий случай». Логи показали:
// сам переход и был заиканием — abort → emptied → waiting, 2–3 с тишины посреди песни (10.12, «Меригуан» на 18,6 с),
// а поток в фоне ни разу не вставал. Теперь поток играет до конца песни; на файл — только если поток правда
// встал (сторож выше: в фоне 1,5 с без движения → streamToFull / onStarve)

// Восстановление очереди. Первый раз — сразу по снимку каталога (до полной сборки), второй — когда каталог
// собран целиком: тогда контекст (альбом, артист, микс) пересчитывается по-настоящему
let early = null;
export function restore() {
  if (early && C.full) {
    const s = early; early = null;
    if (P.ctx && s.ctx && P.ctx.type === s.ctx.type && P.ctx.id === s.ctx.id && s.ctx.type !== 'search' && s.ctx.type !== 'list') {
      const r = resolveCtx(s.ctx);
      if (r.list.length) { P.ctx.list = r.list; P.ctx.parts = r.parts; }
    }
    return;
  }
  const s = store.json(ukey('pstate'), null);
  if (!s || !s.q || !s.q.length || P.queue.length) return;
  if (!C.full) early = s;
  const q = s.q.map((k) => trackByKey(k)).filter(Boolean);
  if (!q.length) return;
  P.queue = q.map((t) => ({ t, manual: false }));
  P.qi = Math.min(s.qi, q.length - 1);
  if (s.ctx) { const r = s.ctx.type === 'search' || s.ctx.type === 'list' ? { list: q } : resolveCtx(s.ctx); P.ctx = { ...s.ctx, list: r.list.length ? r.list : q, parts: r.parts }; }
  pendingSeek = s.pos || 0;
  setMeta(current());
  emit();
}
// Звук сразу: трек, который играл в прошлый раз, заранее готовим к игре — файл из памяти телефона (или
// скачиваем, если его там нет и предзагрузка не выключена) и ставим в плеер на нужную позицию, без play().
// Тогда ▶ просто продолжает, как после паузы. Раньше по ▶ файл только начинал открываться и перематываться
// (на iPhone — 1,3–1,5 с тишины даже для трека из памяти)
export async function warmRestored() {
  const t = current();
  if (!t || audio.src || P.loading || isGone(t.key)) return;
  if (!off.isCached(t.key) && store.get('prefetch') === '0') return;
  const t0 = performance.now();
  // не «текущий»: качается скромно, без быстрого старта. Громкость выравнивается заранее (раньше этот
  // трек всегда играл как есть — первый трек после запуска был громче остальных)
  const ent = entry(t, false);
  if (!ent.done) ent.patient = true;
  let url;
  try { url = await ent.p; } catch (e) { return; }
  if (current() !== t || audio.src || P.loading || !ent.done) return;
  const pos = pendingSeek;
  const st = seamOn() && canStream() ? await seamStream(ent, url, req) : null;
  if (current() !== t || P.loading) { if (st) closeStream(st); return; }
  if (st) { const my = req; st.failed.then((why) => streamFailed(st, why, t, ent, my)); }
  else { audio.disableRemotePlayback = false; setSrc(url); }
  if (pos) {
    const go = () => { try { if (audio.paused && current() === t) audio.currentTime = pos; } catch (e) {} };
    if (audio.readyState >= 1) go(); else audio.addEventListener('loadedmetadata', go, { once: true });
  }
  log('«' + t.t + '» готов к игре заранее (' + ((performance.now() - t0) / 1000).toFixed(1) + ' с' + (pos ? ', с ' + pos.toFixed(1) + ' с' : '') + ')');
  // первый ▶: то, что обычно делает playAt после старта (предзагрузка следующих), и замер в лог
  let tp = 0;
  const onPlay = () => { tp = performance.now(); };
  const onPlaying = () => {
    audio.removeEventListener('play', onPlay); audio.removeEventListener('playing', onPlaying);
    if (current() !== t) return;
    log('играет «' + t.t + '» (был готов заранее' + (tp ? ', запуск звука ' + ((performance.now() - tp) / 1000).toFixed(1) + ' с' : '') + ')');
    playStartedAt = Date.now(); quietUntil = Date.now() + QUIET_MS; prefetch(); persist();
  };
  audio.addEventListener('play', onPlay); audio.addEventListener('playing', onPlaying);
  emit();
}
// фоновые загрузки «Скачать альбом» — скромно, в 6 потоков
off.setDownloader(async (t) => {
  const r = await B.download(t.src, t.id, () => {}, { cancelled: false }, 6);
  return new Blob([r.bytes], { type: blobType(r.mime) });
});
window.__P = P;
if (location.search.includes("mock=1")) import("./catalog.js").then((m) => { window.__M = { lib, resolveMix, filterTracks, C, searchLocal: m.searchLocal, bcTest: m.bcTest, catalogDump: m.catalogDump, rawDump: m.rawDump, rebuild: m.rebuild, waveProbe, P, playContext, playAt, next, audio, artinfo: () => import("./artinfo.js"), checkHandoff, resumeHandoff, getHandoff, sampleWave: (n) => { const out = []; for (let i = 0; i < n; i++) { const t = pickParts(P.ctx.parts); if (!t) break; P.queue.push({ t, manual: false }); out.push(t.pa); } return out; }, logText: () => import("./util.js").then((u) => u.logText()) }; });
