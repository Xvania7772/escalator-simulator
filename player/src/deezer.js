// Deezer — источник «похожих артистов» по поведению слушателей (а не по жанровым меткам) и их популярных треков.
// Нужен «Открытиям недели» (mixes.js). Ключ не нужен. Обычный запрос из Telegram на iPhone не проходит (CORS),
// поэтому — JSONP (проверено на телефоне). В Deezer уходят только имена артистов и их номера в Deezer.
// Ответы запоминаются на неделю в localStorage (`dzRel`, `dzTop`, с пределами — см. CACHE.md).
import { store, log, norm } from './util.js';
import { skel, cleanTitle, artistOk } from './lyrmatch.js';

const API = 'https://api.deezer.com';
const TTL = 7 * 86400;
const REL_MAX = 80, TOP_MAX = 300;
let seq = 0;
function jsonp(path) {
  return new Promise((res, rej) => {
    const cb = '__dz' + (++seq) + '_' + Date.now();
    const s = document.createElement('script');
    const done = (v, e) => { clearTimeout(tm); delete window[cb]; s.remove(); e ? rej(e) : res(v); };
    const tm = setTimeout(() => done(null, new Error('таймаут')), 10000);
    window[cb] = (v) => done(v);
    s.onerror = () => done(null, new Error('не загрузилось'));
    s.src = API + path + (path.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
    document.head.appendChild(s);
  });
}
let mode = null; // 'fetch' — если вдруг пропускает обычный запрос (ПК), иначе 'jsonp'
// Deezer разрешает 50 запросов за 5 с, дальше отвечает «Quota limit exceeded» (лог 22.12: 45 за 2 с + ещё — и 17 артистов
// без хитов). Держимся 40 за 5 с на все запросы плеера; если предел всё же превышен — ждём и повторяем, до двух раз.
const WIN = 5000, PER_WIN = 40;
let sentAt = [], gate = Promise.resolve();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function turn() {
  const p = gate.then(async () => {
    for (;;) {
      const t = Date.now(); sentAt = sentAt.filter((x) => t - x < WIN);
      if (sentAt.length < PER_WIN) { sentAt.push(t); return; }
      await sleep(sentAt[0] + WIN - t + 20);
    }
  });
  gate = p; return p;
}
async function ask(path) {
  await turn();
  if (mode !== 'jsonp') {
    try { const r = await fetch(API + path); const v = await r.json(); mode = 'fetch'; return v; } catch (e) { if (mode === 'fetch') throw e; mode = 'jsonp'; }
  }
  return jsonp(path);
}
async function dz(path) {
  for (let i = 0; ; i++) {
    const v = await ask(path);
    if (!v || !v.error) return v;
    if ((v.error.code === 4 || /quota/i.test(v.error.message || '')) && i < 2) { await sleep(WIN); continue; }
    throw new Error('Deezer: ' + (v.error.message || v.error.type || 'ошибка'));
  }
}

const now = () => Math.floor(Date.now() / 1000);
// разобранное держим в памяти: волна спрашивает хиты десятков артистов за раз
const mem = {};
function load(key) { return mem[key] || (mem[key] = store.json(key, {})); }
function save(key, m, max) {
  const ks = Object.keys(m);
  if (ks.length > max) ks.sort((a, b) => m[a].at - m[b].at).slice(0, ks.length - max).forEach((k) => delete m[k]);
  mem[key] = m;
  store.setJson(key, m);
}
const fresh = (e) => e && now() - e.at < TTL;

// Похожие на артиста (по имени из каталога) → [[имя, id Deezer], ...] или null, если ещё не спрашивали
export function relCached(name) { const e = load('dzRel')[norm(name)]; return e ? e.r : null; }
// Популярные треки артиста Deezer → [нормализованные названия] или null
export function topCached(id) { const e = load('dzTop')[id]; return e ? e.t : null; }

// Несколько запросов одновременно (не больше k)
async function pool(items, k, f) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(k, items.length) }, async () => { while (i < items.length) await f(items[i++]); }));
}

// Догружает недостающее: похожих для seeds (имена), затем популярные треки для тех, кого вернёт pickIds(rel).
// Возвращает true, если Deezer ответил (или всё уже было в памяти).
let busy = null;
export function prepare(seeds, pickIds) {
  if (busy) return busy;
  busy = (async () => {
    const t0 = Date.now();
    let asked = 0, failed = 0;
    const rel = load('dzRel');
    await pool(seeds.filter((n) => !fresh(rel[norm(n)])), 4, async (n) => {
      try {
        asked++;
        const s = await dz('/search/artist?limit=1&q=' + encodeURIComponent(n));
        const d = s && s.data && s.data[0];
        const r = d ? await dz('/artist/' + d.id + '/related?limit=20') : null;
        rel[norm(n)] = { at: now(), r: ((r && r.data) || []).map((x) => [x.name, x.id]) };
      } catch (e) { failed++; }
    });
    save('dzRel', rel, REL_MAX);
    const top = load('dzTop');
    const ids = pickIds().filter((id) => !fresh(top[id]));
    await pool(ids, 4, async (id) => {
      try {
        asked++;
        const v = await dz('/artist/' + id + '/top?limit=10');
        top[id] = { at: now(), t: ((v && v.data) || []).map((x) => norm(x.title_short || x.title)) };
      } catch (e) { failed++; }
    });
    save('dzTop', top, TOP_MAX);
    if (asked) log('Deezer: запросов ' + asked + (failed ? ', не ответил на ' + failed : '') + ' за ' + ((Date.now() - t0) / 1000).toFixed(1) + ' с (' + mode + ')');
    return failed < asked || !asked;
  })().finally(() => { busy = null; });
  return busy;
}

// ---------- «Лучшее» на странице артиста ----------
// Популярные треки артиста по его имени из каталога: [названия] (пусто — Deezer такого артиста не знает) или null — ещё не спрашивали.
// Хранится в том же `dzTop` (тот же предел), под ключом 'n:' + имя. same(имя в Deezer) — тот ли это артист (сравнение с транслитом — у вызывающего).
export function topByName(name) { const e = load('dzTop')['n:' + norm(name)]; return e ? e.t : null; }
const topBusy = new Map();
export function fetchTopByName(name, same) {
  const k = 'n:' + norm(name);
  if (fresh(load('dzTop')[k])) return Promise.resolve(true);
  if (topBusy.has(k)) return topBusy.get(k);
  const p = (async () => {
    try {
      const s = await dz('/search/artist?limit=5&q=' + encodeURIComponent(name));
      const d = ((s && s.data) || []).find((x) => same(x.name));
      const v = d ? await dz('/artist/' + d.id + '/top?limit=20') : null;
      const top = load('dzTop');
      top[k] = { at: now(), t: ((v && v.data) || []).map((x) => norm(x.title_short || x.title)) };
      save('dzTop', top, TOP_MAX);
      log('Deezer: «Лучшее» у «' + name + '» — ' + (d ? top[k].t.length + ' популярных' : 'артист не найден'));
      return true;
    } catch (e) { log('Deezer: «Лучшее» у «' + name + '» — не ответил (' + e.message + ')'); return false; }
  })().finally(() => topBusy.delete(k));
  topBusy.set(k, p);
  return p;
}

// Крупная обложка альбома (1000 px) — когда своей крупной нет или она мелкая (у фото в канале бывает 320–600 px).
// Нужна только играющему альбому и открытой странице альбома. В Deezer уходят имя артиста и название альбома.
// Совпадение — тот же артист и то же название (без года и скобок); среди таких — ближе по числу треков.
// Ссылки запоминаются в localStorage `dzCov` (не больше COV_MAX, «не нашлось» — на 30 дней; см. CACHE.md),
// сама картинка — в обычном кеше браузера.
const COV_MAX = 400, COV_MISS = 30 * 86400;
const covBusy = new Map();
const albSk = (t) => skel(cleanTitle(String(t || '').replace(/^\s*(19|20)\d\d\s*[-–—.:]\s*/, '')));
export function dzCover(artist, title, n) {
  if (!artist || !title || /^(va|various|сборник)/i.test(artist)) return Promise.resolve(null);
  const key = norm(artist) + '\t' + norm(title);
  const e = load('dzCov')[key];
  if (e && (e.u || now() - e.at < COV_MISS)) return Promise.resolve(e.u || null);
  if (covBusy.has(key)) return covBusy.get(key);
  const p = (async () => {
    const want = albSk(title);
    if (want.length < 2) return null;
    const q = 'artist:"' + artist.replace(/["\\]/g, ' ') + '" album:"' + String(title).replace(/["\\]/g, ' ') + '"';
    const v = await dz('/search/album?q=' + encodeURIComponent(q) + '&limit=15');
    let best = null, bd = 1e9;
    for (const r of (v && v.data) || []) {
      if (!r.cover_xl || albSk(r.title) !== want || !artistOk(r.artist && r.artist.name, artist)) continue;
      const d = n && r.nb_tracks ? Math.abs(r.nb_tracks - n) : 0;
      if (d < bd) { bd = d; best = r; }
    }
    return best ? best.cover_xl : null;
  })().then((u) => {
    const m = load('dzCov'); m[key] = { u: u || 0, at: now() }; save('dzCov', m, COV_MAX);
    return u;
  }, (err) => { log('обложка Deezer: ' + err.message); return null; }).finally(() => covBusy.delete(key));
  covBusy.set(key, p);
  return p;
}
