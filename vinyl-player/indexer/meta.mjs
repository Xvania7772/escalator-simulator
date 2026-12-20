// Тип и год альбомов из MusicBrainz — для дискографии в плеере (альбомы / EP и синглы / концертные / сборники, по годам).
// Запускает служба ПК (run.mjs --service): синхронизация — после каталога, запросы — фоном всё время. Работает так:
//   1) читает готовый каталог (base + delta) из «Vinyl · каталог» и собирает альбомы так же, как телефон: фото-пост
//      с подписью и треки после него;
//   2) спрашивает MusicBrainz по одному запросу на альбом (не чаще раза в секунду — их правило), ответы копит
//      в кеше на диске (mb-cache.json.gz рядом со скриптом) — каждый альбом спрашивается один раз;
//   3) кладёт в «Vinyl · каталог» файл вида mb: для каждого найденного альбома — ключ поста и код (тип, год);
//      v2: ещё порядок треков — только у альбомов, где посты выложены не в том порядке, что у релиза в MusicBrainz
//      (все треки альбома нашлись в трек-листе по названию, каждый по одному разу), и написания имён артистов
//      (только те, что совпадают с подписью альбома без учёта регистра и знаков).
// На найденный альбом — ещё один запрос (трек-лист релиза), т. е. первый проход по найденным — ещё ~столько же часов.
// Альбом принимается, только если в MusicBrainz нашёлся ровно один релиз-группа с тем же артистом, тем же названием
// и почти тем же числом треков (проверено на 93 альбомах группы: 63 найдено, ошибок не нашлось).
// В лог — только числа. В MusicBrainz уходят только артист и название альбома, без имён и ключей.
//   node meta.mjs              — синхронизация (служба запускает после каталога): список альбомов для фона + файл для плеера
//   node meta.mjs --crawl      — фон (служба держит его всё время): запросы в MusicBrainz по списку, без Telegram
//   node meta.mjs --dry FILE…  — без Telegram: собрать альбомы из файлов каталога (.json.gz) и спросить META_MINUTES минут
import zlib from 'node:zlib';
import fs from 'node:fs';
import { decode } from './index.mjs';

const UA = 'VinylCatalog/0.1 (personal music catalog)';
const CACHE = process.env.META_CACHE || 'mb-cache.json.gz';
const BUDGET_MS = parseInt(process.env.META_MINUTES || '120', 10) * 60000;
const RETRY_MISS_DAYS = 120;          // не нашлось — спросим снова не раньше чем через столько дней (MusicBrainz пополняется)
const PAUSE_FILE = process.env.ARCH_PAUSE_FILE || '';
const T0 = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toISOString().slice(11, 19) + ' мета: ' + m);
const stopNow = () => Date.now() - T0 > BUDGET_MS || (PAUSE_FILE && fs.existsSync(PAUSE_FILE));

// ---------- альбомы из каталога (как rebuildOnce в player/src/catalog.js) ----------
const SRC = [['c', ''], ['m', 'm:'], ['a', 'a:']]; // у чата (h) обложек нет; группу индексатор не проходит
const LIM = { m: 100, c: 150, a: 150 };
const NOT_ARTIST = /^(va|v a|various|various artists|сборник|разные|разные исполнители|unknown|unknown artist|неизвестен|неизвестный исполнитель|артист|исполнитель|ost|саундтрек)$/;
const low = (s) => (s || '').toLowerCase().replace(/ё/g, 'е').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const fold = (s) => low(s).replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, '');
const tfold = (s) => fold(low(s).replace(/\((feat|ft|remaster|bonus|live|demo)[^)]*\)|\[[^\]]*\]/g, '').replace(/\s[-–—]\s.*(remaster|version|mix|edit).*$/i, ''));
const cleanArt = (a) => a.replace(/^[([]\s*\d{1,3}\s*[)\]]\s*(?=\S)/, '').replace(/^\d{1,3}\s*[.)_:]\s*(?=\D)/, '').replace(/^\d{1,3}\s*[-–—]\s*(?=\D)/, '').replace(/^0\d{1,2}\s+(?=\D)/, '').trim();
// первый артист из «A feat. B», «A, B», «A & B»
const firstArt = (a) => cleanArt(a).split(/\s+(?:feat\.?|ft\.?|featuring|при участии|&|\/|\+|vs\.?|with|x)\s+|,\s*|;\s*/i)[0].trim();
function parseCaption(cap) {
  const lines = cap.split('\n').map((s) => s.trim()).filter(Boolean);
  const first = (lines[0] || '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
  let artist = '', title = first, year = '', m;
  if ((m = /^(\d{4})\s*[-–—]\s*(.+)$/.exec(first))) { year = m[1]; title = m[2]; }
  else if ((m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(first))) { artist = m[1]; title = m[2]; }
  const y = /\((\d{4})\)/.exec(title);
  if (y) { year = year || y[1]; title = title.replace(y[0], '').trim(); }
  title = title.replace(/[\s\-–—]+$/, '');
  const c = /(?:Треков|Tracks)\s*:\s*(\d+)|(\d+)\s+(?:треков|трека|tracks)\b/i.exec(cap);
  return { artist, title, year, count: c ? parseInt(c[1] || c[2], 10) : 0 };
}
// idx — {A: [[id, артист, название, …]], P: [[id, подпись]]} → [{src, pid, artist, title, year, n}]
export function albumsOf(src, idx, gone = new Set()) {
  const photos = idx.P.filter((p) => !gone.has(p[0])).sort((a, b) => a[0] - b[0]);
  const audio = idx.A.filter((r) => !gone.has(r[0])).sort((a, b) => a[0] - b[0]);
  const out = [];
  let j = 0;
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i], next = i + 1 < photos.length ? photos[i + 1][0] : Infinity;
    while (j < audio.length && audio[j][0] <= p[0]) j++;
    const tr = [];
    for (let k = j; k < audio.length && audio[k][0] < next && audio[k][0] - p[0] <= LIM[src]; k++) tr.push(audio[k]);
    if (!tr.length) continue;
    const c = parseCaption(p[1]);
    if (!c.title) continue;
    let artist = c.artist;
    if (!artist) { // подпись без артиста («2011 - Название») — самый частый исполнитель треков
      const cnt = new Map();
      for (const r of tr) { const a = firstArt(r[1]); cnt.set(a, (cnt.get(a) || 0) + 1); }
      artist = [...cnt].sort((x, y) => y[1] - x[1])[0][0];
    }
    if (!artist || NOT_ARTIST.test(low(artist).replace(/[^\p{L}\p{N}]+/gu, ' ').trim())) continue;
    const af = fold(firstArt(artist));
    if (!af) continue;
    const mine = tr.filter((r) => { const f = fold(firstArt(r[1])); return f && (f.includes(af) || af.includes(f)); });
    let n = mine.length;
    if (c.count) n = c.count; // «Треков: 11» в подписи — точнее, чем то, что дошло до каталога
    if (!n) continue;
    // треки альбома (как их соберёт телефон): [id − id обложки, название] — для порядка по трек-листу
    out.push({ src, pid: p[0], artist: firstArt(artist), title: c.title, year: c.year, n, tr: mine.map((r) => [r[0] - p[0], r[2] || '']) });
  }
  return out;
}

// ---------- MusicBrainz ----------
// код: тип << 8 | (год − 1900). Типы: 1 альбом, 2 EP, 3 сингл, 4 сборник, 5 концерт, 6 саундтрек, 7 ремиксы, 8 прочее; 0 — неизвестно
const SEC = [['Live', 5], ['Compilation', 4], ['Soundtrack', 6], ['Remix', 7], ['DJ-mix', 7], ['Demo', 8], ['Interview', 8], ['Audiobook', 8], ['Spokenword', 8], ['Audio drama', 8], ['Mixtape/Street', 8]];
const PRI = { Album: 1, EP: 2, Single: 3, Broadcast: 8, Other: 8 };
export function codeOf(g, year) {
  const sec = g['secondary-types'] || [];
  let t = PRI[g['primary-type']] || 0;
  for (const [s, v] of SEC) if (sec.includes(s)) { t = v; break; }
  const y = year >= 1901 && year <= 2155 ? year - 1900 : 0;
  return (t << 8) | y;
}
// MusicBrainz под нагрузкой отвечает 503 «сервер занят» (x-ratelimit-zone: global — общий лимит на всех, не наш бан)
// с Retry-After: 1. Замер 20.12: при запросе раз в 1,1 с проходит ~57%, после 503 следующий чаще проходит. Раньше
// после 503 ждали всё дольше (2, 4, 6… с), 8 раз — и «не отвечает»; на ПК за дни нашлось 51 альбом из ~63 тыс.
// Теперь — как просит сервер (не реже раза в 1,1 с), до 30 попыток. Причины неудач копятся для лога (только коды)
let lastCall = 0, busy = 0;
const why = new Map();
const note = (k) => why.set(k, (why.get(k) || 0) + 1);
export const whyText = () => { const t = [...why].map(([k, n]) => k + ' ×' + n).join(', '); why.clear(); return t; };
async function mb(path) {
  for (let k = 0; k < 30; k++) {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    let r;
    try { r = await fetch('https://musicbrainz.org/ws/2/' + path + '&fmt=json', { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) }); }
    catch (e) { note('сеть ' + String((e.cause && e.cause.code) || e.name || 'ошибка').replace(/[^A-Za-z_0-9]/g, '').slice(0, 30)); await sleep(3000 * Math.min(k + 1, 5)); continue; }
    if (r.status === 503 || r.status === 429) {
      busy++; note(String(r.status));
      try { await r.arrayBuffer(); } catch (e) {}
      const ra = parseFloat(r.headers.get('retry-after') || '');
      await sleep(Math.min(60, isFinite(ra) && ra > 0 ? ra : 1) * 1000 + Math.random() * 500);
      continue;
    }
    if (!r.ok) { note('HTTP ' + r.status); throw new Error('HTTP ' + r.status); }
    return r.json();
  }
  throw new Error('MusicBrainz не отвечает');
}
const q = (s) => '"' + s.replace(/["\\]/g, ' ').trim() + '"';
// ровно одна релиз-группа с тем же артистом, названием и почти тем же числом треков — иначе 0 (не нашлось).
// full — вернуть ещё релиз (для трек-листа: с тем же числом треков, самый ранний): {code, rel}
export function pick(sr, al, full = false) {
  const af = fold(al.artist), tf = tfold(al.title);
  const okArt = (r) => (r['artist-credit'] || []).some((c) => { const f = fold(c.name || (c.artist && c.artist.name)); return f && (f === af || f.includes(af) || af.includes(f)); });
  const tol = Math.max(2, Math.round(al.n * 0.2));
  const good = (sr.releases || []).filter((r) => r.score >= 80 && okArt(r) && tfold(r.title) === tf && Math.abs((r['track-count'] || 0) - al.n) <= tol);
  const rgs = new Map();
  for (const r of good) {
    const g = r['release-group'] || {};
    const y = parseInt((r.date || '').slice(0, 4), 10) || 9999;
    const x = rgs.get(g.id);
    if (x) x.y = Math.min(x.y, y); else rgs.set(g.id, { g, y });
  }
  if (rgs.size !== 1) return 0;
  const [{ g, y }] = rgs.values();
  if (al.year && y !== 9999 && y > +al.year + 1) return 0; // в MusicBrainz — позднее подписи: скорее другой релиз (перезапись)
  const code = codeOf(g, y === 9999 ? 0 : y) || 0;
  if (!full || !code) return code;
  const yr = (r) => parseInt((r.date || '').slice(0, 4), 10) || 9999;
  const best = good.slice().sort((a, b) => Math.abs((a['track-count'] || 0) - al.n) - Math.abs((b['track-count'] || 0) - al.n) || yr(a) - yr(b))[0];
  return { code, rel: best.id };
}
// трек-лист релиза (названия, свёрнутые как tfold, все диски подряд) и имя артиста, если совпадает с подписью
export function tracklist(rel, al) {
  const tl = [];
  for (const m of (rel.media || []).slice().sort((a, b) => (a.position || 0) - (b.position || 0))) for (const t of m.tracks || []) tl.push(tfold(t.title || ''));
  const af = fold(al.artist);
  let name = '';
  for (const c of rel['artist-credit'] || []) { const nm = c.artist && c.artist.name; if (nm && fold(nm) === af) { name = nm; break; } }
  return { tl, name };
}
// порядок треков по трек-листу: [смещения постов в порядке релиза] — только если все треки нашлись по одному разу
// и порядок отличается от порядка постов; иначе null
const cleanT = (t) => String(t).replace(/^\s*\d{1,3}\s*[.)_:\-–—]\s*(?=\S)/, '');
export function orderOf(al, tl) {
  if (!al.tr || al.tr.length < 2 || !Array.isArray(tl) || !tl.length) return null;
  const pos = new Map();
  tl.forEach((f, i) => pos.set(f, pos.has(f) ? -1 : i)); // одинаковые названия в релизе — не угадываем
  const got = [];
  for (const [off, title] of al.tr) { const i = pos.get(tfold(cleanT(title))); if (i === undefined || i < 0) return null; got.push([off, i]); }
  if (new Set(got.map((g) => g[1])).size !== got.length) return null;
  const sorted = got.slice().sort((a, b) => a[1] - b[1]);
  return sorted.some((g, j) => g[0] !== got[j][0]) ? sorted.map((g) => g[0]) : null;
}
export const ckey = (al) => fold(al.artist) + '\t' + tfold(al.title) + '\t' + al.n;

// ---------- кеш на диске: ключ → [код, день запроса, релиз, трек-лист, имя артиста] ----------
// релиз: id или 0 (не выбрался); трек-лист: массив или 0 (не получили). Старые записи — [код, день]: найденные
// спрашиваются ещё раз (за релизом), потом трек-лист
function loadCache() {
  try { return new Map(Object.entries(JSON.parse(zlib.gunzipSync(fs.readFileSync(CACHE)).toString('utf8')))); }
  catch (e) { return new Map(); }
}
function saveCache(c) {
  const tmp = CACHE + '.tmp';
  fs.writeFileSync(tmp, zlib.gzipSync(Buffer.from(JSON.stringify(Object.fromEntries(c)))));
  fs.renameSync(tmp, CACHE);
}
const today = () => Math.floor(Date.now() / 86400000);

// запросы в MusicBrainz, пока есть время. Сначала свежие альбомы (их чаще слушают), потом старые
const needs = (x) => !x || (x[0] === 0 && today() - x[1] > RETRY_MISS_DAYS) || (x[0] && x[2] === undefined) || (x[0] && x[2] && x[3] === undefined);
export async function crawl(albums, cache, { budget = stopNow } = {}) {
  const todo = albums.filter((al) => needs(cache.get(ckey(al))));
  todo.sort((a, b) => b.pid - a.pid);
  const seen = new Set();
  let asked = 0, hit = 0, err = 0, tls = 0, stopped = false;
  for (const al of todo) {
    if (budget()) break;
    const k = ckey(al);
    if (seen.has(k)) continue;
    seen.add(k);
    try {
      let x = cache.get(k);
      if (!x || x[2] === undefined || (x[0] === 0 && today() - x[1] > RETRY_MISS_DAYS)) {
        const sr = await mb('release/?limit=15&query=' + encodeURIComponent('release:' + q(al.title) + ' AND artist:' + q(al.artist)));
        const r = pick(sr, al, true);
        x = r ? [r.code, today(), r.rel] : [0, today()];
        cache.set(k, x);
        asked++; if (r) hit++;
      }
      if (x[0] && x[2] && x[3] === undefined && !budget()) {
        let rel = null;
        try { rel = await mb('release/' + x[2] + '?inc=artist-credits+recordings+release-groups'); } catch (e) { if (!/HTTP 404/.test(e.message)) throw e; }
        if (rel) { const { tl, name } = tracklist(rel, al); x[3] = tl; x[4] = name || 0; x[5] = (rel['release-group'] && rel['release-group'].id) || 0; tls++; } else x[3] = 0;
      }
      err = 0;
    } catch (e) { if (++err >= 5) { say('MusicBrainz: 5 ошибок подряд (' + e.message + '; ответы: ' + whyText() + ') — продолжу через минуту'); stopped = true; break; } }
    if ((asked + tls) && (asked + tls) % 25 === 0) { saveCache(cache); const w = whyText(); say('спрошено ' + asked + ', найдено ' + hit + ', трек-листов ' + tls + ', осталось ~' + (todo.length - seen.size) + (w ? ' (повторы: ' + w + ')' : '')); }
  }
  return { todo: todo.length, asked: asked + tls, hit, tls, stopped };
}

// файл для телефона: заголовок, потом по строке на источник — {s, d: id постов разностями, k: коды};
// v2: строки порядка {s, o: [[id обложки, [смещения треков в порядке релиза]]]} и {names: [написания артистов]}
export function encodeMeta(albums, cache) {
  const per = new Map(), ord = new Map(), names = new Set();
  for (const al of albums) {
    const x = cache.get(ckey(al));
    if (!x || !x[0]) continue;
    if (!per.has(al.src)) per.set(al.src, []);
    per.get(al.src).push([al.pid, x[0]]);
    const o = orderOf(al, x[3]);
    if (o) { if (!ord.has(al.src)) ord.set(al.src, []); ord.get(al.src).push([al.pid, o]); }
    if (x[4]) names.add(x[4]);
  }
  let n = 0, no = 0;
  const lines = [];
  for (const [s, list] of per) {
    list.sort((a, b) => a[0] - b[0]);
    let prev = 0;
    const d = [], k = [];
    for (const [id, c] of list) { if (id === prev) continue; d.push(id - prev); k.push(c); prev = id; n++; }
    lines.push(JSON.stringify({ s, d, k }));
  }
  for (const [s, o] of ord) { lines.push(JSON.stringify({ s, o })); no += o.length; }
  if (names.size) lines.push(JSON.stringify({ names: [...names].sort() }));
  return { n, no, nn: names.size, buf: zlib.gzipSync(Buffer.from([JSON.stringify({ v: 2, n, no, nn: names.size }), ...lines].join('\n')), { level: 9 }) };
}

// Замер «версий одного альбома»: альбомы каталога из одной группы релизов MusicBrainz, которые телефон сейчас
// НЕ склеивает (он склеивает только тот же исполнитель + то же название + совместимый год, см. mergeSameAlbums
// в player/src/catalog.js). Разный год — обычно переиздание/ремастер, разное написание — другая подпись поста.
// Нужен, чтобы решить, стоит ли делать выбор версии в плеере: если таких мало — не стоит.
const albF = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, '');
export function versions(albums, cache) {
  const by = new Map();
  let withRg = 0;
  for (const al of albums) {
    const x = cache.get(ckey(al));
    if (!x || !x[0] || !x[5]) continue;
    withRg++;
    (by.get(x[5]) || by.set(x[5], []).get(x[5])).push(al);
  }
  let groups = 0, albs = 0, byYear = 0, byName = 0;
  const ex = [];
  for (const list of by.values()) {
    if (list.length < 2) continue;
    // как на телефоне: одинаковые «исполнитель|название» с совместимым годом — уже одна карточка
    const cards = [];
    for (const al of list) {
      const k = albF(al.artist) + '|' + albF(al.title), y = String(al.year || '');
      const c = cards.find((c) => c.k === k && (!c.y || !y || c.y === y));
      if (c) { if (!c.y) c.y = y; } else cards.push({ k, y, al });
    }
    if (cards.length < 2) continue;
    groups++; albs += cards.length;
    if (new Set(cards.map((c) => c.k)).size === 1) byYear++; else byName++;
    if (ex.length < 3) ex.push(cards.map((c) => c.al.artist + ' — ' + c.al.title + (c.y ? ' (' + c.y + ')' : '')).join(' / '));
  }
  return 'версии: в одной группе релизов, но отдельными карточками — ' + groups + ' групп (' + albs + ' карточек; разный год ' + byYear + ', разное написание ' + byName + ') из ' + withRg + ' альбомов с известной группой' + (ex.length ? '; примеры: ' + ex.join('; ') : '');
}

function stats(albums, cache) {
  const noYear = albums.filter((a) => !a.year).length;
  let found = 0, filled = 0;
  const types = new Array(9).fill(0);
  let tl = 0, ord = 0, nm = 0;
  for (const al of albums) {
    const x = cache.get(ckey(al));
    if (x && x[0]) { found++; types[x[0] >> 8]++; if (!al.year && (x[0] & 255)) filled++; if (Array.isArray(x[3])) { tl++; if (orderOf(al, x[3])) ord++; } if (x[4]) nm++; }
  }
  return 'альбомов ' + albums.length + ' (без года в подписи ' + noYear + '), найдено в MusicBrainz ' + found + ', из них год добавится ' + filled +
    '; трек-листов ' + tl + ', порядок постов не тот у ' + ord + ', имён артистов ' + nm + '; ' + versions(albums, cache) +
    ' | альбомы ' + types[1] + ', EP ' + types[2] + ', синглы ' + types[3] + ', сборники ' + types[4] + ', концертные ' + types[5] + ', саундтреки ' + types[6] + ', ремиксы ' + types[7] + ', прочее ' + types[8] + ', без типа ' + types[0];
}

// список альбомов для фоновых запросов (его пишет синхронизация, читает --crawl)
const LIST = process.env.META_LIST || 'mb-albums.json.gz';
const saveList = (albums) => { fs.writeFileSync(LIST + '.tmp', zlib.gzipSync(Buffer.from(JSON.stringify(albums)))); fs.renameSync(LIST + '.tmp', LIST); };
const loadList = () => { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(LIST)).toString('utf8')); } catch (e) { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Фон: запросы в MusicBrainz всё время, пока работает служба (Telegram не нужен — параллельно с архивами).
// Список альбомов перечитывается, когда синхронизация его обновит. Служба закрылась — выходим.
async function crawlForever() {
  const parent = process.ppid;
  const gone = () => !alive(parent) || (PAUSE_FILE && fs.existsSync(PAUSE_FILE));
  let mt = 0, albums = null, idle = false;
  const cache = loadCache();
  while (!gone()) {
    try { const m = fs.statSync(LIST).mtimeMs; if (m !== mt) { mt = m; albums = loadList(); idle = false; if (albums) say(stats(albums, cache)); } } catch (e) {}
    if (!albums) { await sleep(60000); continue; }
    const r = await crawl(albums, cache, { budget: gone });
    if (r.asked) { saveCache(cache); const w = whyText(); say((w ? 'повторы MusicBrainz: ' + w + '; ' : '') + 'запросов ' + r.asked + ', найдено ' + r.hit + ', трек-листов ' + r.tls + ', осталось ~' + Math.max(0, r.todo - r.asked)); }
    if (r.todo === 0 || (r.asked === 0 && !r.stopped)) { if (!idle) say('все альбомы спрошены — жду новых'); idle = true; await sleep(60000); }
    else if (!gone()) await sleep(60000); // остановился на ошибках — передышка
  }
}

async function main() {
  if (process.argv[2] === '--crawl') return crawlForever();
  const cache = loadCache();
  if (process.argv[2] === '--dry') {
    const albums = [];
    for (const f of process.argv.slice(3)) { const idx = decode(fs.readFileSync(f)); albums.push(...albumsOf(f.includes('m-') ? 'm' : f.includes('a-') ? 'a' : 'c', idx, new Set(idx.G || []))); }
    say(stats(albums, cache));
    const r = await crawl(albums, cache);
    saveCache(cache);
    say('спрошено ' + r.asked + ' из ' + r.todo + ', найдено ' + r.hit);
    say(stats(albums, cache));
    return;
  }
  // Синхронизация (после каталога, тем же аккаунтом): свежий список альбомов для фона + файл для плеера из накопленного
  const { openCatalog } = await import('./index.mjs');
  const cat = await openCatalog();
  try {
    const all = await cat.listAll();
    const albums = [];
    for (const [src, pre] of SRC) {
      const base = all[pre + 'base'] && all[pre + 'base'][0], delta = all[pre + 'delta'] && all[pre + 'delta'][0];
      if (!base) continue;
      const b = await cat.load(base), d = delta ? await cat.load(delta) : null;
      const idx = { A: d ? b.A.concat(d.A) : b.A, P: d ? b.P.concat(d.P) : b.P };
      albums.push(...albumsOf(src, idx, new Set(d && d.G ? d.G : [])));
    }
    saveList(albums);
    say(stats(albums, cache));
    const old = all.mb || [];
    const { n, no, nn, buf } = encodeMeta(albums, cache);
    if (!n || (old[0] && old[0].meta.v === 2 && old[0].meta.n === n && old[0].meta.bytes === buf.length)) { say('файл для плеера не изменился (' + n + ' альбомов)'); return; }
    await cat.send('mb.json.gz', buf, { kind: 'mb', v: 2, n, no, nn, bytes: buf.length, built: Math.floor(Date.now() / 1000) });
    await cat.drop(old);
    say('выложил файл для плеера: ' + n + ' альбомов (порядок треков у ' + no + ', имён артистов ' + nn + '), ' + Math.round(buf.length / 1024) + ' КБ');
  } finally { await cat.close(); }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  main().then(() => process.exit(0)).catch((e) => { console.log('мета: ошибка — ' + (e.errorMessage || e.message)); process.exit(1); });
}
