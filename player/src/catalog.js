import { db } from './db.js';
import { norm, log, sleep, busy } from './util.js';
import { lib, onLib } from './cloud.js';

let B = null; // бэкенд (tg или mock)
export function setBackend(b) { B = b; }

// ---------- сырые данные ----------
const raw = { g: { audio: new Map(), photo: new Map() }, c: { audio: new Map(), photo: new Map() } };
const meta = {}; // 'g:audio' -> {top,bottom,done,total}
let topicList = [];

export const C = {
  tracks: [], byKey: new Map(), artists: new Map(), albums: new Map(), genres: new Map(),
  topics: [], favTopic: null, version: 0,
  status: { g: '', c: '', stage: '' },
};
const listeners = new Set();
export function onCatalog(fn) { listeners.add(fn); }
function emit() { C.version++; listeners.forEach((f) => { try { f(); } catch (e) { log('ui: ' + e.message); } }); }

const FMT = 2; // формат индекса: проход по истории
export async function loadLocal() {
  if ((await db.get('kv', 'fmt')) !== FMT) {
    await db.clear('pages');
    await db.put('kv', 'fmt', FMT);
    log('формат индекса обновлён — индексирую заново');
  }
  const pages = await db.all('pages');
  for (const p of pages) for (const r of p.recs) raw[p.src][p.kind].set(r.id, r);
  for (const k of ['g:hist', 'c:hist']) meta[k] = (await db.get('kv', 'meta:' + k)) || { top: 0, bottom: 0, done: false, total: 0, seen: 0 };
  topicList = (await db.get('kv', 'topics')) || [];
  rebuild();
  log('индекс из памяти: группа ' + raw.g.audio.size + ', канал ' + raw.c.audio.size + ' треков');
}

export function setStage(text) { C.status.stage = text; C.background = true; emit(); }

// Запрос с обработкой ограничений Telegram (FLOOD_WAIT): ждём и пробуем снова, с записью в лог
async function page(src, args) {
  for (let attempt = 0; ; attempt++) {
    const t0 = performance.now();
    try {
      const r = await B.historyPage(src, args);
      const ms = performance.now() - t0;
      if (ms > 3000) log((src === 'g' ? 'группа' : 'канал') + ': медленный ответ ' + (ms / 1000).toFixed(1) + ' с');
      return r;
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      const fw = /FLOOD_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (fw && attempt < 5) {
        const sec = parseInt(fw[1], 10) + 1;
        log('Telegram ограничил частоту запросов, жду ' + sec + ' с');
        setStage('Telegram просит подождать ' + sec + ' с…');
        await sleep(sec * 1000);
        continue;
      }
      if (attempt < 3) { log('ошибка истории (' + m + '), повтор'); await sleep(2000 * (attempt + 1)); continue; }
      throw e;
    }
  }
}

// ---------- синхронизация: один проход по истории (обложки и треки вместе, от новых к старым) ----------
// Канал огромный (сотни тысяч постов): держим в индексе только свежие посты,
// остальное ищется через поиск Telegram
const CHANNEL_CAP = 30000;
async function syncHist(src, onPage) {
  const k = src + ':hist';
  const M = meta[k];
  const save = async (audio, photo) => {
    if (audio.length) await db.add('pages', { src, kind: 'audio', recs: audio });
    if (photo.length) await db.add('pages', { src, kind: 'photo', recs: photo });
    for (const r of audio) raw[src].audio.set(r.id, r);
    for (const r of photo) raw[src].photo.set(r.id, r);
    await db.put('kv', 'meta:' + k, M);
  };
  if (M.top) {
    let off = 0, maxId = M.top;
    const A = [], Ph = [];
    for (;;) {
      while (busy.loading) await sleep(500);
      const r = await page(src, { offsetId: off, minId: M.top, limit: 100 });
      if (!r.ids.length) break;
      A.push(...r.audio); Ph.push(...r.photo);
      maxId = Math.max(maxId, ...r.ids);
      off = Math.min(...r.ids);
    }
    M.top = maxId;
    await save(A, Ph);
    if (A.length) log((src === 'g' ? 'группа' : 'канал') + ': новых треков ' + A.length);
  }
  while (!M.done && !(src === 'c' && (M.seen || 0) >= CHANNEL_CAP)) {
    while (busy.loading) await sleep(500); // трек грузится — не мешаем
    const r = await page(src, { offsetId: M.bottom || 0, limit: 100 });
    M.total = r.count;
    if (!r.ids.length) { M.done = true; await save([], []); break; }
    if (!M.top) M.top = Math.max(...r.ids);
    M.bottom = Math.min(...r.ids);
    M.seen = (M.seen || 0) + r.ids.length;
    await save(r.audio, r.photo);
    onPage && onPage(src, M);
    await sleep(src === 'c' ? 400 : 20);
  }
}

let lastRebuild = 0;
let syncing = false;
export async function sync() {
  if (syncing) return;
  syncing = true;
  try {
    const t = await B.topics();
    if (t.length) { topicList = t; await db.put('kv', 'topics', t); }
    const tg0 = Date.now();
    setStage(meta['g:hist'].done ? 'проверяю новое в группе…' : 'загружаю группу…');
    await syncHist('g', (src, M) => {
      setStage('группа: ' + raw.g.audio.size + ' треков (' + Math.min(99, Math.round((M.seen / Math.max(1, M.total)) * 100)) + '%)');
      if (Date.now() - lastRebuild > 1500) rebuild(true);
    });
    log('группа проиндексирована за ' + Math.round((Date.now() - tg0) / 1000) + ' с');
    C.status.stage = '';
    rebuild();
    log('группа: ' + raw.g.audio.size + ' треков, ' + C.albums.size + ' альбомов');
    const t0 = Date.now();
    await syncHist('c', (src, M) => {
      C.status.c = Math.min(99, Math.round((M.seen / Math.min(CHANNEL_CAP, Math.max(1, M.total))) * 100)) + '% (' + raw.c.audio.size + ' треков)';
      if (M.seen % 2000 < 100) log('канал: ' + C.status.c + ', ' + Math.round((Date.now() - t0) / 1000) + ' с');
      if (Date.now() - lastRebuild > (raw.c.audio.size < 3000 ? 10000 : 30000)) rebuild(true);
    });
    C.status.c = '';
    rebuild();
    log('канал: ' + raw.c.audio.size + ' треков, ' + C.albums.size + ' альбомов (' + Math.round((Date.now() - t0) / 1000) + ' с)');
  } catch (e) {
    C.status.stage = '';
    log('индексация прервана: ' + (e.errorMessage || e.message) + ' — продолжу при следующем запуске');
    rebuild();
  } finally { syncing = false; }
}
// канал целиком не индексируется — поиск по нему всегда дополняется сервером
export function channelComplete() { return false; }
function channelIndexed() { const M = meta['c:hist'] || {}; return !!(M.done || (M.seen || 0) >= CHANNEL_CAP); }
export function indexStats() {
  const M = meta['c:hist'] || {};
  return {
    g: raw.g.audio.size, c: raw.c.audio.size, cPct: M.total ? Math.round(((M.seen || 0) / M.total) * 100) : 0,
    cDone: channelIndexed(), cSeen: (meta['c:hist'] || {}).seen || 0, cTotal: (meta['c:hist'] || {}).total || 0, albums: C.albums.size, artists: C.artists.size,
  };
}
export async function resetIndex() {
  await db.clear('pages');
  for (const k of Object.keys(meta)) { meta[k] = { top: 0, bottom: 0, done: false, total: 0, seen: 0 }; await db.put('kv', 'meta:' + k, meta[k]); }
  for (const s of ['g', 'c']) { raw[s].audio.clear(); raw[s].photo.clear(); }
  rebuild();
}

// ---------- построение каталога ----------
// «A, B feat. C» → [A, B, C]. По «&» не делим: «Simon & Garfunkel» — одна группа
const SPLIT = /\s*[,;]\s*|\s+(?:feat\.?|ft\.?|featuring|x|×)\s+/i;
export function splitArtists(a) {
  const parts = (a || '').split(SPLIT).map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts : [a || ''];
}
function parseCaption(src, cap) {
  const lines = cap.split('\n').map((s) => s.trim()).filter(Boolean);
  const genres = [...cap.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].replace(/_/g, ' '));
  let first = (lines[0] || '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
  let artist = '', title = first, year = '';
  let m = /^(\d{4})\s*[-–—]\s*(.+)$/.exec(first);
  if (m) { year = m[1]; title = m[2]; }
  else if ((m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(first))) { artist = m[1]; title = m[2]; }
  const y = /\((\d{4})\)/.exec(title);
  if (y) { year = year || y[1]; title = title.replace(y[0], '').trim(); }
  title = title.replace(/[\s\-–—]+$/, '');
  return { artist, title, year, genres };
}

function makeTrack(src, r) {
  if (r._an === undefined) { r._an = norm(r.a); r._tn = norm(r.t); }
  if (!r._ars) { r._arn = splitArtists(r.a); r._ars = r._arn.map(norm); }
  return { key: src + r.id, src, id: r.id, a: r.a, t: r.t, d: r.d, s: r.s, th: r.th, al: null, tps: null, an: r._an, tn: r._tn,
    ars: r._ars, arn: r._arn, pa: r._ars[0], h: '' };
}

export function rebuild(background = false) {
  lastRebuild = Date.now();
  C.background = background;
  const tracks = [], byKey = new Map(), artists = new Map(), albums = new Map(), genres = new Map();
  const dupIdx = new Map(); // norm(a)|norm(t) -> [track]
  const findDup = (t) => {
    const arr = dupIdx.get(t.an + '|' + t.tn);
    return arr && arr.find((x) => Math.abs(x.d - t.d) <= 3);
  };
  for (const src of ['g', 'c']) {
    const photos = [...raw[src].photo.values()].sort((a, b) => a.id - b.id);
    const audio = [...raw[src].audio.values()].sort((a, b) => a.id - b.id);
    const LIM = src === 'g' ? 60 : 150;
    let j = -1;
    for (const r of audio) {
      while (j + 1 < photos.length && photos[j + 1].id < r.id) j++;
      let al = null;
      const p = j >= 0 ? photos[j] : null;
      if (p && r.id - p.id <= LIM && (p.tp || 0) === (r.tp || 0)) {
        const key = src + p.id;
        al = albums.get(key);
        if (!al) {
          const pc = p._pc || (p._pc = parseCaption(src, p.cap));
          al = { key, src, pid: p.id, artist: pc.artist, title: pc.title || 'Альбом', year: pc.year, genres: pc.genres, tracks: [], an: norm(pc.artist) };
          albums.set(key, al);
        }
        if (src === 'c' && al.an && !/^(va|various)/.test(al.an)) {
          const tn = r._an !== undefined ? r._an : (r._an = norm(r.a), r._tn = norm(r.t), r._an);
          if (tn && !tn.includes(al.an) && !al.an.includes(tn)) al = null;
        }
      }
      const t = makeTrack(src, r);
      const dup = findDup(t);
      const prim = dup || t;
      if (!dup) {
        const dk = t.an + '|' + t.tn;
        (dupIdx.get(dk) || dupIdx.set(dk, []).get(dk)).push(t);
        tracks.push(t);
        byKey.set(t.key, t);
      } else {
        byKey.set(t.key, dup); // ссылка на копию ведёт к основному треку
      }
      if (r.tp && src === 'g') (prim.tps || (prim.tps = new Set())).add(r.tp);
      if (al) {
        if (!prim.al) prim.al = al;
        if (!al.tracks.includes(prim)) al.tracks.push(prim);
      }
    }
  }
  // альбомы без треков убираем; артист альбома группы = самый частый исполнитель
  for (const [k, al] of albums) {
    if (!al.tracks.length) { albums.delete(k); continue; }
    if (!al.artist) {
      const cnt = new Map();
      for (const t of al.tracks) cnt.set(t.a, (cnt.get(t.a) || 0) + 1);
      al.artist = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0];
      al.an = norm(al.artist);
    }
    for (const g of al.genres) {
      const gk = g.toLowerCase();
      (genres.get(gk) || genres.set(gk, { name: g, albums: [] }).get(gk)).albums.push(al);
    }
  }
  const forms = new Map(); // артист -> {написание: [сольно, всего]}
  for (const t of tracks) {
    t.h = t.an + ' ' + t.tn + (t.al ? ' ' + (t.al.tn || (t.al.tn = norm(t.al.title))) : '');
    t.ars.forEach((k, i) => {
      if (!k) return;
      let ar = artists.get(k);
      if (!ar) { ar = { an: k, name: t.arn[i], tracks: [], albums: [], mine: 0 }; artists.set(k, ar); }
      if (!ar.tracks.includes(t)) { ar.tracks.push(t); if (t.src === 'g') ar.mine++; }
      const f = forms.get(k) || forms.set(k, new Map()).get(k);
      const c = f.get(t.arn[i]) || [0, 0];
      c[1]++; if (t.ars.length === 1) c[0]++;
      f.set(t.arn[i], c);
    });
  }
  // имя артиста — самое частое написание в сольных треках
  for (const [k, f] of forms) {
    const best = [...f.entries()].sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1])[0];
    if (best) artists.get(k).name = best[0];
  }
  for (const al of albums.values()) {
    const k = norm(splitArtists(al.artist)[0]);
    const ar = artists.get(k) || (al.tracks[0] && artists.get(al.tracks[0].pa));
    if (ar && !ar.albums.includes(al)) ar.albums.push(al);
  }
  for (const ar of artists.values()) ar.albums.sort((a, b) => (b.year || 0) - (a.year || 0));
  C.tracks = tracks; C.byKey = byKey; C.artists = artists; C.albums = albums; C.genres = genres;
  C.topics = topicList.map((tp) => ({ id: tp.id, title: tp.title, tracks: tracks.filter((t) => t.tps && t.tps.has(tp.id)) }))
    .filter((x) => x.tracks.length);
  C.favTopic = C.topics.find((x) => /любим/i.test(x.title)) || null;
  rebuildLikes();
  emit();
}

// ---------- лайки ----------
let likeSet = new Set(), unlikeSet = new Set();
let isOwner = false;
export function setOwner(v) { if (isOwner !== v) { isOwner = v; emit(); } }
export const ownerNow = () => isOwner;
const favT = () => (isOwner ? C.favTopic : null);
function rebuildLikes() { likeSet = new Set(lib.likes); unlikeSet = new Set(lib.unlikes); }
onLib(() => { rebuildLikes(); });
export function isLiked(t) {
  if (!t) return false;
  if (likeSet.has(t.key)) return true;
  return !!(favT() && t.tps && t.tps.has(favT().id) && !unlikeSet.has(t.key));
}
export function likedTracks() {
  const out = [], seen = new Set();
  for (let i = lib.likes.length - 1; i >= 0; i--) {
    const t = trackByKey(lib.likes[i]);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  if (favT()) for (const t of favT().tracks) if (!seen.has(t) && !unlikeSet.has(t.key)) { seen.add(t); out.push(t); }
  return out;
}

// ---------- поиск ----------
export function searchLocal(q) {
  const qn = norm(q);
  const words = qn.split(' ').filter(Boolean);
  if (!words.length) return { artists: [], albums: [], tracks: [] };
  const match = (s) => words.every((w) => s.includes(w));
  const artists = [...C.artists.values()].filter((a) => match(a.an))
    .sort((x, y) => (y.an === qn) - (x.an === qn) || (y.an.startsWith(qn)) - (x.an.startsWith(qn)) || y.mine - x.mine || y.tracks.length - x.tracks.length).slice(0, 8);
  const albums = [...C.albums.values()].filter((a) => match(a.an + ' ' + (a.tn || (a.tn = norm(a.title)))))
    .sort((x, y) => (x.src === 'g' ? 0 : 1) - (y.src === 'g' ? 0 : 1) || (y.year || 0) - (x.year || 0)).slice(0, 20);
  const scored = [];
  for (const t of C.tracks) {
    if (!match(t.h)) continue;
    const tn = t.tn;
    let s = 0;
    if (tn === qn) s += 6; else if (tn.startsWith(qn)) s += 3;
    if (t.an === qn) s += 2;
    if (t.src === 'g') s += 2;
    scored.push([s, t]);
    if (scored.length > 3000) break;
  }
  scored.sort((a, b) => b[0] - a[0]);
  return { artists, albums, tracks: scored.slice(0, 150).map((x) => x[1]) };
}

export async function searchServer(q) {
  const r = await B.searchPage('c', 'audio', { q, limit: 60 });
  return r.recs.map((rec) => C.byKey.get('c' + rec.id) || makeTempTrack(rec));
}
const temp = new Map();
function makeTempTrack(rec) {
  const t = makeTrack('c', rec);
  t.h = t.an + ' ' + t.tn;
  temp.set(t.key, t);
  return t;
}
export function trackByKey(k) { return C.byKey.get(k) || temp.get(k) || null; }

// ---------- обложки ----------
const covMem = new Map(); // ключ -> Promise<url|null>
let covErrs = 0;
let active = 0;
const waiters = [];
async function slot() {
  if (active < 6) { active++; return; }
  await new Promise((r) => waiters.push(r));
  active++;
}
function release() { active--; const w = waiters.shift(); if (w) w(); }

function coverSource(x) {
  if (!x) return null;
  if (x.pid) return { k: 'p' + x.key, src: x.src, id: x.pid, kind: 'photo' };
  if (x.al) return coverSource(x.al);
  if (x.th) return { k: 'd' + x.key, src: x.src, id: x.id, kind: 'doc' };
  return null;
}
export function hasCover(x) { return !!coverSource(x); }
export function coverUrl(x) {
  const s = coverSource(x);
  if (!s) return Promise.resolve(null);
  if (covMem.has(s.k)) return covMem.get(s.k);
  const p = (async () => {
    let blob = await db.get('covers', s.k);
    if (!blob) {
      await slot();
      try { blob = await B.cover(s.src, s.id, s.kind); }
      catch (e) { if (covErrs++ < 5) log('обложка: ' + (e.errorMessage || e.message)); covMem.delete(s.k); return null; }
      finally { release(); }
      if (blob) db.put('covers', s.k, blob);
    }
    return blob ? URL.createObjectURL(blob) : null;
  })();
  covMem.set(s.k, p);
  return p;
}
