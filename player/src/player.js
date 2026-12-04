import { log, store, sleep } from './util.js';
import { C, trackByKey, isLiked, likedTracks, coverUrl } from './catalog.js';
import { lib } from './cloud.js';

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
  shuffle: store.get('shuffle') !== '0',
  repeat: store.get('repeat') || 'off', // off | all | one
  loading: false,
  progress: 0,    // 0..1 загрузки текущего
};
const listeners = new Set();
export function onPlayer(fn) { listeners.add(fn); }
function emit() { listeners.forEach((f) => { try { f(); } catch (e) { log('ui: ' + e.message); } }); }
export const current = () => (P.qi >= 0 && P.queue[P.qi] ? P.queue[P.qi].t : null);

// ---------- статистика для умной перемешки ----------
const hist = store.json('hist', []);           // последние сыгранные ключи
const skips = store.json('skips', {});          // ключ -> сколько раз пропущен в первые 30 с
const plays = store.json('plays', {});          // ключ -> сколько раз дослушан
function saveStats() { store.setJson('hist', hist.slice(-1500)); store.setJson('skips', skips); store.setJson('plays', plays); }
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
export function ctxList(desc) {
  switch (desc.type) {
    case 'all': return C.tracks.filter((t) => t.src === 'g');
    case 'likes': return likedTracks();
    case 'topic': { const x = C.topics.find((z) => String(z.id) === String(desc.id)); return x ? x.tracks : []; }
    case 'artist': { const a = C.artists.get(desc.id); return a ? artistTracks(a) : []; }
    case 'album': { const a = C.albums.get(desc.id); return a ? a.tracks : []; }
    case 'playlist': { const p = lib.playlists.find((z) => z.id === desc.id); return p ? p.tracks.map(trackByKey).filter(Boolean) : []; }
    case 'genre': { const g = C.genres.get(desc.id); return g ? g.albums.flatMap((a) => a.tracks) : []; }
    default: return desc.list || [];
  }
}
export function artistTracks(a) {
  return a.tracks.slice().sort((x, y) => (y.src === 'g') - (x.src === 'g') || (y.al ? +y.al.year || 0 : 0) - (x.al ? +x.al.year || 0 : 0) || x.t.localeCompare(y.t));
}

// ---------- умная перемешка ----------
// Вес трека: 1/√(число треков артиста) — чтобы большой артист не забивал эфир,
// ×1.8 за лайк, ÷(1+пропуски), ×1.25 если ни разу не дослушан.
// Нельзя: треки из недавней истории, тот же артист, что в последних K треках.
function pick(list) {
  if (!list.length) return null;
  const cnt = new Map();
  for (const t of list) cnt.set(t.an, (cnt.get(t.an) || 0) + 1);
  const nArt = cnt.size;
  const K = Math.min(4, nArt - 1);
  const qKeys = P.queue.map((x) => x.t.key);
  const avoidN = Math.min(Math.floor(list.length * 0.85), 800);
  const recentKeys = new Set(qKeys.concat(hist).slice(-avoidN));
  const lastArt = P.queue.slice(-K).map((x) => x.t.an);
  const ctxFav = P.ctx && P.ctx.type === 'likes';
  const veryRecent = new Set(qKeys.slice(-Math.min(list.length - 1, 20)));
  const last = P.queue.length ? P.queue[P.queue.length - 1].t : null;
  for (const relax of [0, 1, 2]) {
    const cand = [], ws = [];
    let sum = 0;
    for (const t of list) {
      if (relax === 0 && (recentKeys.has(t.key) || (K > 0 && lastArt.includes(t.an)))) continue;
      if (relax === 1 && veryRecent.has(t.key)) continue;
      if (relax === 2 && t === last && list.length > 1) continue;
      let w = 1 / Math.sqrt(cnt.get(t.an));
      if (!ctxFav && isLiked(t)) w *= 1.8;
      w /= 1 + (skips[t.key] || 0);
      if (!plays[t.key]) w *= 1.25;
      cand.push(t); ws.push(w); sum += w;
    }
    if (!cand.length) continue;
    let r = Math.random() * sum;
    for (let i = 0; i < cand.length; i++) { r -= ws[i]; if (r <= 0) return cand[i]; }
    return cand[cand.length - 1];
  }
  return list[Math.floor(Math.random() * list.length)];
}

function ensureAhead() {
  if (!P.ctx || !P.shuffle) return;
  const list = P.ctx.list;
  while (P.queue.length - P.qi - 1 < 3 && list.length) {
    const t = pick(list);
    if (!t) break;
    P.queue.push({ t, manual: false });
  }
}

// Начать играть контекст. start — трек, с которого начать (или null)
export function playContext(desc, start, opts = {}) {
  const list = ctxList(desc);
  if (!list.length) return;
  if (opts.shuffle != null) { P.shuffle = opts.shuffle; store.set('shuffle', P.shuffle ? '1' : '0'); }
  P.ctx = { ...desc, list };
  if (P.shuffle) {
    P.queue = P.queue.slice(Math.max(0, P.qi - 30), P.qi + 1); // хвост истории для «назад»
    P.qi = P.queue.length - 1;
    const first = start || pick(list);
    P.queue.push({ t: first, manual: false });
    P.qi = P.queue.length - 1;
    ensureAhead();
  } else {
    P.queue = list.map((t) => ({ t, manual: false }));
    P.qi = Math.max(0, start ? list.indexOf(start) : 0);
  }
  playAt(P.qi);
}

export function setShuffle(on) {
  P.shuffle = on;
  store.set('shuffle', on ? '1' : '0');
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
  store.set('repeat', P.repeat);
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
export function removeFromQueue(i) {
  if (i <= P.qi || i >= P.queue.length) return;
  P.queue.splice(i, 1);
  ensureAhead(); prefetch(); emit();
}

// ---------- загрузка ----------
const cache = new Map(); // key -> {p, ctl}
function download(t) {
  if (cache.has(t.key)) return cache.get(t.key).p;
  const ctl = { cancelled: false };
  const p = (async () => {
    const t0 = performance.now();
    const threads = parseInt(store.get('threads') || '8', 10);
    const r = await B.download(t.src, t.id, (done, total) => {
      if (current() === t) { P.progress = done / total; emitProgress(); }
    }, ctl, threads);
    const sec = (performance.now() - t0) / 1000;
    log('скачан «' + t.t + '»: ' + (r.bytes.length / 1048576).toFixed(1) + ' МБ за ' + sec.toFixed(1) + ' с');
    return URL.createObjectURL(new Blob([r.bytes], { type: /flac/i.test(r.mime) ? 'audio/flac' : r.mime }));
  })();
  const ent = { p, ctl };
  cache.set(t.key, ent);
  p.catch((e) => { if (cache.get(t.key) === ent) cache.delete(t.key); if (!ctl.cancelled) log('ошибка загрузки «' + t.t + '»: ' + (e.errorMessage || e.message || e)); });
  return p;
}
let progT = 0;
function emitProgress() { const n = performance.now(); if (n - progT > 300) { progT = n; emit(); } }

function prefetch() {
  const keep = new Set();
  const cur = current();
  if (cur) keep.add(cur.key);
  const nx = P.queue[P.qi + 1];
  if (nx) keep.add(nx.t.key);
  for (const [k, v] of cache) {
    if (!keep.has(k)) {
      v.ctl.cancelled = true;
      v.p.then((u) => setTimeout(() => URL.revokeObjectURL(u), 3000)).catch(() => {});
      cache.delete(k);
    }
  }
  if (nx && store.get('prefetch') !== '0') download(nx.t).catch(() => {});
}

// ---------- воспроизведение ----------
let req = 0, playStartedAt = 0, fails = 0, curCountedPlay = false;
export async function playAt(i, { autoplay = true, seek = 0 } = {}) {
  if (i < 0 || i >= P.queue.length) return;
  const prev = current();
  if (prev && i !== P.qi && audio.currentTime < 30 && audio.currentTime > 0 && !curCountedPlay && P.qi >= 0) {
    skips[prev.key] = (skips[prev.key] || 0) + 1; saveStats();
  }
  P.qi = i;
  ensureAhead();
  const t = current();
  const my = ++req;
  P.loading = true; P.progress = 0; curCountedPlay = false;
  audio.pause();
  setMeta(t);
  emit();
  prefetch();
  const t0 = performance.now();
  let url;
  try { url = await download(t); }
  catch (e) {
    if (my !== req) return;
    P.loading = false; emit();
    if (!autoplay) return;
    if (++fails <= 3) { log('повторяю попытку ' + fails + '/3'); await sleep(1500 * fails); if (my === req) playAt(i, { seek }); }
    else { fails = 0; log('трек недоступен, пропускаю'); next(true); }
    return;
  }
  if (my !== req) return;
  fails = 0;
  audio.src = url;
  if (seek) { try { audio.currentTime = seek; } catch (e) {} }
  P.loading = false;
  if (autoplay) {
    try { await audio.play(); log('играет «' + t.t + '» (ожидание ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с)'); }
    catch (e) { log('play(): ' + e.name + ' ' + e.message); }
  }
  playStartedAt = Date.now();
  prefetch();
  emit();
  persist();
}

export function toggle() {
  if (!current()) return;
  if (!audio.src && !P.loading) { playAt(P.qi, { seek: pendingSeek }); pendingSeek = 0; return; }
  if (audio.paused) audio.play().catch((e) => log('play(): ' + e.message)); else audio.pause();
}
export function next(auto = false) {
  if (P.repeat === 'one' && auto) { audio.currentTime = 0; audio.play(); return; }
  if (P.qi + 1 < P.queue.length) return playAt(P.qi + 1);
  if (P.repeat === 'all' && P.queue.length) return playAt(0);
  if (auto) { log('очередь закончилась'); emit(); }
}
export function prev() {
  if (audio.currentTime > 4 || P.qi <= 0) { audio.currentTime = 0; return; }
  playAt(P.qi - 1);
}
export function seek(sec) { if (audio.duration) audio.currentTime = Math.max(0, Math.min(audio.duration - 0.5, sec)); }

audio.addEventListener('ended', () => {
  const t = current();
  if (t) { plays[t.key] = (plays[t.key] || 0) + 1; if (!curCountedPlay) hist.push(t.key); curCountedPlay = true; saveStats(); }
  log('трек закончился → следующий');
  next(true);
});
audio.addEventListener('timeupdate', () => {
  const t = current();
  if (t && !curCountedPlay && audio.currentTime > 30) { curCountedPlay = true; hist.push(t.key); saveStats(); }
  posState();
});
for (const ev of ['play', 'pause', 'playing', 'waiting']) audio.addEventListener(ev, () => { emit(); if (ev === 'pause') persist(); });
audio.addEventListener('error', () => log('ошибка аудио: код ' + (audio.error && audio.error.code)));

// ---------- экран блокировки ----------
let posT = 0;
function posState() {
  const n = Date.now();
  if (n - posT < 2000 || !('mediaSession' in navigator) || !audio.duration) return;
  posT = n;
  try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 }); } catch (e) {}
}
function setMeta(t) {
  if (!('mediaSession' in navigator) || !t) return;
  const md = { title: t.t, artist: t.a, album: t.al ? t.al.title : '' };
  navigator.mediaSession.metadata = new MediaMetadata(md);
  coverUrl(t).then((u) => {
    if (u && current() === t) navigator.mediaSession.metadata = new MediaMetadata({ ...md, artwork: [{ src: u, sizes: '320x320', type: 'image/jpeg' }] });
  });
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) {} };
  set('play', () => toggle());
  set('pause', () => audio.pause());
  set('nexttrack', () => next());
  set('previoustrack', () => prev());
  set('seekto', (d) => seek(d.seekTime));
}

// ---------- сохранение и восстановление ----------
let pendingSeek = 0;
function persist() {
  const from = Math.max(0, P.qi - 20);
  store.setJson('pstate', {
    q: P.queue.slice(from, P.qi + 40).map((x) => x.t.key), qi: P.qi - from,
    pos: audio.currentTime || 0,
    ctx: P.ctx ? { type: P.ctx.type, id: P.ctx.id, title: P.ctx.title } : null,
  });
}
setInterval(() => { if (!audio.paused) persist(); }, 5000);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

export function restore() {
  const s = store.json('pstate', null);
  if (!s || !s.q || !s.q.length || P.queue.length) return;
  const q = s.q.map((k) => trackByKey(k)).filter(Boolean);
  if (!q.length) return;
  P.queue = q.map((t) => ({ t, manual: false }));
  P.qi = Math.min(s.qi, q.length - 1);
  if (s.ctx) P.ctx = { ...s.ctx, list: s.ctx.type === 'search' ? q : ctxList(s.ctx) };
  pendingSeek = s.pos || 0;
  setMeta(current());
  emit();
}
window.__P = P;
