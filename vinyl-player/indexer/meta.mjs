// Тип и год альбомов из MusicBrainz — для дискографии в плеере (альбомы / EP и синглы / концертные / сборники, по годам).
// Запускает служба ПК (run.mjs --service): синхронизация — после каталога, запросы — фоном всё время. Работает так:
//   1) читает готовый каталог (base + delta) из «Vinyl · каталог» и собирает альбомы так же, как телефон: фото-пост
//      с подписью и треки после него;
//   2) спрашивает MusicBrainz по одному запросу на альбом (не чаще раза в секунду — их правило), ответы копит
//      в кеше на диске (mb-cache.json.gz рядом со скриптом) — каждый альбом спрашивается один раз;
//   3) кладёт в «Vinyl · каталог» файл вида mb: для каждого найденного альбома — ключ поста и код (тип, год).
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
    let n = tr.filter((r) => { const f = fold(firstArt(r[1])); return f && (f.includes(af) || af.includes(f)); }).length;
    if (c.count) n = c.count; // «Треков: 11» в подписи — точнее, чем то, что дошло до каталога
    if (!n) continue;
    out.push({ src, pid: p[0], artist: firstArt(artist), title: c.title, year: c.year, n });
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
let lastCall = 0, busy = 0;
async function mb(path) {
  for (let k = 0; k < 8; k++) {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    let r;
    try { r = await fetch('https://musicbrainz.org/ws/2/' + path + '&fmt=json', { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) }); }
    catch (e) { await sleep(5000 * (k + 1)); continue; }
    if (r.status === 503 || r.status === 429) { busy++; await sleep(2000 * (k + 1)); continue; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  throw new Error('MusicBrainz не отвечает');
}
const q = (s) => '"' + s.replace(/["\\]/g, ' ').trim() + '"';
// ровно одна релиз-группа с тем же артистом, названием и почти тем же числом треков — иначе 0 (не нашлось)
export function pick(sr, al) {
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
  return codeOf(g, y === 9999 ? 0 : y) || 0;
}
const ckey = (al) => fold(al.artist) + '\t' + tfold(al.title) + '\t' + al.n;

// ---------- кеш на диске: ключ → [код, день запроса] ----------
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
export async function crawl(albums, cache, { budget = stopNow } = {}) {
  const todo = albums.filter((al) => { const x = cache.get(ckey(al)); return !x || (x[0] === 0 && today() - x[1] > RETRY_MISS_DAYS); });
  todo.sort((a, b) => b.pid - a.pid);
  const seen = new Set();
  let asked = 0, hit = 0, err = 0;
  for (const al of todo) {
    if (budget()) break;
    const k = ckey(al);
    if (seen.has(k)) continue;
    seen.add(k);
    try {
      const sr = await mb('release/?limit=15&query=' + encodeURIComponent('release:' + q(al.title) + ' AND artist:' + q(al.artist)));
      const code = pick(sr, al);
      cache.set(k, [code, today()]);
      asked++; if (code) hit++;
      err = 0;
    } catch (e) { if (++err >= 5) { say('MusicBrainz: 5 ошибок подряд (' + e.message + ') — продолжу в следующий раз'); break; } }
    if (asked && asked % 25 === 0) { saveCache(cache); say('спрошено ' + asked + ', найдено ' + hit + ', осталось ~' + (todo.length - asked)); }
  }
  return { todo: todo.length, asked, hit };
}

// файл для телефона: заголовок, потом по строке на источник — {s, d: id постов разностями, k: коды}
export function encodeMeta(albums, cache) {
  const per = new Map();
  for (const al of albums) {
    const x = cache.get(ckey(al));
    if (!x || !x[0]) continue;
    if (!per.has(al.src)) per.set(al.src, []);
    per.get(al.src).push([al.pid, x[0]]);
  }
  let n = 0;
  const lines = [];
  for (const [s, list] of per) {
    list.sort((a, b) => a[0] - b[0]);
    let prev = 0;
    const d = [], k = [];
    for (const [id, c] of list) { if (id === prev) continue; d.push(id - prev); k.push(c); prev = id; n++; }
    lines.push(JSON.stringify({ s, d, k }));
  }
  return { n, buf: zlib.gzipSync(Buffer.from([JSON.stringify({ v: 1, n }), ...lines].join('\n')), { level: 9 }) };
}

function stats(albums, cache) {
  const noYear = albums.filter((a) => !a.year).length;
  let found = 0, filled = 0;
  const types = new Array(9).fill(0);
  for (const al of albums) { const x = cache.get(ckey(al)); if (x && x[0]) { found++; types[x[0] >> 8]++; if (!al.year && (x[0] & 255)) filled++; } }
  return 'альбомов ' + albums.length + ' (без года в подписи ' + noYear + '), найдено в MusicBrainz ' + found + ', из них год добавится ' + filled +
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
    if (r.asked) { saveCache(cache); say('спрошено ' + r.asked + ', найдено ' + r.hit + ', осталось ' + Math.max(0, r.todo - r.asked)); }
    if (r.todo === 0 || r.asked === 0) { if (!idle) say('все альбомы спрошены — жду новых'); idle = true; await sleep(60000); }
    else if (!gone()) await sleep(5 * 60000); // остановился на ошибках сети — передышка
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
    const { n, buf } = encodeMeta(albums, cache);
    if (!n || (old[0] && old[0].meta.n === n && old[0].meta.bytes === buf.length)) { say('файл для плеера не изменился (' + n + ' альбомов)'); return; }
    await cat.send('mb.json.gz', buf, { kind: 'mb', v: 1, n, bytes: buf.length, built: Math.floor(Date.now() / 1000) });
    await cat.drop(old);
    say('выложил файл для плеера: ' + n + ' альбомов, ' + Math.round(buf.length / 1024) + ' КБ');
  } finally { await cat.close(); }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  main().then(() => process.exit(0)).catch((e) => { console.log('мета: ошибка — ' + (e.errorMessage || e.message)); process.exit(1); });
}
