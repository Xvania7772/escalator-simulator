import { log, store, sleep, busy } from './util.js';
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
  for (const t of list) cnt.set(t.pa, (cnt.get(t.pa) || 0) + 1);
  const nArt = cnt.size;
  const K = Math.min(4, nArt - 1);
  const qKeys = P.queue.map((x) => x.t.key);
  const avoidN = Math.min(Math.floor(list.length * 0.85), 800);
  const recentKeys = new Set(qKeys.concat(hist).slice(-avoidN));
  const lastArt = P.queue.slice(-K).flatMap((x) => x.t.ars || [x.t.an]);
  const ctxFav = P.ctx && P.ctx.type === 'likes';
  const veryRecent = new Set(qKeys.slice(-Math.min(list.length - 1, 20)));
  const last = P.queue.length ? P.queue[P.queue.length - 1].t : null;
  for (const relax of [0, 1, 2]) {
    const cand = [], ws = [];
    let sum = 0;
    for (const t of list) {
      if (relax === 0 && (recentKeys.has(t.key) || (K > 0 && (t.ars || [t.an]).some((a) => lastArt.includes(a))))) continue;
      if (relax === 1 && veryRecent.has(t.key)) continue;
      if (relax === 2 && t === last && list.length > 1) continue;
      let w = 1 / Math.sqrt(cnt.get(t.pa));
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
const cache = new Map(); // key -> {p, ctl, pre, done}
const blobType = (m) => (/flac/i.test(m) ? 'audio/flac' : m);
function entry(t, isCurrent) {
  if (cache.has(t.key)) return cache.get(t.key);
  const ctl = { cancelled: false, prefixBytes: 2 * 1048576 };
  let preRes;
  const pre = new Promise((r) => { preRes = r; });
  if (isCurrent && store.get('quick') !== '0') ctl.onPrefix = (bytes, mime) => preRes(URL.createObjectURL(new Blob([bytes], { type: blobType(mime) })));
  const ent = { ctl, pre, done: false };
  ent.p = (async () => {
    const t0 = performance.now();
    // текущий трек — во много потоков, предзагрузка — скромнее, чтобы не мешать
    const threads = isCurrent ? parseInt(store.get('threads') || '12', 10) : 6;
    const r = await B.download(t.src, t.id, (done, total) => {
      if (current() === t) { P.progress = done / total; emitProgress(); }
    }, ctl, threads);
    const sec = (performance.now() - t0) / 1000;
    log('скачан «' + t.t + '»: ' + (r.bytes.length / 1048576).toFixed(1) + ' МБ за ' + sec.toFixed(1) + ' с' + (isCurrent ? '' : ' (предзагрузка)'));
    return URL.createObjectURL(new Blob([r.bytes], { type: blobType(r.mime) }));
  })();
  ent.p.then(() => { ent.done = true; preRes(null); if (current() === t) busy.loading = false; onDownloaded(t); }, (e) => {
    preRes(null);
    if (current() === t) busy.loading = false;
    if (cache.get(t.key) === ent) cache.delete(t.key);
    if (!ctl.cancelled) log('ошибка загрузки «' + t.t + '»: ' + (e.errorMessage || e.message || e));
  });
  cache.set(t.key, ent);
  return ent;
}
let progT = 0;
function emitProgress() { const n = performance.now(); if (n - progT > 300) { progT = n; emit(); } }

function cleanup() {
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
}
// Следующий трек качаем только когда текущий уже скачан целиком — иначе они делят канал
function prefetch() {
  cleanup();
  const cur = current();
  const ce = cur && cache.get(cur.key);
  const nx = P.queue[P.qi + 1];
  if (nx && ce && ce.done && store.get('prefetch') !== '0') entry(nx.t, false);
}
function onDownloaded(t) { if (current() === t) prefetch(); }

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
  cleanup();
  const t0 = performance.now();
  const ent = entry(t, true);
  busy.loading = !ent.done;
  let url, partial = false;
  try {
    if (ent.done || store.get('quick') === '0') url = await ent.p;
    else {
      // что раньше: начало файла (быстрый старт) или весь файл
      const pre = await Promise.race([ent.pre, ent.p.then(() => null)]);
      if (pre && !ent.done) { url = pre; partial = true; } else url = await ent.p;
    }
  } catch (e) {
    if (my !== req) return;
    P.loading = false; emit();
    if (!autoplay) return;
    if (++fails <= 3) { log('повторяю попытку ' + fails + '/3'); await sleep(1500 * fails); if (my === req) playAt(i, { seek }); }
    else { fails = 0; log('трек недоступен, пропускаю'); next(true); }
    return;
  }
  if (my !== req) return;
  fails = 0;
  P.partial = partial; waitingFull = false;
  audio.src = url;
  if (seek) { try { audio.currentTime = seek; } catch (e) {} }
  P.loading = false;
  if (autoplay) {
    try { await audio.play(); log('играет «' + t.t + '» (ожидание ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с' + (partial ? ', быстрый старт' : '') + ')'); }
    catch (e) { log('play(): ' + e.name + ' ' + e.message); }
  }
  if (partial) {
    ent.p.then((full) => { if (my === req && current() === t) swapToFull(full, url); }).catch(() => {});
  }
  playStartedAt = Date.now();
  prefetch();
  emit();
  persist();
}

// Быстрый старт: играли начало файла — теперь подменяем на полный с той же позиции
let waitingFull = false;
function swapToFull(full, preUrl) {
  const pos = audio.currentTime;
  const wasPlaying = !audio.paused || waitingFull;
  P.partial = false; waitingFull = false; P.loading = false;
  const onMeta = () => {
    audio.removeEventListener('loadedmetadata', onMeta);
    try { audio.currentTime = pos; } catch (e) {}
    if (wasPlaying) audio.play().catch((e) => log('play(): ' + e.message));
  };
  audio.addEventListener('loadedmetadata', onMeta);
  audio.src = full;
  setTimeout(() => URL.revokeObjectURL(preUrl), 5000);
  log('переключился на полный файл (позиция ' + pos.toFixed(1) + ' с)');
  emit();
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
  if (P.partial) { waitingFull = true; P.loading = true; log('начало сыграно, жду докачку'); emit(); return; }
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
audio.addEventListener('error', () => {
  if (P.partial) { waitingFull = true; P.loading = true; log('начало файла не играется, жду докачку'); emit(); return; }
  log('ошибка аудио: код ' + (audio.error && audio.error.code));
});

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
