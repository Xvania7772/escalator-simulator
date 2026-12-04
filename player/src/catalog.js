import { db } from './db.js';
import { norm, log, sleep } from './util.js';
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
  status: { g: '', c: '' },
};
const listeners = new Set();
export function onCatalog(fn) { listeners.add(fn); }
function emit() { C.version++; listeners.forEach((f) => { try { f(); } catch (e) { log('ui: ' + e.message); } }); }

export async function loadLocal() {
  const pages = await db.all('pages');
  for (const p of pages) for (const r of p.recs) raw[p.src][p.kind].set(r.id, r);
  for (const k of ['g:audio', 'g:photo', 'c:audio', 'c:photo']) meta[k] = (await db.get('kv', 'meta:' + k)) || { top: 0, bottom: 0, done: false, total: 0 };
  topicList = (await db.get('kv', 'topics')) || [];
  rebuild();
  log('индекс из памяти: группа ' + raw.g.audio.size + ', канал ' + raw.c.audio.size + ' треков');
}

// ---------- синхронизация ----------
async function syncPart(src, kind, onPage) {
  const k = src + ':' + kind;
  const M = meta[k];
  const save = async (recs) => {
    if (recs.length) await db.add('pages', { src, kind, recs });
    for (const r of recs) raw[src][kind].set(r.id, r);
    await db.put('kv', 'meta:' + k, M);
  };
  // 1) новое сверху
  if (M.top) {
    let off = 0, fresh = [], maxId = M.top;
    for (;;) {
      const r = await B.searchPage(src, kind, { offsetId: off, minId: M.top, limit: 100 });
      if (!r.ids.length) break;
      fresh.push(...r.recs);
      maxId = Math.max(maxId, ...r.ids);
      off = Math.min(...r.ids);
    }
    M.top = maxId;
    await save(fresh);
    if (fresh.length) log((src === 'g' ? 'группа' : 'канал') + ': новых ' + (kind === 'audio' ? 'треков ' : 'обложек ') + fresh.length);
  }
  // 2) догрузка старого
  while (!M.done) {
    const r = await B.searchPage(src, kind, { offsetId: M.bottom || 0, limit: 100 });
    M.total = r.count;
    if (!r.ids.length) { M.done = true; await save([]); break; }
    if (!M.top) M.top = Math.max(...r.ids);
    M.bottom = Math.min(...r.ids);
    await save(r.recs);
    onPage && onPage(src, kind, M);
    await sleep(src === 'c' ? 200 : 30);
  }
}

let lastRebuild = 0;
export async function sync() {
  try {
    const t = await B.topics();
    if (t.length) { topicList = t; await db.put('kv', 'topics', t); }
    await syncPart('g', 'photo');
    await syncPart('g', 'audio');
    rebuild();
    log('группа: ' + raw.g.audio.size + ' треков, ' + C.albums.size + ' альбомов');
    const onPage = (src, kind, M) => {
      if (kind === 'audio') C.status.c = raw.c.audio.size + ' из ~' + M.total;
      if (Date.now() - lastRebuild > 8000) rebuild();
    };
    await syncPart('c', 'photo', onPage);
    await syncPart('c', 'audio', onPage);
    C.status.c = '';
    rebuild();
    log('канал: ' + raw.c.audio.size + ' треков проиндексировано');
  } catch (e) {
    log('индексация прервана: ' + (e.errorMessage || e.message) + ' — продолжу при следующем запуске');
    rebuild();
  }
}
export function channelComplete() { return !!(meta['c:audio'] && meta['c:audio'].done); }
export function indexStats() {
  return {
    g: raw.g.audio.size, c: raw.c.audio.size, cTotal: (meta['c:audio'] || {}).total || 0,
    cDone: channelComplete(), albums: C.albums.size, artists: C.artists.size,
  };
}
export async function resetIndex() {
  await db.clear('pages');
  for (const k of Object.keys(meta)) { meta[k] = { top: 0, bottom: 0, done: false, total: 0 }; await db.put('kv', 'meta:' + k, meta[k]); }
  for (const s of ['g', 'c']) { raw[s].audio.clear(); raw[s].photo.clear(); }
  rebuild();
}

// ---------- построение каталога ----------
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
  return { key: src + r.id, src, id: r.id, a: r.a, t: r.t, d: r.d, s: r.s, th: r.th, al: null, tps: null, an: norm(r.a), h: '' };
}

export function rebuild() {
  lastRebuild = Date.now();
  const tracks = [], byKey = new Map(), artists = new Map(), albums = new Map(), genres = new Map();
  const dupIdx = new Map(); // norm(a)|norm(t) -> [track]
  const findDup = (t) => {
    const arr = dupIdx.get(t.an + '|' + norm(t.t));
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
          const pc = parseCaption(src, p.cap);
          al = { key, src, pid: p.id, artist: pc.artist, title: pc.title || 'Альбом', year: pc.year, genres: pc.genres, tracks: [], an: norm(pc.artist) };
          albums.set(key, al);
        }
        if (src === 'c' && al.an && !/^(va|various)/.test(al.an)) {
          const tn = norm(r.a);
          if (tn && !tn.includes(al.an) && !al.an.includes(tn)) al = null;
        }
      }
      const t = makeTrack(src, r);
      const dup = findDup(t);
      const prim = dup || t;
      if (!dup) {
        const dk = t.an + '|' + norm(t.t);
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
  for (const t of tracks) {
    t.h = t.an + ' ' + norm(t.t) + (t.al ? ' ' + norm(t.al.title) : '');
    let ar = artists.get(t.an);
    if (!ar) { ar = { an: t.an, name: t.a, tracks: [], albums: [], mine: 0 }; artists.set(t.an, ar); }
    ar.tracks.push(t);
    if (t.src === 'g') ar.mine++;
  }
  for (const al of albums.values()) {
    const ar = artists.get(al.an) || (al.tracks[0] && artists.get(al.tracks[0].an));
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
function rebuildLikes() { likeSet = new Set(lib.likes); unlikeSet = new Set(lib.unlikes); }
onLib(() => { rebuildLikes(); });
export function isLiked(t) {
  if (!t) return false;
  if (likeSet.has(t.key)) return true;
  return !!(C.favTopic && t.tps && t.tps.has(C.favTopic.id) && !unlikeSet.has(t.key));
}
export function likedTracks() {
  const out = [], seen = new Set();
  for (let i = lib.likes.length - 1; i >= 0; i--) {
    const t = trackByKey(lib.likes[i]);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  if (C.favTopic) for (const t of C.favTopic.tracks) if (!seen.has(t) && !unlikeSet.has(t.key)) { seen.add(t); out.push(t); }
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
  const albums = [...C.albums.values()].filter((a) => match(a.an + ' ' + norm(a.title)))
    .sort((x, y) => (x.src === 'g' ? 0 : 1) - (y.src === 'g' ? 0 : 1) || (y.year || 0) - (x.year || 0)).slice(0, 20);
  const scored = [];
  for (const t of C.tracks) {
    if (!match(t.h)) continue;
    const tn = norm(t.t);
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
  t.h = t.an + ' ' + norm(t.t);
  temp.set(t.key, t);
  return t;
}
export function trackByKey(k) { return C.byKey.get(k) || temp.get(k) || null; }

// ---------- обложки ----------
const covMem = new Map(); // ключ -> Promise<url|null>
let active = 0;
const waiters = [];
async function slot() {
  if (active < 3) { active++; return; }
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
      try { blob = await B.cover(s.src, s.id, s.kind); } catch (e) { blob = null; } finally { release(); }
      if (blob) db.put('covers', s.k, blob);
    }
    return blob ? URL.createObjectURL(blob) : null;
  })();
  covMem.set(s.k, p);
  return p;
}
