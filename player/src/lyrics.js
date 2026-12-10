// Тексты песен из LRCLIB (lrclib.net — открытая бесплатная база, без ключа, отдаёт CORS *).
// Есть «синхронные» тексты (у каждой строки время) — их подсвечиваем в такт, и простые.
// Ищем по исполнителю и названию, версию выбираем по длительности (живая и студийная отличаются).
// Хранение: IndexedDB kv «ly:<ключ трека>», список в localStorage «lyIdx» — не больше LY_MAX (см. CACHE.md).
import { db } from './db.js';
import { store, log } from './util.js';
import { pick, cleanTitle } from './lyrmatch.js';
export { pick };

const API = 'https://lrclib.net/api/search?';
const LY_MAX = 300;          // сколько текстов помним (~1–1,5 МБ на диске)
const MISS_TTL = 7 * 86400;
const LY_V = 2;               // поиск улучшили — старые «не нашлось» переспрашиваем  // «не нашлось» помним неделю: базу пополняют
const mem = new Map();       // последние 30 — в памяти, чтобы переключаться без задержки
const inflight = new Map();

export function parseLrc(s) {
  const out = [];
  for (const line of String(s || '').split(/\r?\n/)) {
    const ts = [];
    let rest = line, m;
    while ((m = /^\s*\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/.exec(rest))) {
      ts.push(+m[1] * 60 + parseFloat(m[2].replace(':', '.')));
      rest = rest.slice(m[0].length);
    }
    const txt = rest.replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim(); // словесная разметка «<00:12.34>» не нужна
    for (const t of ts) out.push([t, txt]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

const pack = (r) => !r ? { n: 1 } : r.syncedLyrics ? { s: parseLrc(r.syncedLyrics), p: r.plainLyrics || '' } : r.plainLyrics ? { p: r.plainLyrics } : r.instrumental ? { i: 1 } : { n: 1 };

async function ask(params) {
  const r = await fetch(API + new URLSearchParams(params), { credentials: 'omit' });
  if (!r.ok) throw new Error('lrclib ' + r.status);
  return r.json();
}
async function find(t, names) {
  for (const a of names) {
    const r = pick(await ask({ artist_name: a, track_name: t.t }), t, a);
    if (r) return r;
  }
  // запасной путь: общий поиск «исполнитель название» (если в названии лишнее)
  const ct = cleanTitle(t.t);
  for (const a of names.slice(0, 1)) {
    const r = pick(await ask({ q: a + ' ' + ct }), t, a);
    if (r) return r;
  }
  // исполнитель в базе записан иначе (латиницей и т. п.) — ищем только по названию, исполнителя сверяем сами
  const all = await ask({ track_name: ct });
  for (const a of names) { const r = pick(all, t, a); if (r) return r; }
  return null;
}

function remember(key, v) {
  mem.delete(key); mem.set(key, v);
  if (mem.size > 30) mem.delete(mem.keys().next().value);
}
function idxTouch(key) {
  let idx = store.json('lyIdx', []);
  idx = idx.filter((k) => k !== key); idx.push(key);
  while (idx.length > LY_MAX) db.del('kv', 'ly:' + idx.shift());
  store.setJson('lyIdx', idx);
}

// → {s:[[сек, строка]...], p:'текст'} | {p} | {i:1} инструментал | {n:1} не нашлось; при ошибке сети — исключение
export function getLyrics(t, names) {
  const key = t.key;
  if (mem.has(key)) return Promise.resolve(mem.get(key));
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const now = Math.floor(Date.now() / 1000);
    const saved = await db.get('kv', 'ly:' + key);
    if (saved && !(saved.n && (now - (saved.at || 0) > MISS_TTL || saved.v !== LY_V))) { remember(key, saved); return saved; }
    const t0 = Date.now();
    const v = pack(await find(t, names));
    v.at = now; v.v = LY_V;
    log('текст: ' + (v.s ? 'с разметкой по времени' : v.p ? 'простой' : v.i ? 'инструментал' : 'не нашёлся') + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' с)');
    remember(key, v);
    db.put('kv', 'ly:' + key, v); idxTouch(key);
    return v;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
// номер строки, которая звучит сейчас (−1 — ещё до первой)
export function lineAt(lines, sec) {
  let lo = 0, hi = lines.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m][0] <= sec) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
