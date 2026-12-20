// Импорт плейлистов из других сервисов: список «Исполнитель — Название», CSV от сервисов переноса
// (TuneMyMusic, Soundiiz, Exportify и т. п.) или M3U → треки нашего каталога.
// Разбор (parseList) не зависит от каталога — проверяется в node. Сопоставление (matchAll) идёт от исполнителя:
// весь каталог (~670 тыс. треков) на каждую строку не перебираем — только треки найденного исполнителя.
import { skel, cleanTitle } from './lyrmatch.js';

export const IMPORT_MAX = 5000; // строк за один импорт: плейлисты лежат в облаке Telegram (запись lib, ≤ 4 МБ на всё)

// ---------- разбор текста ----------
const DUR = /^\(?\d{1,2}:\d{2}(:\d{2})?\)?$/;
function csvRows(text, sep) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"' && cur === '') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const H_TITLE = /^(track ?name|track ?title|title|song|song ?name|name|трек|название|название трека|песня)$/i;
const H_ARTIST = /^(artist ?names?(\(s\))?|artists?|artist ?name\(s\)|исполнитель|исполнители|артист)$/i;
const H_ALBUM = /^(album|album ?name|альбом)$/i;
const H_LIST = /^(playlist|playlist ?name|плейлист)$/i;
const H_DUR = /^(duration|duration ?\(ms\)|track ?duration ?\(ms\)|length|длительность)$/i;
function durOf(v, ms) {
  v = String(v || '').trim();
  if (/^\d+$/.test(v)) { const n = +v; return ms || n > 10000 ? Math.round(n / 1000) : n; }
  const m = v.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return m ? (m[3] ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2]) : 0;
}
function tryCsv(text) {
  const first = text.split(/\r?\n/, 1)[0];
  for (const sep of [',', ';', '\t']) {
    if (!first.includes(sep)) continue;
    const rows = csvRows(text, sep);
    if (rows.length < 2) continue;
    const hd = rows[0].map((x) => x.trim().replace(/^\uFEFF/, ''));
    const ti = hd.findIndex((x) => H_TITLE.test(x)), ai = hd.findIndex((x) => H_ARTIST.test(x));
    if (ti < 0 || ai < 0) continue;
    const li = hd.findIndex((x) => H_ALBUM.test(x)), pi = hd.findIndex((x) => H_LIST.test(x)), di = hd.findIndex((x) => H_DUR.test(x));
    const ms = di >= 0 && /ms/i.test(hd[di]);
    return rows.slice(1).map((r) => ({
      artist: (r[ai] || '').trim(), title: (r[ti] || '').trim(), album: li >= 0 ? (r[li] || '').trim() : '',
      list: pi >= 0 ? (r[pi] || '').trim() : '', dur: di >= 0 ? durOf(r[di], ms) : 0,
    })).filter((x) => x.title);
  }
  return null;
}
// «12. Кино — Группа крови (4:46)» → { artist: 'Кино', title: 'Группа крови', dur: 286 }
function lineItem(s) {
  s = s.trim();
  if (!s || /^#(?!EXTINF)/i.test(s)) return null;
  const ext = s.match(/^#EXTINF:\s*(-?\d+)[^,]*,(.*)$/i);
  let dur = 0;
  if (ext) { dur = Math.max(0, +ext[1]); s = ext[2].trim(); }
  else if (/^(https?:|file:|[a-z]:\\|\/)/i.test(s) || /\.(flac|mp3|m4a|wav|ogg|opus|aac)$/i.test(s)) {
    s = decodeURIComponent(s.split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,5}$/i, '')).replace(/_/g, ' ');
  }
  s = s.replace(/^\s*\d{1,4}\s*[.)]\s*/, '').replace(/^\s*\d{1,3}\s+-\s+/, '');
  const dm = s.match(/\s*[([]?(\d{1,2}:\d{2}(?::\d{2})?)[)\]]?\s*$/);
  if (dm && !DUR.test(s)) { if (!dur) dur = durOf(dm[1]); s = s.slice(0, dm.index).trim(); }
  if (!s || DUR.test(s)) return null;
  const sp = s.match(/^(.+?)\s+[—–-]\s+(.+)$/) || s.match(/^(.+?)\t+(.+)$/);
  return sp ? { artist: sp[1].trim(), title: sp[2].trim(), dur } : { artist: '', title: s, dur };
}
export function parseList(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const csv = tryCsv(text);
  let items = csv;
  if (!items) {
    // M3U: после #EXTINF идёт путь к файлу того же трека — его не считаем вторым
    let ext = false;
    items = [];
    for (const ln of text.split(/\r?\n/)) {
      const isExt = /^#EXTINF/i.test(ln.trim());
      if (!isExt && ext && ln.trim() && !ln.trim().startsWith('#')) { ext = false; continue; }
      if (isExt) ext = true;
      const it = lineItem(ln);
      if (it) items.push(it);
    }
  }
  return { items: items.slice(0, IMPORT_MAX), csv: !!csv, cut: Math.max(0, items.length - IMPORT_MAX) };
}

// ---------- сопоставление с каталогом ----------
// «A feat. B», «A, B», «A & B», «A x B» → первый исполнитель отдельно (в каталоге часто записан только он)
const splitArtists = (s) => String(s || '').split(/\s*(?:,|;|&|\/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b|\bи\b|\band\b|при уч\.?)\s*/i).map((x) => x.trim()).filter(Boolean);
const tkey = (s) => skel(cleanTitle(s));
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// индекс «скелет имени → исполнители» строится один раз на импорт (~100 тыс. имён — доли секунды)
export function artistIndex(artists) {
  const m = new Map();
  for (const a of artists) {
    const k = skel(a.name || a.an);
    if (!k) continue;
    const l = m.get(k);
    if (l) l.push(a); else m.set(k, [a]);
  }
  return m;
}
function findArtists(idx, name) {
  const full = idx.get(skel(name));
  if (full) return full;
  const out = new Set();
  for (const n of splitArtists(name)) { const l = idx.get(skel(n)); if (l) for (const a of l) out.add(a); }
  if (out.size) return [...out];
  // опечатка или другое написание: ближайшее имя (только длинные — у коротких слишком много соседей)
  const k = skel(splitArtists(name)[0] || name);
  if (k.length < 5) return [];
  const max = k.length >= 9 ? 2 : 1;
  // кандидаты — имена близкой длины с тем же первым или последним знаком (иначе 100 тыс. сравнений на строку)
  if (!idx.byLen) {
    idx.byLen = new Map();
    for (const key of idx.keys()) { const b = idx.byLen.get(key.length); if (b) b.push(key); else idx.byLen.set(key.length, [key]); }
  }
  const f = k[0], z = k[k.length - 1];
  for (let L = k.length - max; L <= k.length + max; L++) {
    for (const key of idx.byLen.get(L) || []) {
      if ((key[0] === f || key[key.length - 1] === z) && lev(k, key, max) <= max) for (const a of idx.get(key)) out.add(a);
    }
  }
  return [...out];
}
// лучший трек исполнителя по названию: точное совпадение (с пометками вроде «Live») выше очищенного;
// при равенстве — длительность, своя группа, трек из альбома
function bestOf(tracks, it, pref) {
  const want = tkey(it.title), raw = skel(it.title);
  if (!want) return null;
  let best = null, bs = 0;
  for (const t of tracks) {
    const k = tkey(t.t);
    let s = 0;
    if (k === want) s = 10;
    else if (Math.min(k.length, want.length) >= 5 && (k.startsWith(want) || want.startsWith(k))) s = 4;
    else continue;
    if (skel(t.t) === raw) s += 3;
    if (it.dur && t.d) { const dd = Math.abs(t.d - it.dur); s += dd <= 3 ? 3 : dd <= 10 ? 1 : dd > 60 ? -4 : 0; }
    if (it.album && t.al && skel(t.al.title || '') === skel(it.album)) s += 2;
    if (pref && pref(t)) s += 1;
    if (t.al) s += 0.5;
    if (s > bs) { bs = s; best = t; }
  }
  return bs >= 4 ? best : null;
}
// it → трек или null. search — запасной путь (обычный поиск плеера), когда исполнителя нет в каталоге под этим именем
export function matchOne(it, idx, { search, pref, ok } = {}) {
  const good = (t) => !ok || ok(t);
  const tryArt = (artist, title) => {
    const arts = artist ? findArtists(idx, artist) : [];
    if (!arts.length) return undefined;
    const ts = [];
    for (const a of arts) for (const t of a.tracks) if (good(t)) ts.push(t);
    return bestOf(ts, { ...it, title }, pref);
  };
  let r = tryArt(it.artist, it.title);
  // «Название — Исполнитель» вместо «Исполнитель — Название»
  if (!r && it.artist) { const sw = tryArt(it.title, it.artist); if (sw) return sw; }
  if (r) return r;
  if (search) {
    const q = (splitArtists(it.artist)[0] || '') + ' ' + cleanTitle(it.title);
    const want = tkey(it.title);
    for (const t of search(q.trim()).slice(0, 40)) if (good(t) && tkey(t.t) === want) return t;
    // исполнитель записан совсем иначе («Splean» — «Сплин»): по одному названию, если оно длинное
    // и в каталоге оно ровно у одного исполнителя
    if (want.length >= 8) {
      const hits = search(cleanTitle(it.title)).filter((t) => good(t) && tkey(t.t) === want);
      if (hits.length && new Set(hits.map((t) => t.pa || t.an)).size === 1) return bestOf(hits, it, pref);
    }
  }
  return null;
}
// по кускам, с передышками — чтобы экран не замирал на длинных списках
export async function matchAll(items, artists, opts = {}, onProgress) {
  const idx = artistIndex(artists);
  const out = [];
  let fallbacks = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    // запасной поиск перебирает весь каталог — не больше 150 раз за импорт
    const search = opts.search && fallbacks < 150 ? (q) => { fallbacks++; return opts.search(q); } : null;
    out.push({ it, t: matchOne(it, idx, { ...opts, search }) });
    if (i % 25 === 24) { if (onProgress) onProgress(i + 1, items.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  return out;
}
