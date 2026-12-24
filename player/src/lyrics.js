// Тексты песен из LRCLIB (lrclib.net — открытая бесплатная база, без ключа, отдаёт CORS *).
// Есть «синхронные» тексты (у каждой строки время) — их подсвечиваем в такт, и простые.
// Ищем по исполнителю и названию, версию выбираем по длительности (живая и студийная отличаются).
// Хранение: IndexedDB kv «ly:<ключ трека>», список в localStorage «lyIdx» — не больше LY_MAX (см. CACHE.md).
import { db } from './db.js';
import { store, log } from './util.js';
import { pick, cleanTitle, latin } from './lyrmatch.js';
export { pick };

const API = 'https://lrclib.net/api/search?';
const LY_MAX = 300;          // сколько текстов помним (~1–1,5 МБ на диске)
const MISS_TTL = 7 * 86400;   // «не нашлось» помним неделю: базу пополняют
const PLAIN_TTL = 30 * 86400; // простой текст: раз в месяц смотрим, не появилась ли разметка
const LY_V = 3;               // поиск улучшили — старые «не нашлось» и тексты без разметки переспрашиваем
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
// Сначала — точный запрос (и латиницей). Нашёлся текст с разметкой — берём; только простой — ищем разметку дальше
async function find(t, names) {
  const ct = cleanTitle(t.t), a0 = names[0] || t.a, la = latin(a0), all = [];
  const best = () => names.reduce((x, a) => { const r = pick(all, t, a); return r && (!x || (r.syncedLyrics && !x.syncedLyrics)) ? r : x; }, null);
  const go = async (qs) => {
    const rs = await Promise.allSettled(qs.map(ask));
    if (rs.every((r) => r.status === 'rejected')) throw rs[0].reason;
    for (const r of rs) if (r.status === 'fulfilled') all.push(...(r.value || []));
  };
  await go([...names.map((a) => ({ artist_name: a, track_name: t.t })), ...(la !== a0.toLowerCase() ? [{ artist_name: la, track_name: ct }] : [])]);
  let r = best();
  if (r && r.syncedLyrics) return r;
  try { await go([{ q: a0 + ' ' + ct }, { track_name: ct }]); } catch (e) { if (!r) throw e; }
  return best();
}
// ---------- текст, вшитый в сам файл ----------
// Часть FLAC несёт текст в тегах, иногда с разметкой. Плеер отдаёт байты сразу после скачивания.
const fromFile = new Map(); // последние 30
const rank = (v) => (!v ? -1 : v.s ? 3 : v.p ? 2 : v.i ? 1 : 0);
const lis = new Set();
export function onLyrics(f) { lis.add(f); }
export function tagLyrics(b) {
  if (b[0] !== 0x66 || b[1] !== 0x4c || b[2] !== 0x61 || b[3] !== 0x43) return null;
  for (let p = 4; p + 4 < b.length;) {
    const last = b[p] & 0x80, type = b[p] & 0x7f, len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3], end = p + 4 + len;
    if (type === 4 && end <= b.length) {
      const u32 = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24), dec = new TextDecoder();
      let o = p + 4; o += 4 + u32(o);
      const n = u32(o), got = {}; o += 4;
      for (let i = 0; i < n && o + 4 <= end; i++) { const l = u32(o); o += 4; if (l < 0 || o + l > end) break; if (l > 40 && l < 60000) { const x = dec.decode(b.subarray(o, o + l)), e = x.indexOf('='), k = x.slice(0, e).toUpperCase(); if (/^(SYNCEDLYRICS|LYRICS|UNSYNCEDLYRICS|UNSYNCED LYRICS)$/.test(k)) got[k] = x.slice(e + 1); } o += l; }
      const l = Object.values(got); if (!l.length) return null;
      return packText(l.find((x) => parseLrc(x).length > 4) || l[0]);
    }
    if (last) break; p = end;
  }
  return null;
}
function packText(x) {
  const s = parseLrc(x).filter((l, i, a) => l[1] || i < a.length - 1);
  if (s.length > 4 && s[s.length - 1][0] > 20) return { s, p: s.map((l) => l[1]).join('\n') };
  const p = x.replace(/^\s*\[[^\]\n]*\]\s*$/gm, '').trim();
  return p.length > 40 ? { p } : null;
}
export function fileLyrics(key, bytes) {
  let v = null; try { v = tagLyrics(bytes); } catch (e) {}
  if (!v) return;
  fromFile.delete(key); fromFile.set(key, v); if (fromFile.size > 30) fromFile.delete(fromFile.keys().next().value);
  log('текст: есть в самом файле, ' + (v.s ? 'с разметкой по времени' : 'простой'));
  const was = mem.get(key);
  if (was && rank(v) > rank(was)) { keep(key, v); lis.forEach((f) => f(key)); }
}
function keep(key, v) { v.at = Math.floor(Date.now() / 1000); v.v = LY_V; remember(key, v); db.put('kv', 'ly:' + key, v); idxTouch(key); }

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
    if (saved && (saved.s || (saved.v === LY_V && now - (saved.at || 0) < (saved.n ? MISS_TTL : PLAIN_TTL)))) { remember(key, saved); return saved; }
    const t0 = Date.now();
    let v;
    try { v = pack(await find(t, names)); }
    catch (e) { if (saved && !saved.n) { remember(key, saved); return saved; } if (!fromFile.has(key)) throw e; v = { n: 1 }; }
    const f = fromFile.get(key);
    if (f && rank(f) > rank(v)) v = f;
    log('текст: ' + (v.s ? 'с разметкой по времени' : v.p ? 'простой' : v.i ? 'инструментал' : 'не нашёлся') + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' с)');
    keep(key, v);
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
