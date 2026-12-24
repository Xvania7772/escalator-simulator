import { db } from './db.js';
import { norm, log, sleep, busy, store, isGone, goneIds, isPhone } from './util.js';
import { lib, onLib } from './cloud.js';
import { dzCover } from './deezer.js';
import { syncAi, dropAi } from './lyrai.js';

let B = null; // бэкенд (tg или mock)
export function setBackend(b) { B = b; }

// ---------- сырые данные ----------
// g — группа «Моя музыка», c — канал clubfanlossless, m — канал musicbox161, h — чат обсуждений clubfanlossless,
// a — закрытый канал «Vinyl · архивы» (распакованные архивы из чата; заливает бот в GitHub Actions)
// (m и h — только из каталога индексатора; в h — только lossless, без альбомов)
const SRCS = ['g', 'c', 'm', 'h', 'a'];
const raw = Object.fromEntries(SRCS.map((s) => [s, { audio: new Map(), photo: new Map() }]));
const IDX_NAME = { c: 'каталог канала', m: 'каталог MusicBox', h: 'каталог чата', a: 'каталог архивов' };
const meta = {}; // 'g:audio' -> {top,bottom,done,total}
let topicList = [];

// Альбомы по ключу. Склеенный альбом (см. mergeSameAlbums) находится и по старому ключу: любимые альбомы,
// ссылки «Поделиться», недавние поиски и обложки миксов не теряются. Перебор — только настоящие альбомы.
class AlbumMap extends Map {
  constructor() { super(); this.alias = new Map(); }
  get(k) { const a = super.get(k); return a !== undefined ? a : this.alias.size ? super.get(this.alias.get(k)) : undefined; }
  has(k) { return super.has(k) || (this.alias.size > 0 && super.has(this.alias.get(k))); }
}
// Один альбом из группы и из канала (или из двух каналов) — один альбом: совпали исполнитель и название,
// год тот же или у одного из них не указан. Треки — все из обоих (по порядку основного, недостающие — в конец).
// Основной — альбом канала (он и в «Новом»); если склеен с альбомом группы — отметка mine (виден в «Группе»).
// Старые ключи — в alt (для «♥ В любимом») и albums.alias (для поиска по ключу).
const ALB_RANK = { c: 0, m: 1, a: 2, h: 3, g: 9 };
// Трек по ключу «c123»: по таблице на источник с числовыми ключами — на 680 тыс. треков заполняется
// в разы быстрее, чем одна таблица со строковыми ключами. Нужны только get (и set при сборке).
// Для каналов таблицы нет вовсе: почти каждый ключ ведёт к самой записи, а записи и так лежат по номерам в raw —
// здесь только исключения (копия → основной трек) и скрытые. Вторая таблица на 680 тыс. ключей занимала половину
// раскладки готовой сборки при запуске и ~30 МБ памяти. Группа (маленькая, её записи перечитываются) — таблицей, как раньше
class KeyMap {
  constructor() { this.m = Object.create(null); this.no = Object.create(null); for (const s of SRCS) this.m[s] = new Map(); }
  setT(t, v) { if (t !== v || t.src === 'g') this.m[t.src].set(t.id, v); }
  hide(src, ids) { this.no[src] = new Set(ids); } // удалённые посты на момент сборки
  at(src, id) {
    const v = this.m[src].get(id);
    if (v !== undefined || src === 'g') return v;
    const r = raw[src].audio.get(id);
    if (!r || r.s > MAX_TRACK_BYTES || (this.no[src] && this.no[src].has(id))) return undefined;
    return r.key === undefined ? makeTrack(src, r) : r;
  }
  get(k) { return typeof k === 'string' && this.m[k[0]] ? this.at(k[0], +k.slice(1)) : undefined; }
  has(k) { return this.get(k) !== undefined; }
  // все ключи источника: f(трек, номер поста)
  each(src, f) {
    if (src === 'g') { this.m.g.forEach(f); return; }
    raw[src].audio.forEach((r, id) => { const v = this.at(src, id); if (v !== undefined) f(v, id); });
  }
}
const albFold = (s) => norm(s).replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, '');
function mergeSameAlbums(albums, alArr) {
  const by = new Map();
  for (const al of albums.values()) {
    if (al.nt) continue; // подписи без названия («Альбом») не сравниваем
    const fa = albFold(al.artist), ft = albFold(al.title);
    if (!fa || !ft) continue;
    const k = fa + '|' + ft;
    (by.get(k) || by.set(k, []).get(k)).push(al);
  }
  let n = 0;
  for (const list of by.values()) {
    if (list.length < 2) continue;
    // основной первым: канал раньше группы, потом больше треков, потом раньше выложен
    list.sort((a, b) => (ALB_RANK[a.src] ?? 5) - (ALB_RANK[b.src] ?? 5) || b.tracks.length - a.tracks.length || a.pid - b.pid);
    const groups = []; // разные годы — разные издания: в одну кучу только совместимые
    for (const al of list) {
      const y = String(al.year || '');
      const g = groups.find((x) => !x.y || !y || x.y === y);
      if (g) { g.items.push(al); if (!g.y) g.y = y; } else groups.push({ y, items: [al] });
    }
    for (const { items } of groups) {
      if (items.length < 2) continue;
      const keep = items[0];
      // одна песня — по номеру основного трека (у своих файлов альбома объекты разные); файл из группы важнее:
      // его ты переслал и лайкал
      const at = new Map(keep.ix.map((p, i) => [p, i]));
      for (const o of items.slice(1)) {
        // альбом добавляли в группу в два приёма (остановили посередине): раньше выложенная половина идёт первой
        if (keep.src === 'g' && o.src === 'g' && o.pid < keep.pid && !o.ix.some((p) => at.has(p))) {
          keep.tracks.unshift(...o.tracks); keep.ix.unshift(...o.ix); at.clear(); keep.ix.forEach((p, i) => at.set(p, i));
        } else o.tracks.forEach((t, i) => {
          const p = o.ix[i], j = at.get(p);
          if (j === undefined) { at.set(p, keep.tracks.length); keep.tracks.push(t); keep.ix.push(p); }
          else if (t.src === 'g' && keep.tracks[j].src !== 'g') keep.tracks[j] = t;
        });
        for (const i of o.ix) if (alArr[i] === o) alArr[i] = keep;
        for (const g of o.genres) if (!keep.genres.some((x) => x.toLowerCase() === g.toLowerCase())) keep.genres.push(g);
        if (!keep.year && o.year) keep.year = o.year;
        if (!keep.rt && o.rt) keep.rt = o.rt;
        if (o.src === 'g' || o.mine) keep.mine = true;
        (keep.alt || (keep.alt = [])).push(o.key, ...(o.alt || []));
        albums.delete(o.key);
        albums.alias.set(o.key, keep.key);
        n++;
      }
    }
  }
  if (n !== lastMerged) { lastMerged = n; if (n) log('одинаковых альбомов склеено: ' + n); }
}
let lastMerged = 0;

export const C = {
  tracks: [], byKey: new KeyMap(), artists: new Map(), alias: new Map(), albums: new AlbumMap(), genres: new Map(),
  topics: [], favTopic: null, version: 0,
  full: false, // каталог дочитан с диска целиком (до этого главная показывает заглушки, чтобы не прыгала)
  status: { g: '', c: '', stage: '' },
};
const listeners = new Set();
export function onCatalog(fn) { listeners.add(fn); }
function emit() { C.version++; listeners.forEach((f) => { try { f(); } catch (e) { log('ui: ' + e.message); } }); }

const FMT = 2; // формат индекса: проход по истории
export async function loadLocal(onQuick) {
  if ((await db.get('kv', 'fmt')) !== FMT) {
    await db.clear('pages');
    await db.put('kv', 'fmt', FMT);
    log('формат индекса обновлён — индексирую заново');
  }
  const pages = await db.all('pages');
  const pgSig = pagesSig(pages);
  for (const p of pages) for (const r of p.recs) raw[p.src][p.kind].set(r.id, r);
  for (const k of ['g:hist', 'c:hist', 'a:hist']) meta[k] = (await db.get('kv', 'meta:' + k)) || { top: 0, bottom: 0, done: false, total: 0, seen: 0 };
  topicList = (await db.get('kv', 'topics')) || [];
  cidx = (await db.get('kv', 'cidx')) || null;
  await loadAM();
  if (cidx) {
    // сначала группа и снимок (очередь, недавнее, миксы) — чтобы было что показать и что играть,
    // пока читается и собирается каталог канала (на iPhone это 4–5 с)
    await injectSnap();
    await rebuild();
    if (onQuick) try { onQuick(); } catch (e) { log('ui: ' + e.message); }
    idxLoading = loadIndexFromDisk();
    await idxLoading;
    dropStubs();
  }
  let ready = false;
  if (cidx) try { ready = await bcLoad(pgSig); } catch (e) { log('готовая сборка: не прочиталась (' + e.message + ')'); }
  if (!ready) await rebuild();
  C.full = true; emit();
  heavyLater();
  log('индекс из памяти: группа ' + raw.g.audio.size + ', канал ' + raw.c.audio.size + ', MusicBox ' + raw.m.audio.size + ', чат ' + raw.h.audio.size + ', архивы ' + raw.a.audio.size + ' треков');
}

// ---------- тип и год альбомов из MusicBrainz (файл mb в «Vinyl · каталог», его делает ПК: vinyl-player/indexer/meta.mjs) ----------
// Хранится одной записью kv `amet` ({id, bytes}, ~0,3 МБ), в памяти — по источнику отсортированные id постов-обложек
// (Int32Array) и коды (Uint16Array: тип << 8 | год − 1900). ~70 тыс. альбомов ≈ 0,4 МБ ОЗУ
let AM = null, amId = 0;
export const RT_NAME = ['', '', 'EP', 'Сингл', 'Сборник', 'Концерт', 'Саундтрек', 'Ремиксы', ''];
function amGet(src, id) {
  const x = AM && AM[src];
  if (!x) return 0;
  let lo = 0, hi = x.ids.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1, v = x.ids[mid]; if (v === id) return x.k[mid]; if (v < id) lo = mid + 1; else hi = mid - 1; }
  return 0;
}
// Версия 2 добавляет: порядок треков (альбомы, где он по MusicBrainz не такой, как посты: {s, o: [[id обложки, [id трека − id обложки…]]]})
// и написания имён артистов ({names: […]}) — применяются, только если имя совпадает с артистом каталога без учёта регистра/знаков
export function amParse(text) {
  const out = {};
  const lines = text.split('\n');
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const L = JSON.parse(lines[i]);
    if (L.names) { out.names = L.names; continue; }
    if (L.o) { const m = new Map(); for (const [pid, offs] of L.o) m.set(pid, offs); (out.ord || (out.ord = {}))[L.s] = m; continue; }
    const { s, d, k } = L;
    const ids = new Int32Array(d.length);
    let v = 0;
    for (let j = 0; j < d.length; j++) ids[j] = v += d[j];
    out[s] = { ids, k: Uint16Array.from(k) };
  }
  return out;
}
const gunzipText = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
async function loadAM() {
  if (typeof DecompressionStream === 'undefined') return;
  try { const x = await db.get('kv', 'amet'); if (x && x.bytes) { AM = amParse(await gunzipText(x.bytes)); amId = x.id; } }
  catch (e) { log('альбомы MusicBrainz: ' + e.message); }
}
// true — пришёл новый файл (каталог надо пересобрать)
// порядок треков альбома по MusicBrainz: id поста трека → место (или null)
function amOrd(src, pid) {
  const o = AM && AM.ord && AM.ord[src] && AM.ord[src].get(pid);
  return o ? new Map(o.map((off, i) => [pid + off, i])) : null;
}
async function syncAM(files) {
  const f = files.filter((x) => x.kind === 'mb' && (x.v === 1 || x.v === 2)).sort((a, b) => b.id - a.id)[0];
  if (!f || f.id === amId || !B.catalogDownload) return false;
  try {
    const bytes = await B.catalogDownload(f.id, () => {});
    AM = amParse(await gunzipText(bytes));
    amId = f.id;
    await db.put('kv', 'amet', { id: f.id, bytes });
    dirty = true;
    log('альбомы MusicBrainz: ' + (f.n || 0) + ' (' + Math.round(bytes.length / 1024) + ' КБ)');
    return true;
  } catch (e) { log('альбомы MusicBrainz: ' + (e.errorMessage || e.message)); return false; }
}

// ---------- готовый каталог всего канала (его собирает индексатор и кладёт в «Vinyl · каталог») ----------
// В памяти телефона храним сжатые файлы (base — весь канал, delta — новое), при запуске читаем их потоком.
// Источников три, у каждого свои файлы: clubfanlossless — base/delta (как было), musicbox161 — m:base/m:delta,
// чат обсуждений — h:base/h:delta.
const IDX = [['c', ''], ['m', 'm:'], ['h', 'h:'], ['a', 'a:']];
const SLOTS = IDX.flatMap(([src, pre]) => ['base', 'delta'].map((k) => ({ src, name: pre + k })));
let cidx = null;            // {base: {id, top, built, nA}, delta: {...}, 'm:base': {...}, 'm:delta': {...}} — какие файлы уже скачаны
let idxLoading = null;
const hasC = () => !!(cidx && (cidx.base || cidx.delta)); // есть каталог clubfanlossless
// верх готового каталога источника (pre: '' — clubfanlossless, 'a:' — архивы…)
const srcTop = (pre) => Math.max((cidx && cidx[pre + 'base'] && cidx[pre + 'base'].top) || 0, (cidx && cidx[pre + 'delta'] && cidx[pre + 'delta'].top) || 0);
const idxTop = () => Math.max((cidx && cidx.base && cidx.base.top) || 0, (cidx && cidx.delta && cidx.delta.top) || 0);
async function parseIndex(blob, src, name) {
  const t0 = performance.now();
  const rd = blob.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', head = null, nA = 0, nP = 0, n = 0, nG = 0;
  const A = raw[src].audio, P = raw[src].photo;
  const pre = A.size < 20000 ? new Set(A.keys()) : A; let lastId = -1; // см. parseFast
  const row = (line) => { if (line) rec(JSON.parse(line)); };
  const rec = (r) => {
    if (!head) {
      head = r;
      // посты, удалённые из канала (индексатор их проверяет) — выкидываем из уже прочитанного
      if (Array.isArray(r.G)) for (const id of r.G) { if (A.delete(id)) nG++; if (P.delete(id)) nG++; }
      if (nG) dirty = true;
      return;
    }
    if (r.length === 2) { if (!P.has(r[0]) || (stubKeys.size && stubKeys.delete('p' + src + r[0]))) { P.set(r[0], { id: r[0], cap: r[1], tp: 0 }); nP++; } return; }
    if (pre.has(r[0]) || (pre !== A && r[0] <= lastId && A.has(r[0]))) { if (stubKeys.size && stubKeys.delete(src + r[0])) fillStub(A.get(r[0]), r); return; }
    if (r[0] > lastId) lastId = r[0];
    // сразу со всеми полями трека: объект не перестраивается при сборке (быстрее и меньше памяти)
    const ai = artInfo(r[1]);
    // tn: 0 — «как в нижнем регистре»: считается лениво (tnOf), при запуске не нужно
    A.set(r[0], { id: r[0], a: ai.a, t: r[2], d: r[3], s: r[4], tp: 0, th: !!r[5], dt: r[6],
      key: src + r[0], src, tn: r[7] === 0 ? undefined : r[7], _ft: undefined, ai, an: ai.an, arn: ai.arn, ars: ai.ars, pa: ai.ars[0], al: null, tps: null });
    nA++; dirty = true;
  };
  for (;;) {
    const { value, done } = await rd.read();
    if (value) {
      const lines = (rest + value).split('\n');
      rest = lines.pop();
      // строки разбираем пачкой — один JSON.parse на кусок вместо сотен тысяч мелких (заметно быстрее на телефоне)
      let i = 0;
      while (!head && i < lines.length) row(lines[i++]);
      if (i < lines.length) {
        const part = i ? lines.slice(i) : lines;
        let arr = null;
        try { arr = JSON.parse('[' + part.filter(Boolean).join(',') + ']'); } catch (e) { arr = null; }
        if (arr) for (const r of arr) rec(r); else for (const l of part) row(l); // битая строка — по одной, как раньше
      }
      if ((n += lines.length) > 20000) { n = 0; await yieldNow(); } // даём интерфейсу дышать
    }
    if (done) break;
  }
  row(rest);
  log(IDX_NAME[src] + ': прочитано ' + nA + ' треков, ' + nP + ' фото' + (nG ? ', убрано удалённых ' + nG : '') + ' за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с');
  if (name && head && cidx && cidx[name] && nA > 2000) { fastQ.push({ name, id: cidx[name].id }); heavyLater(); }
  return head;
}
// ---------- быстрый формат файла каталога (fmt 3) ----------
// Файл от индексатора — gzip со строками JSON: на iPhone ~2 с на 680 тыс. треков (распаковка, текст, JSON, объекты).
// Телефон один раз (когда без дела) перекладывает его в столбцы: числа — типизированные массивы, строки — одна
// строка через \0, исполнитель — номер в списке (их в ~10–35 раз меньше, чем треков). Сжато на тестовом каталоге ~8 МБ вместо ~14 (на настоящем вышло 15,5 МБ — смотрим, из чего).
// Хранится в той же записи kv `cidx:<имя>`: {fmt: 3, head, lens, nA, nP, blob}. На компьютере читается в ~2 раза быстрее, на iPhone 1,9–2,3 → 1,7 с.
const FAST_V = 3;
const fastQ = [];
// Тяжёлые записи (быстрый формат, готовая сборка) — строго по одной и только в покое: плеер на виду, 5 с без касаний и
// 20 с после возврата в приложение. Раньше обе стартовали разом через 5 с после возврата из фона, поверх потока новой
// песни, — на iPhone плеер в этот момент закрылся (лог 22.12, 01:26). На время записи в localStorage `heavy` лежит
// пометка; осталась после запуска — телефон закрыл плеер во время неё: до новой версии её больше не делаем (запуск чуть дольше, зато без сбоя).
const HV = 'heavy';
let heavyT = null, heavyBusy = false, shownAt = 0;
const heavyOf = () => { try { return JSON.parse(localStorage.getItem(HV)) || {}; } catch (e) { return {}; } };
const heavySet = (o) => { try { if (Object.keys(o).length) localStorage.setItem(HV, JSON.stringify(o)); else localStorage.removeItem(HV); } catch (e) {} };
{
  const o = heavyOf(), v = String((typeof window !== 'undefined' && window.APP_VER) || '');
  if (o.v !== v) heavySet({});
  else if (o.now) { log('⚠ прошлый запуск оборвался во время записи: ' + o.now + ' (раз: ' + (((o.bad || {})[o.now] || 0) + 1) + ')'); heavySet({ v, bad: { ...o.bad, [o.now]: ((o.bad || {})[o.now] || 0) + 1 } }); }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) shownAt = Date.now(); });
async function heavyRun(what, f) {
  const o = heavyOf(), v = String(window.APP_VER || '');
  if (((o.bad || {})[what] || 0) >= 1) return;
  heavySet({ ...o, v, now: what });
  try { await f(); } catch (e) { log(what + ': не записалось (' + e.message + ')'); }
  const o2 = heavyOf(), bad = { ...o2.bad }; delete bad[what];
  heavySet(Object.keys(bad).length ? { v, bad } : {});
}
function heavyLater(ms = 5000) {
  if (heavyBusy || typeof CompressionStream === 'undefined' || (!fastQ.length && !bstash)) return;
  clearTimeout(heavyT);
  const due = Date.now() + ms;
  heavyT = setTimeout(async () => {
    heavyT = null;
    lateWake(due);
    const now = Date.now();
    if (!C.full || building || stubKeys.size || document.hidden || busy.loading || now - touchedAt < 5000 || now - shownAt < 20000) { heavyLater(4000); return; }
    heavyBusy = true;
    try {
      if (bstash && bstash.tracks !== C.tracks) bstash = null;
      if (bstash) { const S = bstash; await heavyRun('готовая сборка', bcSave); if (bstash === S && !building) bstash = null; }
      else if (fastQ.length) { const x = fastQ.shift(); await heavyRun('быстрый формат ' + x.name, () => fastSave(x)); }
    } finally { heavyBusy = false; }
    heavyLater(4000);
  }, ms);
}
function packInWorker(blob) {
  return new Promise((res, rej) => {
    const W = new Worker('catw.js?v=' + (window.APP_VER || '')), end = (f, v) => { clearTimeout(tm); W.terminate(); f(v); };
    const tm = setTimeout(() => end(rej, new Error('дольше минуты')), 60000);
    W.onmessage = (e) => (e.data.ok ? end(res, e.data.ok) : end(rej, new Error(e.data.err)));
    W.onerror = (e) => end(rej, new Error(e.message || 'поток не запустился'));
    W.postMessage(blob);
  });
}
async function fastSave({ name, id }) {
  const mine = () => cidx && cidx[name] && cidx[name].id === id;
  if (!mine()) return;
  const was = await db.get('kv', 'cidx:' + name);
  if (!was || was.fmt) return;
  const t0 = performance.now(), r = await packInWorker(was);
  if (!mine()) return; // пока писали, пришёл новый файл
  await db.put('kv', 'cidx:' + name, { fmt: FAST_V, ...r });
  const mb = (v) => (v / 1048576).toFixed(1);
  log('каталог: ' + name + ' переложен в быстрый формат (' + mb(r.blob.size) + ' МБ, было ' + mb(was.size || 0) + ') за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с');
}
async function parseFast(x, src) {
  const t0 = performance.now();
  const buf = await new Response(x.blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const t1 = performance.now();
  const L = x.lens; let o = 0;
  const take = (Cl, i) => { const a = new Cl(buf, o, L[i] / Cl.BYTES_PER_ELEMENT); o += L[i]; return a; };
  const S = take(Float64Array, 0), I = take(Int32Array, 1), AI2 = take(Int32Array, 2), D = take(Int32Array, 3), DT = take(Int32Array, 4), TI = take(Int32Array, 5), PI = take(Int32Array, 6), TH = take(Uint8Array, 7);
  const [sa, stt, stn, sp] = new TextDecoder().decode(new Uint8Array(buf, o)).split('\u0001');
  const ARTS = x.nA ? sa.split('\0') : [], TT = x.nA ? stt.split('\0') : [], TN = TI.length ? stn.split('\0') : [], PC = x.nP ? sp.split('\0') : [];
  const head = JSON.parse(x.head);
  const t2 = performance.now(); let tw = 0;
  const A = raw[src].audio, P = raw[src].photo;
  let nA = 0, nP = 0, nG = 0;
  if (Array.isArray(head.G)) for (const id of head.G) { if (A.delete(id)) nG++; if (P.delete(id)) nG++; }
  if (nG) dirty = true;
  for (let j = 0; j < PI.length; j++) {
    const id = PI[j];
    if (!P.has(id) || (stubKeys.size && stubKeys.delete('p' + src + id))) { P.set(id, { id, cap: PC[j], tp: 0 }); nP++; }
  }
  const AIs = new Array(ARTS.length);
  // что уже было до этого файла (снимок, новые посты) — маленьким списком: искать каждый из 680 тыс. в растущей
  // таблице вдвое дольше. Внутри файла номера идут по порядку, без повторов — на случай повтора проверяем соседний
  const pre = A.size < 20000 ? new Set(A.keys()) : A; let lastId = -1;
  for (let i = 0, k = 0; i < I.length; i++) {
    const id = I[i];
    let tn;
    if (k < TI.length && TI[k] === i) tn = TN[k++];
    if (pre.has(id) || (pre !== A && id <= lastId && A.has(id))) {
      if (stubKeys.size && stubKeys.delete(src + id)) fillStub(A.get(id), [id, ARTS[AI2[i]], TT[i], D[i], S[i], TH[i], DT[i], tn === undefined ? 0 : tn]);
      continue;
    }
    if (id > lastId) lastId = id;
    const ai = AIs[AI2[i]] || (AIs[AI2[i]] = artInfo(ARTS[AI2[i]]));
    A.set(id, { id, a: ai.a, t: TT[i], d: D[i], s: S[i], tp: 0, th: !!TH[i], dt: DT[i],
      key: src + id, src, tn, _ft: undefined, ai, an: ai.an, arn: ai.arn, ars: ai.ars, pa: ai.ars[0], al: null, tps: null });
    nA++;
    if ((i & 32767) === 32767) { const w = performance.now(); await yieldNow(); tw += performance.now() - w; }
  }
  if (nA) dirty = true;
  const t3 = performance.now(), sec = (v) => (v / 1000).toFixed(2), mb = (v) => (v / 1048576).toFixed(1);
  log(IDX_NAME[src] + ': прочитано ' + nA + ' треков, ' + nP + ' фото' + (nG ? ', убрано удалённых ' + nG : '') + ' за ' + ((t3 - t0) / 1000).toFixed(1) + ' с (быстрый формат' + (nA > 50000 ? ': распаковка ' + sec(t1 - t0) + ', текст ' + sec(t2 - t1) + ', треки ' + sec(t3 - t2 - tw) + ', паузы ' + sec(tw) + ' с; файл ' + mb(x.blob.size) + ' МБ, без сжатия ' + mb(buf.byteLength) + ': числа ' + mb(o) + ', исполнители ' + mb(sa.length) + ', названия ' + mb(stt.length) + ', tn ' + mb(stn.length) + ', подписи ' + mb(sp.length) + ' М символов' : '') + ')');
  return head;
}
// ---------- снимок для быстрого старта ----------
// Мини-плеер (что играло), «Недавно играло», миксы на главной ждали, пока прочитается и соберётся весь каталог.
// Теперь записи этих треков (не больше SNAP_MAX) и фото их альбомов лежат отдельно и кладутся в каталог
// до чтения файлов канала. Файл канала потом записывает точные данные в те же объекты (их уже держит очередь),
// а чего в нём не нашлось — убирается.
const SNAP_MAX = 400;
const stubKeys = new Set(); // 'c123' — трек из снимка, 'pc120' — фото из снимка; ещё не подтверждены файлом канала
let snapKeys = null, snapSig = '';
export function setSnapKeys(fn) { snapKeys = fn; }
async function injectSnap() {
  const s = await db.get('kv', 'snap');
  if (!s || s.v !== 1) return;
  for (const [src, id, cap] of s.P || []) {
    const P = raw[src] && raw[src].photo;
    if (P && !P.has(id)) { P.set(id, { id, cap, tp: 0 }); stubKeys.add('p' + src + id); }
  }
  for (const [src, id, a, t, d, sz, th, dt, tn] of s.T || []) {
    const A = raw[src] && raw[src].audio;
    if (!A || A.has(id)) continue;
    const ai = artInfo(a);
    A.set(id, { id, a: ai.a, t, d, s: sz, tp: 0, th: !!th, dt, key: src + id, src, tn: tn == null ? t.toLowerCase() : tn, _ft: undefined, ai, an: ai.an, arn: ai.arn, ars: ai.ars, pa: ai.ars[0], al: null, tps: null });
    stubKeys.add(src + id);
  }
  if (stubKeys.size) dirty = true;
}
function fillStub(o, r) {
  const ai = artInfo(r[1]);
  o.a = ai.a; o.t = r[2]; o.d = r[3]; o.s = r[4]; o.th = !!r[5]; o.dt = r[6]; o.tn = r[7] === 0 ? undefined : r[7]; o._ft = undefined;
  o.ai = ai; o.an = ai.an; o.arn = ai.arn; o.ars = ai.ars; o.pa = ai.ars[0];
  dirty = true;
}
function dropStubs() {
  if (!stubKeys.size) return;
  for (const k of stubKeys) {
    if (k[0] === 'p') raw[k[1]].photo.delete(+k.slice(2));
    else raw[k[0]].audio.delete(+k.slice(1));
  }
  log('снимок: ' + stubKeys.size + ' записей нет в каталоге — убраны');
  stubKeys.clear(); dirty = true;
}
export async function saveSnap() {
  if (!C.full || !snapKeys || !cidx || stubKeys.size) return;
  let keys;
  try { keys = snapKeys(); } catch (e) { return; }
  const T = [], P = [], seenP = new Set(), seen = new Set();
  for (const k of keys) {
    if (T.length >= SNAP_MAX) break;
    const t = C.byKey.get(k);
    if (!t || t.src === 'g' || seen.has(t)) continue; // группа читается с диска сразу и так
    seen.add(t);
    T.push([t.src, t.id, t.a, t.t, t.d, t.s, t.th ? 1 : 0, t.dt, tnOf(t)]);
    const al = t.al;
    if (al && al.src === t.src && al.pid && !seenP.has(al.key)) {
      const p = raw[al.src].photo.get(al.pid);
      if (p) { seenP.add(al.key); P.push([al.src, p.id, p.cap]); }
    }
  }
  const sig = T.map((x) => x[0] + x[1]).join(',');
  if (sig === snapSig) return;
  snapSig = sig;
  await db.put('kv', 'snap', { v: 1, T, P });
}
async function loadIndexFromDisk() {
  try {
    for (const { src, name } of SLOTS) {
      if (!cidx[name]) continue;
      const blob = await db.get('kv', 'cidx:' + name);
      if (blob && blob.fmt === FAST_V) await parseFast(blob, src);
      else if (blob) await parseIndex(blob, src, name); else { delete cidx[name]; }
    }
    applyIndexMeta();
  } catch (e) { log('каталог канала: не прочитался (' + e.message + ')'); }
}
function applyIndexMeta() {
  if (!hasC()) return;
  const M = meta['c:hist'];
  M.top = Math.max(M.top || 0, idxTop());
  M.done = true;
}
// Недокачанный файл каталога: куски по 512 КБ лежат в kv `cdl:<номер>`, `cdl` — какой это файл. Закрыли плеер на 46% —
// следующий запуск продолжит. Хранится один файл; скачался, или вышел новый — куски удаляются
const partStore = {
  async load(sig) {
    if ((await db.get('kv', 'cdl')) !== sig) { await partStore.clear(); await db.put('kv', 'cdl', sig); return []; }
    const out = [];
    for (const k of await db.keys('kv')) if (/^cdl:\d+$/.test(k)) { const b = await db.get('kv', k); if (b && b.length) out.push([+k.slice(4), b]); }
    if (out.length) log('каталог канала: продолжаю с места обрыва, уже есть ' + (out.reduce((s, x) => s + x[1].length, 0) / 1048576).toFixed(1) + ' МБ');
    return out;
  },
  save: (i, b) => db.put('kv', 'cdl:' + i, new Uint8Array(b)),
  async clear() { for (const k of await db.keys('kv')) if (/^cdl(:\d+)?$/.test(k)) await db.del('kv', k); },
};
// обрыв связи не должен откладывать каталог до следующего запуска: куски уже на диске, пробуем ещё
async function getCatalogFile(f, onProgress) {
  const parts = f.bytes > 2097152 ? partStore : null;
  for (let a = 1; ; a++) {
    try { return await B.catalogDownload(f.id, onProgress, parts); }
    catch (e) {
      if (a >= 6) throw e;
      log('каталог канала: ' + (e.errorMessage || e.message) + ' — продолжу через ' + a * 5 + ' с');
      await sleep(a * 5000);
    }
  }
}
// скачиваем новые файлы каталога, если индексатор их обновил. true — каталог канала есть
async function syncChannelIndex() {
  if (typeof DecompressionStream === 'undefined' || typeof TextDecoderStream === 'undefined') { log('каталог канала: телефон не умеет распаковывать — индексирую по-старому'); return false; }
  if (!B.catalogFiles) return false;
  await idxLoading;
  let files;
  try { files = await B.catalogFiles(); } catch (e) { log('каталог канала: ' + (e.errorMessage || e.message)); return !!cidx; }
  if (!files) return hasC(); // нет канала «Vinyl · каталог» — индексатор ещё не запускался
  const pick = (k) => files.filter((f) => f.kind === k && f.v === 2).sort((a, b) => b.id - a.id)[0] || null;
  const had = hasC(); // каталог уже был — свежие файлы обычно delta с десятками треков, пересборка не срочная
  const fresh = [];
  for (const [src, pre] of IDX) {
    // каналы независимы: нет файлов одного — второй всё равно обновляется
    const want = { base: pick(pre + 'base'), delta: pick(pre + 'delta') };
    if (!want.base) { log(IDX_NAME[src] + ': готового файла (base v2) пока нет'); continue; }
    for (const k of ['base', 'delta']) {
      const name = pre + k, f = want[k], have = cidx && cidx[name];
      if (!f) { if (have) { delete cidx[name]; await db.put('kv', 'cidx', cidx); await db.del('kv', 'cidx:' + name); } continue; }
      if (have && have.id === f.id) continue;
      const mb = (f.bytes / 1048576).toFixed(1);
      setStage('каталог канала: скачиваю ' + mb + ' МБ…');
      const t0 = Date.now();
      const bytes = await getCatalogFile(f, (got, total) => setStage('каталог канала: ' + Math.round((got / Math.max(1, total)) * 100) + '% из ' + mb + ' МБ'));
      const blob = new Blob([bytes]);
      await partStore.clear(); // сначала освобождаем место: файл целиком уже в памяти
      await db.put('kv', 'cidx:' + name, blob);
      cidx = { ...(cidx || {}), [name]: { id: f.id, top: f.top, built: f.built, nA: f.nA, bytes: bytes.length } };
      await db.put('kv', 'cidx', cidx);
      log('каталог канала: ' + name + ' ' + mb + ' МБ за ' + Math.round((Date.now() - t0) / 1000) + ' с');
      fresh.push([blob, src, name]);
    }
  }
  const amNew = await syncAM(files);
  syncAi(files, B.catalogDownload); // тексты от ПК — в фоне, каталог их не ждёт
  if (!fresh.length) { if (amNew) rebuildLater(); return hasC(); }
  setStage('каталог канала: разбираю…');
  for (const [b, src, name] of fresh) await parseIndex(b, src, name);
  if (fresh.some(([, src]) => src === 'c')) {
    applyIndexMeta();
    await db.put('kv', 'meta:c:hist', meta['c:hist']);
    await dropOldChannelPages();
  }
  if (fresh.some(([, src]) => src === 'a')) await dropOldChannelPages('a', srcTop('a:'));
  C.status.stage = '';
  if (dirty) { if (had) rebuildLater(); else await rebuild(); }
  return hasC();
}
// раньше телефон сам листал канал и хранил страницы — с готовым каталогом они не нужны (кроме самого нового)
async function dropOldChannelPages(src = 'c', top = idxTop()) {
  const pages = await db.all('pages');
  if (!pages.some((p) => p.src === src)) return;
  await db.clear('pages');
  for (const p of pages) {
    if (p.src !== src) { await db.add('pages', p); continue; }
    const recs = p.recs.filter((r) => r.id > top);
    if (recs.length) await db.add('pages', { ...p, recs });
  }
  log('каталог канала: старые страницы удалены');
}

// Строка «что сейчас делаю» меняется часто (проценты загрузки): перерисовываем только её, а не весь экран —
// иначе главная мигает обложками на каждый процент
const stageListeners = new Set();
export function onStage(fn) { stageListeners.add(fn); }
export function setStage(text) {
  const was = C.status.stage;
  C.status.stage = text; C.background = true;
  if (!was !== !text) emit(); // строка появилась или исчезла — меняется высота шапки, тут уже весь экран
  else stageListeners.forEach((f) => { try { f(text); } catch (e) {} });
}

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
    if (audio.length || photo.length) dirty = true;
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
      // без паузы десяток страниц подряд (архивы: 895 новых треков) — и Telegram ответил FLOOD на запрос
      // трека, нажатого через несколько секунд (лог 21.12). Новое не срочное
      await sleep(600);
    }
    M.top = maxId;
    await save(A, Ph);
    if (A.length) log((src === 'g' ? 'группа' : src === 'a' ? 'архивы' : 'канал') + ': новых треков ' + A.length);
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
let dirty = true; // сырые данные менялись с последней сборки
let staleBuild = false; // каталог разложен по готовой сборке, а данные с тех пор пополнились — дособрать, когда плеер без дела
let syncing = false;
export async function sync(wait = false) { // wait — дождаться идущей сверки и пройти ещё раз (только что добавили музыку)
  while (wait && syncing) await sleep(300);
  if (syncing) return;
  syncing = true;
  try {
    const t = await B.topics();
    if (t.length) { if (JSON.stringify(t) !== JSON.stringify(topicList)) dirty = true; topicList = t; await db.put('kv', 'topics', t); }
    const tg0 = Date.now();
    setStage(meta['g:hist'].done ? 'проверяю новое в группе…' : 'загружаю группу…');
    await syncHist('g', (src, M) => {
      setStage('группа: ' + raw.g.audio.size + ' треков (' + Math.min(99, Math.round((M.seen / Math.max(1, M.total)) * 100)) + '%)');
      if (!document.hidden && Date.now() - lastRebuild > 1500) rebuild(true);
    });
    log('группа проиндексирована за ' + Math.round((Date.now() - tg0) / 1000) + ' с');
    C.status.stage = '';
    // скрытый экран: пересборка — потом (rebuildLater ждёт возврата). В фоне iOS её не выдерживает и закрывает плеер
    if (dirty) { if (document.hidden) rebuildLater(); else await rebuild(); }
    log('группа: ' + raw.g.audio.size + ' треков, ' + C.albums.size + ' альбомов');
    const t0 = Date.now();
    if (await syncChannelIndex()) C.status.c = '';
    await syncHist('c', (src, M) => {
      C.status.c = Math.min(99, Math.round((M.seen / Math.min(CHANNEL_CAP, Math.max(1, M.total))) * 100)) + '% (' + raw.c.audio.size + ' треков)';
      if (M.seen % 2000 < 100) log('канал: ' + C.status.c + ', ' + Math.round((Date.now() - t0) / 1000) + ' с');
      if (!document.hidden && Date.now() - lastRebuild > (raw.c.audio.size < 3000 ? 10000 : 30000)) rebuild(true);
    });
    C.status.c = '';
    if (dirty) { if (hasC() || document.hidden) rebuildLater(); else await rebuild(); }
    log('канал: ' + raw.c.audio.size + ' треков, ' + C.albums.size + ' альбомов (' + Math.round((Date.now() - t0) / 1000) + ' с)');
    await syncNewOnly('a', 'a:');
  } catch (e) {
    C.status.stage = '';
    log('индексация прервана: ' + (e.errorMessage || e.message) + ' — продолжу при следующем запуске');
    if (document.hidden) rebuildLater(); else rebuild();
  } finally { syncing = false; }
}
// ---------- тема «Разобрать» ----------
// Сюда пересылают музыку, плеер раскладывает её по остальным темам (addmusic.js). Разобранное в каталоге видно только
// на новом месте (inboxDone), сама тема среди тем группы не показывается
export const INBOX = 'Разобрать';
export const inboxTopic = () => topicList.find((t) => /^разобрать/i.test(t.title.trim())) || null;
export const isInbox = (k) => { const tp = inboxTopic(), r = tp && k[0] === 'g' ? raw.g.audio.get(+k.slice(1)) : null; return !!r && r.tp === tp.id; };
// тема по имени исполнителя («Эпидемия», «Король И Шут»)
export const topicByName = (a) => { const f = foldArt(a); return (f && topicList.find((t) => t !== inboxTopic() && foldArt(t.title) === f)) || null; };
// темы одного исполнителя: Map(id темы → его свёрнутое имя). Название — имя артиста из каталога, и его песни там есть
export function soloTopics() {
  const out = new Map();
  for (const tp of C.topics) {
    if (tp === C.favTopic || tp.id === 1) continue;
    const f = foldArt(tp.title), hit = f ? tp.tracks.filter((t) => artFolds(t.a).some((x) => x === f)).length : 0;
    if (hit && (hit >= 3 || hit >= tp.tracks.length / 2)) out.set(tp.id, f);
  }
  return out;
}
// Песни из «Разобрать», попавшие в тему чужого исполнителя: [{topic, artist, items: [{id, src}], photos}]; src — пост-оригинал
export function misplaced() {
  const ib = inboxTopic(), solo = soloTopics();
  if (!ib || !solo.size) return [];
  const orig = new Map(), out = new Map();
  for (const r of raw.g.audio.values()) if (r.tp === ib.id && !isGone('g' + r.id)) orig.set(twin(r), r.id);
  const ph = [...raw.g.photo.values()].filter((p) => solo.has(p.tp) && !isGone('g' + p.id));
  for (const r of raw.g.audio.values()) {
    const f = solo.get(r.tp), src = f && orig.get(twin(r));
    if (!src || src > r.id || isGone('g' + r.id) || artFolds(r.a).some((x) => x.includes(f) || f.includes(x))) continue;
    const k = r.tp + '|' + foldArt(splitArtists(r.a)[0]), g = out.get(k) || out.set(k, { topic: topicList.find((t) => t.id === r.tp), artist: splitArtists(r.a)[0], items: [], photos: [] }).get(k);
    g.items.push({ id: r.id, src });
  }
  // обложки, которые выложил плеер: та же тема, подпись с тем же исполнителем и «Треков: N»
  for (const g of out.values()) for (const p of ph) { const c = parseCaption('g', p.cap), at = g.items.some((x) => x.id > p.id && x.id - p.id <= 60); if (at && p.tp === g.topic.id && /\nТреков: \d+$/.test(p.cap) && foldArt(c.artist) === foldArt(g.artist)) g.photos.push(p.id); }
  return [...out.values()];
}
const twin = (r) => r.s + '|' + r.t;
function inboxDone() { // посты «Разобрать», у которых уже есть копия в другой теме: [[пост, копия]]
  const tp = inboxTopic(), out = [];
  if (!tp) return out;
  const mine = [], have = new Map();
  for (const r of raw.g.audio.values()) if (r.tp === tp.id) mine.push(r); else if (!isGone('g' + r.id)) have.set(twin(r), r);
  for (const r of mine) { const c = have.get(twin(r)); if (c) out.push([r, c]); }
  return out;
}
// ещё не разобранное, по порядку: [{r, photo: {id, cap} | null}]; after — последний разобранный пост
export function inboxNew(after) {
  const tp = inboxTopic();
  if (!tp) return [];
  const done = new Set(inboxDone().map((x) => x[0].id)), ph = [...raw.g.photo.values()].filter((p) => p.tp === tp.id).sort((a, b) => a.id - b.id);
  return [...raw.g.audio.values()].filter((r) => r.tp === tp.id && r.id > after && !done.has(r.id) && !isGone('g' + r.id)).sort((a, b) => a.id - b.id)
    .map((r) => { const p = ph.filter((x) => x.id < r.id).pop(); return { r, photo: p && r.id - p.id <= 60 ? { id: p.id, ...parseCaption('g', p.cap) } : null }; });
}
export async function syncTopics() { const t = await B.topics(); if (t.length) { if (JSON.stringify(t) !== JSON.stringify(topicList)) dirty = true; topicList = t; await db.put('kv', 'topics', t); } }
// Только новое в группе, без остальных каналов: один короткий запрос. false — идёт полная сверка
export async function syncGroup(withTopics) { // withTopics — нажали кнопку: темы тоже, и дождаться идущей сверки
  for (let k = 0; withTopics && syncing && k < 200; k++) await sleep(300);
  if (syncing || !meta['g:hist'].done) return false;
  syncing = true;
  try {
    if (withTopics) await syncTopics();
    await syncHist('g', null);
  } finally { syncing = false; }
  if (dirty) rebuildLater();
  return true;
}
// Есть ли такой файл в группе (для «Добавить музыку»): тот же размер и название — тот же файл; или та же песня того же
// исполнителя с той же длительностью (±2 с) в том же альбоме; у песни без альбома — где угодно в группе
let ghN = -1, ghV = -1, ghM = null;
export function groupHas(tag, size) {
  if (ghN !== raw.g.audio.size || ghV !== C.version) {
    ghM = new Map(); ghN = raw.g.audio.size; ghV = C.version;
    const ib = inboxTopic();
    for (const r of raw.g.audio.values()) { if (ib && r.tp === ib.id) continue; const k = norm(r.t); (ghM.get(k) || ghM.set(k, []).get(k)).push(r); }
  }
  const a = foldArt(tag.a || ''), al = albFold(tag.al || '');
  return (ghM.get(norm(tag.t || '')) || []).some((r) => {
    if (isGone('g' + r.id)) return false;
    if (r.s === size) return true;
    const b = foldArt(r.a || '');
    return !!a && !!b && (a.includes(b) || b.includes(a)) && Math.abs((r.d || 0) - (tag.d || 0)) <= 2 && (!al || !!(r.al && albFold(r.al.title) === al));
  });
}
// Новые посты «Vinyl · архивы» телефон дочитывает сам — поверх готового каталога, только то, что новее его верха
// (индексатор на сервере может долго не запускаться). Без готового каталога архивов не листаем.
async function syncNewOnly(src, pre) {
  const M = meta[src + ':hist'];
  const top = srcTop(pre);
  if (!top && !M.top) return;
  if (top > (M.top || 0)) M.top = top;
  M.done = true;
  try { await syncHist(src, null); } catch (e) { log(IDX_NAME[src] + ': новое не дочитано (' + (e.errorMessage || e.message) + ')'); }
  if (dirty) rebuildLater();
}
// Новые посты каналов (обычно десятки треков) не срочные, а полная пересборка каталога — секунды работы
// телефона: раньше она шла сразу после запуска и тормозила всё остальное (старт трека, прокрутку).
// Теперь — когда плеер на виду, его полминуты не трогают и трек не грузится (или при следующем запуске:
// новые посты уже на диске и попадут в первую сборку)
let lateT = null, touchedAt = 0;
const T_START = Date.now();
// возврат в приложение — тоже «трогают»: сразу после него идут переподключение и ▶, пересборка им мешала
// (лог: пересборка началась через 0.1 с после возврата и шла 7 с вместо 3)
if (typeof document !== 'undefined') for (const ev of ['pointerdown', 'touchstart', 'scroll', 'keydown', 'visibilitychange']) document.addEventListener(ev, () => { touchedAt = Date.now(); }, { capture: true, passive: true });
const lateWake = (due) => { if (Date.now() - due > 5000) touchedAt = Date.now(); };
// Своё, из группы, — другое дело: человек только что переслал песни и ищет их на экране. Раньше они ждали тех же полминуты
// покоя, и за полчаса так и не появились (телефон всё время в руках, плеер открывали на минуту). Для них — 4 с покоя
// и 8 с после запуска. Сколько треков группы ещё не на экране:
export function groupBehind() {
  let n = 0;
  for (const id of raw.g.audio.keys()) if (C.byKey.get('g' + id) === undefined && !isGone('g' + id)) n++;
  return n;
}
export async function catchUp() { if (C.full && groupBehind()) await rebuild(); }
function rebuildLater() {
  if (lateT || building) return;
  let due = Date.now() + 10000; // первый срок с запасом
  const tick = () => {
    lateT = null;
    if ((!dirty && !staleBuild) || building) return;
    const now = Date.now();
    // iOS замораживает таймеры в фоне: при возврате таймер срабатывает раньше visibilitychange
    // (лог: дособорка за 0.4 с до «развернули»). Сработал сильно позже срока — значит, только что развернули
    lateWake(due);
    const mine = groupBehind();
    if (document.hidden || busy.loading || now - touchedAt < (mine ? 4000 : 30000) || now - T_START < (mine ? 8000 : 60000)) { const w = mine ? 2500 : 10000; due = now + w; lateT = setTimeout(tick, w); return; }
    log(mine ? 'добавляю в каталог новое из группы: ' + mine : 'добавляю в каталог новые посты (плеер без дела)');
    rebuild(!mine); // своё — сразу и на открытом экране (фоновая сборка обновляет только главную)
  };
  lateT = setTimeout(tick, groupBehind() ? 2500 : 10000);
}
// канал целиком не индексируется — поиск по нему всегда дополняется сервером
export function channelComplete() { return false; }
function channelIndexed() { const M = meta['c:hist'] || {}; return !!(hasC() || M.done || (M.seen || 0) >= CHANNEL_CAP); }
export const catalogBytes = () => SLOTS.reduce((s, { name }) => s + ((cidx && cidx[name] && cidx[name].bytes) || 0), 0);
export const catalogBuilt = () => (cidx ? Math.max((cidx.base && cidx.base.built) || 0, (cidx.delta && cidx.delta.built) || 0) : 0);
export function indexStats() {
  const M = meta['c:hist'] || {};
  return {
    g: raw.g.audio.size, c: raw.c.audio.size, m: raw.m.audio.size, h: raw.h.audio.size, a: raw.a.audio.size, aNew: C.tracks.reduce((n, t) => n + (t.src === 'a'), 0), hNew: C.tracks.reduce((n, t) => n + (t.src === 'h'), 0), cPct: M.total ? Math.round(((M.seen || 0) / M.total) * 100) : 0,
    cDone: channelIndexed(), cSeen: (meta['c:hist'] || {}).seen || 0, cTotal: (meta['c:hist'] || {}).total || 0, albums: C.albums.size, artists: C.artists.size,
  };
}
export async function resetIndex() {
  await db.clear('pages');
  cidx = null; await db.del('kv', 'cidx'); for (const { name } of SLOTS) await db.del('kv', 'cidx:' + name);
  await partStore.clear();
  AM = null; amId = 0; await db.del('kv', 'amet'); await dropAi();
  bcSig = ''; await db.del('kv', 'bcache');
  for (const k of Object.keys(meta)) { meta[k] = { top: 0, bottom: 0, done: false, total: 0, seen: 0 }; await db.put('kv', 'meta:' + k, meta[k]); }
  for (const s of Object.keys(raw)) { raw[s].audio.clear(); raw[s].photo.clear(); }
  await rebuild();
}

// ---------- построение каталога ----------
// «A, B feat. C» → [A, B, C]. По «&» не делим: «Simon & Garfunkel» — одна группа
const SPLIT = /\s*[,;]\s*|\s+(?:feat\.?|ft\.?|featuring|x|×)\s+/i;
export function splitArtists(a) {
  const parts = (a || '').split(SPLIT).map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts : [a || ''];
}
// «A & B», «A / B», «A vs B», «A with B», «A + B» делим, только если хоть один из них есть в каталоге сам по себе:
// «Nagart & Хелависа» → Nagart + Хелависа, а «Simon & Garfunkel» остаётся группой
const AMP = /\s+(?:&|\/|\+|vs\.?|with)\s+/i;
// гость в названии: «Песня (feat. X)», «Песня [ft. X]», «Песня (при участии X)»
const FEAT_T = /[([]\s*(?:feat\.?|ft\.?|featuring|при уч\.|при участии|с участием)\s+([^)\]]+)[)\]]/i;
const NOT_ARTIST = /^(va|v a|various|various artists|сборник|разные|разные исполнители|unknown|unknown artist|неизвестен|неизвестный исполнитель|артист|исполнитель)$/;
const cleanName = (n) => n.trim().replace(/[\s.,;:]+$/, '').replace(/^[\s.,;:]+/, '');
export const artistByKey = (k) => C.artists.get(k) || C.artists.get(C.alias.get(k)) || null;
// Исполнитель трека для показа: одно написание на весь каталог («Король И Шут» в посте → «Король и Шут», как у артиста).
// Только если отличается регистром/знаками; «A feat. B» и псевдонимы — как в посте
export function artName(t) {
  if (!t || !t.ars || t.ars.length !== 1) return t ? t.a : '';
  const ar = artistByKey(t.pa);
  return ar && ar.name !== t.a && foldArt(ar.name) === foldArt(t.a) ? ar.name : t.a;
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
  const c = /(?:Треков|Tracks)\s*:\s*(\d+)|(\d+)\s+(?:треков|трека|tracks)\b/i.exec(cap);
  const count = c ? parseInt(c[1] || c[2], 10) : 0;
  return { artist, title, year, genres, count };
}

// Память: в канале сотни тысяч треков, поэтому
//  — сырая запись и есть трек (второй объект на трек не создаём, при пересборке он переиспользуется);
//  — всё, что зависит только от исполнителя (нормализованное имя, список соавторов), — одна общая копия
//    на исполнителя (artInfo), а не своя у каждого трека.
const AI = new Map();
// Мусор в теге исполнителя: номер трека — «01. Britney Spears», «01 The Prodigy», «01.Intro», «(01) Fortadelis»,
// «02 -Natasha Marsh», «3) Кино»; кавычки и скобки вокруг имени — «Трио Линник», «(Echo)».
// «3 Doors Down», «12 Stones», «50 Cent» не трогаем: номер без ноль-префикса и без знака после — часть имени
export function cleanArtist(raw) {
  let s = raw.trim();
  s = s.replace(/^[([]\s*\d{1,3}\s*[)\]]\s*(?=\S)/, '')
    .replace(/^\d{1,3}\s*[.)_:]\s*(?=\D)/, '')
    .replace(/^\d{1,3}\s*[-–—]\s*(?=\D)/, '')
    .replace(/^0\d{1,2}\s+(?=\D)/, '');
  for (let i = 0; i < 2; i++) { const m = /^[«"“„'(\[]\s*(.+?)\s*[»"”'’)\]]$/.exec(s); if (m) s = m[1]; }
  return s.trim() || raw;
}
function artInfo(raw) {
  let x = AI.get(raw);
  if (!x) {
    const a = cleanArtist(raw);
    const arn = splitArtists(a);
    x = { a, an: norm(a), arn, ars: arn.map(norm), a1: undefined, f: undefined };
    AI.set(raw, x);
  }
  return x;
}
// исполнитель для сравнения с альбомом: «U.D.O» = «UDO», «The Prodigy» = «Prodigy»; у трека — все его исполнители
const foldArt = (x) => norm(x).replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, '');
function artFolds(a) {
  const ri = artInfo(a);
  return ri.a1 !== undefined ? ri.a1 : (ri.a1 = splitArtists(ri.a).flatMap((x) => x.split(AMP)).map(foldArt).filter(Boolean));
}
// нормализованное название считаем лениво (и в фоне после сборки) — на 670 тыс. треков это секунды
export const tnOf = (t) => (t.tn !== undefined ? t.tn : (t.tn = norm(t.t)));
const ftOf = (t) => (t._ft !== undefined ? t._ft : (t._ft = foldNorm(tnOf(t))));
// Заранее, понемногу (≤20 мс за раз), считаем латиницу для названий — чтобы поиск транслитом не ждал
let warmT = null, warmDone = false;
const warmCbs = [];
export const onWarm = (f) => warmCbs.push(f);
function warmUp() {
  clearTimeout(warmT);
  warmDone = false;
  let i = 0;
  const list = C.tracks;
  const step = () => {
    if (list !== C.tracks) return;
    const t0 = performance.now();
    while (i < list.length) {
      ftOf(list[i++]);
      if ((i & 255) === 0 && performance.now() - t0 > 20) break;
    }
    if (i < list.length) { warmT = setTimeout(step, 15); return; }
    warmDone = true;
    if (list.length > 50000) log('поиск транслитом готов');
    warmCbs.forEach((f) => { try { f(); } catch (e) { log('ui: ' + e.message); } });
  };
  warmT = setTimeout(step, 800);
}
// альбом по фото-обложке, как его видит подпись (до склейки и правок сборки)
function albumBase(src, p, pc) {
  const mc = amGet(src, p.id); // тип и год из MusicBrainz (файл mb от ПК); год из подписи важнее
  return { key: src + p.id, src, pid: p.id, artist: pc.artist, title: pc.title || 'Альбом', year: pc.year || (mc & 255 ? String(1900 + (mc & 255)) : ''), rt: mc >> 8, genres: pc.genres, tracks: [], ix: [], an: norm(pc.artist), tn: norm(pc.title || 'Альбом'), max: pc.count, taken: 0, nt: !pc.title };
}
// Сырые записи сами становятся треками. Поля, которые зависят от сборки (al, tps, ars/arn/pa),
// новая сборка не трогает до самого конца: собирается кусками, а экран тем временем показывает старый каталог.
function makeTrack(src, r) {
  if (r.key === undefined) {
    const ai = artInfo(r.a);
    r.key = src + r.id; r.src = src; r.a = ai.a; r.tn = undefined; r._ft = undefined;
    r.ai = ai; r.an = ai.an; r.arn = ai.arn; r.ars = ai.ars; r.pa = ai.ars[0]; r.al = null; r.tps = null;
  }
  return r;
}

// Сборка большого каталога (сотни тысяч треков) занимает секунды — делаем её кусками,
// чтобы интерфейс не замирал. Одновременно идёт только одна сборка; просьба во время сборки — ещё один круг после.
let building = null, again = false, againBg = false;
export function rebuild(background = false) {
  if (building) { again = true; againBg = background; return building; }
  building = (async () => {
    try {
      let bg = background;
      for (;;) {
        again = false;
        await rebuildOnce(bg);
        if (!again) break;
        bg = againBg;
      }
    } catch (e) { dirty = true; log('ОШИБКА сборки каталога: ' + e.message); } // dirty — чтобы следующая попытка собрала заново
    finally { building = null; }
  })();
  return building;
}
// кусок работы между паузами: на iPhone каждая пауза стоит ~7 мс, при 30 мс их было ~150 (1 с ожидания)
const SLICE_MS = 50;
// Пауза, чтобы интерфейс не замирал. Через MessageChannel, а не setTimeout(0): таймеры iOS под нагрузкой
// (и в режиме энергосбережения) откладывает, и сотни пауз сборки превращаются в секунды ожидания.
const mch = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
const yWait = [];
if (mch) mch.port1.onmessage = () => { const f = yWait.shift(); if (f) f(); };
const yieldNow = () => new Promise((r) => { if (mch) { yWait.push(r); mch.port2.postMessage(0); } else setTimeout(r, 0); });
// трек целиком скачивается в память (и ещё раз копируется в Blob): больше этого iPhone выгружает плеер
export const MAX_TRACK_BYTES = 400 * 1048576;
let lastBig = -1, lastOrd = -1;
async function rebuildOnce(background) {
  lastRebuild = Date.now();
  dirty = false; staleBuild = false; // данные, пришедшие во время сборки, снова поставят dirty
  let sliceT = performance.now(), nOps = 0;
  // для лога: сколько сборка считала, а сколько ждала в паузах (и по этапам)
  const T0 = performance.now(); let yN = 0, yMs = 0; const ph = [];
  const mark = (n) => { const w = performance.now() - T0 - yMs; ph.push(n + ' ' + ((w - (ph.w || 0)) / 1000).toFixed(1)); ph.w = w; };
  const pause = async () => { if (performance.now() - sliceT > SLICE_MS) { const a = performance.now(); await yieldNow(); sliceT = performance.now(); yN++; yMs += sliceT - a; } };
  const tracks = [], byKey = new KeyMap(), artists = new Map(), albums = new AlbumMap(), genres = new Map();
  // новые значения полей трека — по номеру трека в tracks (записываются в сами треки в конце)
  const alArr = [], tpsArr = [];
  const ghosts = []; // [альбом, место в нём, удалённый трек] — см. ниже
  const owns = []; // [свой файл альбома, номер основного трека] — см. own ниже
  // нормализованное название -> номер трека или [номера] (массив — только при совпадении названий)
  const dupIdx = new Map();
  const dk = tnOf;
  // Одна запись — один трек: тот же исполнитель и название, длительность ±3 с (разные рипы одного альбома).
  // Но перезапись песни на новом альбоме бывает на 2–3 с другой («Адель» на «Человек Загадка» 2026 — 4:26,
  // на «Письмо из Трансильвании» — 4:29): если треки из альбомов с разными названиями, отличаются на 2 с и больше
  // и файлы разного размера — это разные записи, каждый альбом играет свою. Сборник с той же записью (±1 с)
  // и тот же файл в двух местах (размер совпал) — по-прежнему один трек
  const albF = (al) => (al._f !== undefined ? al._f : (al._f = al.nt ? '' : albFold(al.title)));
  const otherRec = (i, t, al) => {
    const pa = alArr[i];
    if (!al || !pa || pa === al) return false;
    const x = tracks[i];
    if (x.s === t.s || Math.abs(x.d - t.d) <= 1) return false;
    const a = albF(al), b = albF(pa);
    return !!a && !!b && a !== b;
  };
  const same = (i, t, al) => { const x = tracks[i]; return x.an === t.an && Math.abs(x.d - t.d) <= 3 && !otherRec(i, t, al); };
  const findDup = (t, al) => {
    const v = dupIdx.get(dk(t));
    if (v === undefined) return -1;
    if (!Array.isArray(v)) return same(v, t, al) ? v : -1;
    for (const i of v) if (same(i, t, al)) return i;
    return -1;
  };
  const addDup = (t, i) => { const k = dk(t), v = dupIdx.get(k); if (v === undefined) dupIdx.set(k, i); else if (Array.isArray(v)) v.push(i); else dupIdx.set(k, [v, i]); };
  let nBig = 0;
  // порядок важен: при совпадении трека основным остаётся первый (группа, clubfanlossless, musicbox161, чат)
  for (const src of SRCS) {
    // удалённые из канала посты (плеер узнал, когда не смог их скачать) в каталог не берём
    let gone = goneIds(src);
    byKey.hide(src, gone);
    const moved = src === 'g' ? inboxDone() : [];
    if (moved.length) gone = new Set([...gone, ...moved.map((x) => x[0].id)]);
    const photos = [...raw[src].photo.values()].filter((p) => !gone.has(p.id)).sort((a, b) => a.id - b.id);
    await pause();
    // огромные файлы каналов (WAV/hi-res по 0,5–1 ГБ) iPhone не удержит в памяти — их не показываем
    const audio = [];
    for (const r of raw[src].audio.values()) {
      if (src !== 'g' && r.s > MAX_TRACK_BYTES && !(gone.size && gone.has(r.id))) { nBig++; continue; }
      audio.push(r);
    }
    audio.sort((a, b) => a.id - b.id);
    await pause();
    const LIM = src === 'g' ? 60 : src === 'm' ? 100 : 150;
    let j = -1;
    for (const r of audio) {
      if ((++nOps & 1023) === 0) await pause();
      while (j + 1 < photos.length && photos[j + 1].id < r.id) j++;
      let al = null;
      const p = j >= 0 ? photos[j] : null;
      if (p && r.id - p.id <= LIM && (p.tp || 0) === (r.tp || 0)) {
        const key = p._k || (p._k = src + p.id);
        al = albums.get(key);
        if (!al) {
          al = albumBase(src, p, p._pc2 || (p._pc2 = parseCaption(src, p.cap)));
          al.om = amOrd(src, p.id); al.po = al.om ? [] : null; // порядок по MusicBrainz — см. ниже
          albums.set(key, al);
        }
        // в канале после обложки могут идти чужие треки: оставляем в альбоме только треки его артиста.
        // Подходит, если артист альбома — любой из исполнителей трека: «Фиги & План Ломоносова»,
        // «Балу feat. КняZz» — тоже треки альбома «План Ломоносова» / «КняZz».
        // Подпись без «Артист - Альбом» (одни хэштеги) — артиста узнаём после: см. «loose» ниже
        // В группе тоже: после альбома в ту же тему пересылают синглы других артистов («Любимое») —
        // без проверки они попадали в последний альбом темы (до 60 сообщений после фото)
        if (al.an && !/^(va|various)/.test(al.an)) {
          const tas = artFolds(r.a);
          const aa = al.a1 !== undefined ? al.a1 : (al.a1 = foldArt(splitArtists(al.artist)[0].split(AMP)[0]));
          if (aa && tas.length && !tas.some((ta) => ta.includes(aa) || aa.includes(ta))) al = null;
        } else if (src !== 'g' && !al.an) al.loose = true;
        // «Треков: 9» в подписи — альбом забирает ровно столько треков; синглы, выложенные следом, — уже не его
        if (al) { if (al.max && al.taken >= al.max) al = null; else al.taken++; }
      }
      const t = makeTrack(src, r);
      // удалённый пост в каталог не берём, но его место в альбоме держим: та же песня из другого поста
      // (или другого источника) встанет туда после всех источников — альбом не теряет песню
      if (gone.size && gone.has(r.id)) {
        if (al) { ghosts.push([al, al.tracks.length, t]); al.tracks.push(null); al.ix.push(-1); if (al.om) al.po.push(al.om.has(r.id) ? al.om.get(r.id) : -1); }
        continue;
      }
      let pi = findDup(t, al);
      // own — в альбоме лежит другой файл той же песни, а основной трек из другого альбома (или без альбома):
      // альбом играет СВОЙ файл (перезапись «Брат» на «Человек Загадка» — не запись с «Письма из Трансильвании»),
      // а в поиске и у артиста остаётся одна строка — основной трек. Тот же файл (размер совпал) — основной
      let own = false;
      if (pi < 0) {
        pi = tracks.length;
        addDup(t, pi);
        tracks.push(t);
        byKey.setT(t, t);
      } else {
        const x = tracks[pi], pa = alArr[pi];
        own = !!al && pa !== al && x.s !== t.s && !(pa && albF(pa) && albF(pa) === albF(al));
        byKey.setT(t, own ? t : x); // ссылка на обычную копию ведёт к основному треку, на свой файл альбома — к нему
      }
      const prim = tracks[pi];
      if (own) {
        t._al = al; t._tps = r.tp && src === 'g' ? new Set([r.tp]) : null; // лайк из «Любимого» — на тот файл, что переслан
        owns.push([t, pi]);
      } else if (r.tp && src === 'g') (tpsArr[pi] || (tpsArr[pi] = new Set())).add(r.tp);
      if (al && !al.ix.includes(pi)) {
        if (!own && !alArr[pi]) alArr[pi] = al;
        al.tracks.push(own ? t : prim); al.ix.push(pi);
        if (al.om) al.po.push(al.om.has(r.id) ? al.om.get(r.id) : -1);
      }
    }
  }
  // ♥ и очередь помнят пост из «Разобрать» — ведём к тому же треку на новом месте
  for (const [r, c] of inboxDone()) { const v = byKey.get('g' + c.id); if (v && r.key) byKey.setT(r, v); }
  // места удалённых постов в альбомах: живая копия той же песни (с проверкой перезаписей, как в findDup) или ничего
  if (ghosts.length) {
    const hit = new Set();
    for (const [al, i, t] of ghosts) {
      hit.add(al);
      const pi = findDup(t, al);
      if (pi >= 0 && !al.ix.includes(pi)) { al.tracks[i] = tracks[pi]; al.ix[i] = pi; if (!alArr[pi]) alArr[pi] = al; }
    }
    for (const al of hit) {
      const k = [];
      al.tracks.forEach((t, i) => { if (t) k.push(i); });
      if (k.length !== al.tracks.length) { al.ix = k.map((i) => al.ix[i]); al.tracks = k.map((i) => al.tracks[i]); if (al.po) al.po = k.map((i) => al.po[i]); }
    }
  }
  // Порядок треков по MusicBrainz (файл mb от ПК): посты альбома выложены не по порядку — треки, у которых место
  // известно, переставляются между собой на своих же местах; остальные остаются где были
  let nOrd = 0;
  for (const al of albums.values()) {
    if (!al.om) continue;
    const slots = [];
    al.po.forEach((v, i) => { if (v >= 0) slots.push(i); });
    const want = slots.slice().sort((a, b) => al.po[a] - al.po[b]);
    if (want.some((v, j) => v !== slots[j])) {
      const tr = want.map((i) => al.tracks[i]), ix = want.map((i) => al.ix[i]);
      slots.forEach((i, j) => { al.tracks[i] = tr[j]; al.ix[i] = ix[j]; });
      nOrd++;
    }
    al.om = null; al.po = null;
  }
  if (nOrd !== lastOrd) { lastOrd = nOrd; if (nOrd) log('порядок треков по MusicBrainz: исправлен в ' + nOrd + ' альбомах'); }
  mark('треки');
  if (nBig !== lastBig) { lastBig = nBig; if (nBig) log('скрыто огромных файлов (больше ' + (MAX_TRACK_BYTES / 1048576) + ' МБ): ' + nBig); }
  // Альбом канала без артиста в подписи забирал всё подряд до следующей обложки (Noisia в «#TrashMetal»):
  // его артист — самый частый исполнитель среди его треков, чужие треки остаются без альбома
  for (const al of albums.values()) {
    if (!al.loose || al.tracks.length < 2) continue;
    if ((++nOps & 255) === 0) await pause();
    const cnt = new Map();
    for (const t of al.tracks) for (const f of artFolds(t.a)) cnt.set(f, (cnt.get(f) || 0) + 1);
    let best = '', bn = 0;
    for (const [f, n] of cnt) if (n > bn) { best = f; bn = n; }
    if (!best) continue;
    const keep = [], ix = [];
    al.tracks.forEach((t, i) => {
      if (artFolds(t.a).some((f) => f.includes(best) || best.includes(f))) { keep.push(t); ix.push(al.ix[i]); }
      else { if (alArr[al.ix[i]] === al) alArr[al.ix[i]] = null; if (t._al === al) t._al = null; }
    });
    al.tracks = keep; al.ix = ix;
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
  }
  await pause();
  mergeSameAlbums(albums, alArr);
  // свой файл альбома, чей альбом склеен с другим, — к оставшемуся альбому
  for (const al of albums.values()) for (const t of al.tracks) if (t._al && t._al !== al) t._al = al;
  for (const [c] of owns) if (c._al && albums.get(c._al.key) !== c._al) c._al = albums.get(c._al.key) || null;
  genresOf(albums, genres);
  // ---------- артисты ----------
  // 1) кто встречается сам по себе (без соавторов) — по ним решаем, делить ли «A & B»
  const solo = new Set();
  const baseKey = (k) => k.replace(/^the /, '');
  const seenAi = new Set();
  for (const t of tracks) {
    if ((++nOps & 1023) === 0) await pause();
    if (seenAi.has(t.ai)) continue;
    seenAi.add(t.ai);
    if (t.ai.arn.length === 1 && !AMP.test(t.ai.arn[0])) { const k = t.ai.ars[0]; solo.add(k); solo.add(baseKey(k)); }
  }
  await pause();
  const partsOf = (n) => {
    // «Nancy Sinatra - Bang Bang» в теге исполнителя: артист — левая часть, если он есть в каталоге сам по себе
    const dash = /^(.+?)\s+[-–—]\s+.+$/.exec(n);
    if (dash && solo.has(baseKey(norm(dash[1])))) n = dash[1];
    const sub = n.split(AMP).map(cleanName).filter(Boolean);
    return sub.length > 1 && sub.some((x) => solo.has(baseKey(norm(x)))) ? sub : [cleanName(n)];
  };
  // 2) все исполнители трека: из тега + гости из названия; «Various Artists» артистом не считаем
  const cnt = new Map();
  const knOf = (names) => {
    const ks = [], ns = [];
    for (const n of names) { const k = norm(n); if (!k || NOT_ARTIST.test(k) || !/\p{L}/u.test(k) || ks.includes(k)) continue; ks.push(k); ns.push(n); }
    return { ks, ns };
  };
  const knCache = new Map(); // исполнитель -> {ks, ns}: у треков без гостей в названии — общий
  const kns = new Array(tracks.length);
  for (let i = 0; i < tracks.length; i++) {
    if ((++nOps & 1023) === 0) await pause();
    const t = tracks[i];
    const fm = FEAT_T.exec(t.t || '');
    let kn;
    if (!fm) { kn = knCache.get(t.ai); if (!kn) { kn = knOf(t.ai.arn.flatMap(partsOf)); knCache.set(t.ai, kn); } }
    else kn = knOf([...t.ai.arn.flatMap(partsOf), ...splitArtists(fm[1]).flatMap(partsOf)]);
    kns[i] = kn;
    kn.ks.forEach((k) => cnt.set(k, (cnt.get(k) || 0) + 1));
  }
  // 3) одно имя разными написаниями — один артист: «The Prodigy» = «Prodigy», «U.D.O» = «UDO»,
  //    «Blackmore's Night» = «Blackmores night», «U96» = «U 96» (ключ — у кого больше треков)
  const alias = new Map();
  const byFold = new Map();
  for (const k of cnt.keys()) {
    const f = k.replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, '');
    if (f.length < 2) continue;
    const top = byFold.get(f);
    if (top === undefined) { byFold.set(f, k); continue; }
    const [win, lose] = cnt.get(k) > cnt.get(top) ? [k, top] : [top, k];
    byFold.set(f, win);
    alias.set(lose, win);
  }
  for (const [k, v] of alias) { let w = v; while (alias.has(w)) w = alias.get(w); alias.set(k, w); }
  const canon = (k) => alias.get(k) || k;
  const forms = new Map(); // артист -> {написание: [сольно, всего]}
  const canonCache = new Map(); // {ks, ns} -> канонический {ks, ns} (тоже общий)
  const arsOf = new Array(tracks.length);
  for (let ti = 0; ti < tracks.length; ti++) {
    if ((++nOps & 1023) === 0) await pause();
    const t = tracks[ti], kn = kns[ti];
    let c = canonCache.get(kn);
    if (!c) {
      const ks = [], ns = [];
      kn.ks.forEach((k, i) => { k = canon(k); if (!ks.includes(k)) { ks.push(k); ns.push(kn.ns[i]); } });
      c = { ks, ns };
      canonCache.set(kn, c);
    }
    kns[ti] = null;
    const ks = c.ks, ns = c.ns;
    arsOf[ti] = ks.length ? c : null;
    ks.forEach((k, i) => {
      let ar = artists.get(k);
      if (!ar) { ar = { an: k, name: ns[i], tracks: [], albums: [], mine: 0, solo: 0, main: false }; artists.set(k, ar); }
      ar.tracks.push(t);
      if (t.src === 'g') ar.mine++;
      if (ks.length === 1) ar.solo++;
      const f = forms.get(k) || forms.set(k, new Map()).get(k);
      const c = f.get(ns[i]) || [0, 0];
      c[1]++; if (ks.length === 1) c[0]++;
      f.set(ns[i], c);
    });
  }
  await pause();
  // имя артиста — самое частое написание в сольных треках
  for (const [k, f] of forms) {
    if ((++nOps & 255) === 0) await pause();
    const best = [...f.entries()].sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1])[0];
    if (best) artists.get(k).name = best[0];
  }
  // написание из MusicBrainz важнее — если это тот же артист (тот же ключ)
  if (AM && AM.names) {
    for (const nm of AM.names) {
      if ((++nOps & 255) === 0) await pause();
      const k = canon(norm(nm)), ar = artists.get(k);
      if (ar && foldArt(ar.name) === foldArt(nm)) ar.name = nm;
    }
  }
  // альбом → артист: по подписи альбома, если такого нет — по первому треку
  const keyOfName = (name) => { const n = partsOf(splitArtists(name)[0])[0] || ''; return canon(norm(n)); };
  // первый исполнитель трека в этой сборке (на сами треки ещё не записан)
  const paAt = (i) => (arsOf[i] ? arsOf[i].ks[0] : tracks[i].ai.ars[0]);
  await pause();
  for (const al of albums.values()) {
    if ((++nOps & 255) === 0) await pause();
    let k = al.artist ? keyOfName(al.artist) : '';
    if (!artists.has(k)) { const j = al.ix.find((i) => artists.has(paAt(i))); k = j !== undefined ? paAt(j) : ''; }
    al.ix = null;
    al.ark = k;
    const ar = artists.get(k);
    if (ar && !ar.albums.includes(al)) ar.albums.push(al);
    // подпись «Король И Шут» → как у артиста («Король и Шут»), если отличается только регистром/знаками
    if (ar && al.artist && ar.name !== al.artist && foldArt(ar.name) === foldArt(al.artist)) al.artist = ar.name;
  }
  // «основные» артисты — есть сольные треки, альбом или хотя бы 3 трека; остальные — гости фитов
  for (const ar of artists.values()) {
    if ((++nOps & 1023) === 0) await pause();
    ar.albums.sort((a, b) => (b.year || 0) - (a.year || 0));
    ar.main = ar.solo > 0 || ar.albums.length > 0 || ar.tracks.length >= 3;
  }
  // всё посчитано — записываем в треки разом (без пауз: экран не увидит полусобранное)
  // AC — для готовой сборки (bcache): исполнители трека — номер общего списка, −1 «как в теге», −2 «нет артиста»
  const AC = new Int32Array(tracks.length), combos = [], cIdx = new Map();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i], c = arsOf[i];
    if (c) {
      t.ars = c.ks; t.arn = c.ns; t.pa = c.ks[0];
      if (sameArr(c.ks, t.ai.ars) && sameArr(c.ns, t.ai.arn)) AC[i] = -1;
      else { let k = cIdx.get(c); if (k === undefined) { k = combos.length; combos.push([c.ks, c.ns]); cIdx.set(c, k); } AC[i] = k; }
    } else { t.ars = t.ai.ars; t.arn = t.ai.arn; t.pa = t.ai.ars[0]; AC[i] = -2; }
    t.al = alArr[i] || null;
    t.tps = tpsArr[i] || null;
  }
  // свой файл альбома: исполнители — как у основного трека, альбом и темы группы — свои
  for (const [c, pi] of owns) { const p = tracks[pi]; c.ars = p.ars; c.arn = p.arn; c.pa = p.pa; c.al = c._al; c.tps = c._tps; c.pk = p.key; }
  mark('артисты и альбомы');
  publish({ tracks, byKey, artists, albums, genres, alias, owns: owns.map((x) => x[0]), background });
  bstash = { tracks, AC, combos, owns };
  heavyLater();
  const ms = Date.now() - lastRebuild;
  mark('прочее');
  if (ms > 300) log('каталог собран за ' + (ms / 1000).toFixed(1) + ' с: ' + tracks.length + ' треков, ' + artists.size + ' исполнителей, ' + albums.size + ' альбомов' +
    ' (счёт: ' + ph.join(', ') + ' с; паузы ' + (yMs / 1000).toFixed(1) + ' с, ' + yN + ' раз)');
  emit();
}

const sameArr = (a, b) => { if (a === b) return true; if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
function genresOf(albums, genres) {
  for (const al of albums.values()) {
    for (const g of al.genres) {
      const gk = g.toLowerCase();
      (genres.get(gk) || genres.set(gk, { name: g, albums: [] }).get(gk)).albums.push(al);
    }
  }
}
// собранный каталог — на экран (и из сборки, и из готовой сборки с диска)
function publish({ tracks, byKey, artists, albums, genres, alias, owns, background }) {
  C.background = background;
  C.alias = alias;
  C.tracks = tracks; C.byKey = byKey; C.artists = artists; C.albums = albums; C.genres = genres;
  let nG = 0; while (nG < tracks.length && tracks[nG].src === 'g') nG++; // треки группы идут первыми; темы — только у них
  let gTracks = tracks.slice(0, nG);
  const gOwn = owns.filter((t) => t.src === 'g' && t.tps);
  if (gOwn.length) gTracks = gTracks.concat(gOwn).sort((a, b) => a.id - b.id);
  const ib = inboxTopic();
  C.topics = topicList.filter((tp) => tp !== ib).map((tp) => ({ id: tp.id, title: tp.title, tracks: gTracks.filter((t) => t.tps && t.tps.has(tp.id)) }))
    .filter((x) => x.tracks.length);
  C.favTopic = C.topics.find((x) => /любим/i.test(x.title)) || null;
  rebuildLikes();
  warmUp();
}
// ---------- готовая сборка (bcache) ----------
// Сборка каталога на iPhone — 3–6 с при каждом запуске, хотя данные между запусками обычно те же.
// После сборки (когда плеер без дела) её результат пишется в IndexedDB `kv` `bcache`: номера треков, альбомов,
// исполнителей — сжатые массивы чисел, ~3–5 МБ, одна запись. При запуске, если входные данные совпали (подпись:
// файлы каталога, страницы группы и новых постов, удалённые, темы, файл MusicBrainz, версия плеера), каталог
// раскладывается по готовому за доли секунды вместо полной сборки. Не совпало — обычная сборка, как раньше.
// Новых полей у трека нет: раскладываются те же поля, что ставит сборка.
const BC_V = 1;
let bstash = null;     // что нужно для записи от последней сборки (живёт до записи)
let bcSig = '';        // подпись того, что сейчас лежит на диске
function hash2(str) {
  let h1 = 0x811c9dc5, h2 = 0x2545f491;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (Math.imul(h2 ^ c, 2246822519) + 1) | 0; }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}
// страницы — как они лежат на диске (до того, как сборка допишет в записи свои поля)
const pagesSig = (pages) => hash2(pages.map((pg) => pg.src + pg.kind + JSON.stringify(pg.recs)).join('\n')) + '.' + pages.length;
async function inputSig(pgSig) {
  if (!pgSig) pgSig = pagesSig(await db.all('pages'));
  return hash2([window.APP_VER || '', BC_V, MAX_TRACK_BYTES, amId, JSON.stringify(topicList),
    SLOTS.map(({ name }) => (cidx && cidx[name] && cidx[name].id) || 0).join(','),
    SRCS.map((src) => [...goneIds(src)].sort((a, b) => a - b).join(',')).join(';')].join('|')) + '.' + pgSig;
}
// трек в записи — числом: источник << 28 | номер поста (номера постов меньше 2^28).
// Так готовая сборка подходит и после того, как в каталог пришли новые посты: старые треки находятся по номеру
const SI = Object.fromEntries(SRCS.map((s, i) => [s, i]));
const codeOf = (t) => SI[t.src] * 268435456 + t.id;
function byCode(c) {
  const src = SRCS[Math.floor(c / 268435456)], r = src && raw[src].audio.get(c % 268435456);
  return r ? makeTrack(src, r) : null;
}
const delta = (a) => { for (let i = a.length - 1; i > 0; i--) a[i] -= a[i - 1]; return a; };
const undelta = (a) => { for (let i = 1; i < a.length; i++) a[i] += a[i - 1]; return a; };
async function gz(data) { return new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
async function gunzip(blob) { return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
const ALB_F = ['artist', 'title', 'year', 'rt', 'genres', 'an', 'tn', 'max', 'taken', 'nt', 'mine', 'alt', 'loose'];
// что обязано совпасть, иначе готовая сборка не годится (код сборки мог поменяться)
const bcVer = () => String(window.APP_VER || '') + '|' + BC_V + '|' + MAX_TRACK_BYTES;
async function bcSave() {
  const S = bstash;
  // пришли данные, которых в этой сборке нет, — запись всё равно годится для быстрого старта,
  // но с подписью «устарела»: после старта каталог дособерётся
  const sig = dirty || staleBuild ? 'stale' : await inputSig();
  if (S !== bstash || S.tracks !== C.tracks || building) return;
  if (sig === bcSig) { bstash = null; return; }
  const t0 = performance.now();
  let sliceT = performance.now();
  const pause = async () => { if (performance.now() - sliceT > SLICE_MS) { await yieldNow(); sliceT = performance.now(); } };
  const tracks = S.tracks, n = tracks.length;
  const albList = [...C.albums.values()], aIdx = new Map(albList.map((a, i) => [a, i]));
  const arList = [...C.artists.values()], arIdx = new Map(arList.map((a, i) => [a.an, i]));
  const T = new Int32Array(n), AL = new Int32Array(n), tps = [];
  // номер трека по его посту: массив на источник вместо Map на сотни тысяч записей (~50 МБ)
  const top = {}; for (const src of SRCS) top[src] = 0;
  for (let i = 0; i < n; i++) if (tracks[i].id > top[tracks[i].src]) top[tracks[i].src] = tracks[i].id;
  const ix = {}; for (const src of SRCS) ix[src] = top[src] < 3e7 ? new Int32Array(top[src] + 1) : new Map();
  const tiSet = (t, i) => { const m = ix[t.src]; if (m instanceof Map) m.set(t.id, i + 1); else m[t.id] = i + 1; };
  const tiGet = (t) => { const m = ix[t.src], i = ((m instanceof Map ? m.get(t.id) : m[t.id]) || 0) - 1; return i >= 0 && tracks[i] === t ? i : undefined; };
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const t = tracks[i];
    if (!(t.id < 268435456)) bad++;
    T[i] = codeOf(t); tiSet(t, i);
    const a = t.al ? aIdx.get(t.al) : -1;
    AL[i] = a === undefined ? -1 : a;
    if (t.tps) tps.push([i, ...t.tps]);
    if ((i & 8191) === 0) await pause();
  }
  const oi = new Map(), own = [];
  for (const [c, pi] of S.owns) {
    const a = c.al ? aIdx.get(c.al) : -1;
    oi.set(c, own.length);
    own.push([codeOf(c), pi, a === undefined ? -1 : a, c.tps ? [...c.tps] : 0]);
  }
  // альбомы: что отличается от подписи; треки — номер основного трека или −(номер своего файла + 1)
  const rows = [], ALN = new Int32Array(albList.length), ALT = new Int32Array(albList.reduce((x, al) => x + al.tracks.length, 0));
  let nT = 0;
  for (let j = 0; j < albList.length; j++) {
    const al = albList[j], p = raw[al.src].photo.get(al.pid);
    if (!p) { bad++; continue; }
    const base = albumBase(al.src, p, parseCaption(al.src, p.cap)), d = {};
    let nd = 0;
    for (const f of ALB_F) {
      const v = al[f], b = base[f];
      if (v === b || (v == null && b == null)) continue;
      if (typeof v === 'object' && v && b && JSON.stringify(v) === JSON.stringify(b)) continue;
      d[f] = v === undefined ? null : v; nd++;
    }
    const ark = arIdx.has(al.ark) ? arIdx.get(al.ark) : al.ark;
    rows.push([SI[al.src], al.pid, ark, nd ? d : 0]);
    ALN[j] = al.tracks.length;
    for (const t of al.tracks) {
      const i = tiGet(t);
      if (i !== undefined) ALT[nT++] = i; else { const o = oi.get(t); if (o === undefined) bad++; else ALT[nT++] = -(o + 1); }
    }
    if ((j & 1023) === 0) await pause();
  }
  // имя артиста: по умолчанию — написание из первого его трека
  const first = new Map();
  for (let i = 0; i < n; i++) {
    const t = tracks[i];
    if (S.AC[i] === -2) continue;
    t.ars.forEach((k, x) => { if (!first.has(k)) first.set(k, t.arn[x]); });
  }
  const names = [];
  arList.forEach((a, i) => { if (first.get(a.an) !== a.name) names.push([i, a.name]); });
  if (first.size !== arList.length) bad++;
  // все ключи каталога (по порядку) и куда ведут те, что не к самим себе
  const K0 = new Int32Array(SRCS.reduce((x, src) => x + raw[src].audio.size, 0)), OV = [];
  let nK = 0;
  for (const src of SRCS) {
    // forEach, а не for…of: тот создаёт пару на каждый из ~700 тыс. ключей (+90 МБ мусора, замер в WebKit)
    C.byKey.each(src, (v, id) => {
      if (nK < K0.length) K0[nK] = SI[src] * 268435456 + id;
      if (v.src !== src || v.id !== id) OV.push(nK, codeOf(v));
      nK++;
    });
    await pause();
  }
  if (nK > K0.length) return; // каталог менялся по ходу
  const K = K0.subarray(0, nK);
  if (bad) { log('готовая сборка: не сходится (' + bad + ') — не записываю'); bstash = null; return; }
  const parts = [delta(T), delta(AL), delta(S.AC.slice()), ALN, delta(ALT), delta(K), Int32Array.from(OV)];
  const lens = parts.map((x) => x.length);
  const bin = new Int32Array(lens.reduce((x, y) => x + y, 0));
  let o = 0; for (const x of parts) { bin.set(x, o); o += x.length; }
  const js = JSON.stringify({ combos: S.combos, own, tps, rows, names, alias: [...C.alias], aalias: [...C.albums.alias] });
  if (S !== bstash || building) return;
  const rec = { v: BC_V, ver: bcVer(), sig, n, lens, bin: await gz(bin), js: await gz(new TextEncoder().encode(js)) };
  if (S !== bstash || building) return;
  await db.put('kv', 'bcache', rec);
  bcSig = sig; bstash = null;
  log('готовая сборка записана' + (sig === 'stale' ? ' (новые посты — в следующей)' : '') + ': ' + ((rec.bin.size + rec.js.size) / 1048576).toFixed(1) + ' МБ за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с');
}
// разложить каталог по готовой сборке; false — не подошла (тогда обычная сборка).
// Новые посты с прошлой сборки в неё не попали — их добавит фоновая сборка (rebuildLater), как и раньше
async function bcLoad(pgSig) {
  if (typeof DecompressionStream === 'undefined') return false;
  const t0 = performance.now();
  const rec = await db.get('kv', 'bcache');
  if (!rec || rec.v !== BC_V) return false;
  // другая версия плеера — сборка всё равно годится для старта (формат тот же: BC_V), а свежая соберётся,
  // когда плеер будет без дела: подпись с версией не совпадёт. Если сборка начнёт ставить новые поля — поднять BC_V
  const [recApp, , recMax] = String(rec.ver).split('|');
  if (recMax !== String(MAX_TRACK_BYTES)) { log('готовая сборка с другими настройками — собираю'); return false; }
  const oldApp = recApp !== String(window.APP_VER || '');
  const sig = await inputSig(pgSig);
  let sliceT = performance.now();
  const pause = async () => { if (performance.now() - sliceT > SLICE_MS) { await yieldNow(); sliceT = performance.now(); } };
  const bin = new Int32Array(await gunzip(rec.bin));
  const J = JSON.parse(new TextDecoder().decode(await gunzip(rec.js)));
  const P = []; let o = 0;
  for (const l of rec.lens) { P.push(bin.subarray(o, o + l)); o += l; }
  const [T, AL, AC, ALN, ALT, K, OV] = [undelta(P[0]), undelta(P[1]), undelta(P[2]), P[3], undelta(P[4]), undelta(P[5]), P[6]];
  const t1 = performance.now(), ph = []; let tw = t1;
  const mark = (x) => { const w = performance.now(); ph.push(x + ' ' + ((w - tw) / 1000).toFixed(2)); tw = w; };
  const miss = (why) => { log('готовая сборка не подошла (' + why + ') — собираю'); return false; };
  // удалённые посты с прошлой сборки (плеер не смог скачать) — сборка нужна целиком
  const gone = Object.fromEntries(SRCS.map((s) => [s, goneIds(s)]));
  const n = rec.n, tracks = new Array(n);
  for (let i = 0; i < n; i++) { const t = byCode(T[i]); if (!t) return miss('нет трека'); tracks[i] = t; }
  mark('треки');
  const byKey = new KeyMap();
  for (const s of SRCS) byKey.hide(s, gone[s]);
  // ключи, которые ведут не к своей записи, и вся группа; остальные — сама запись (см. KeyMap)
  const GI = SI.g, anyGone = SRCS.map((s) => gone[s].size > 0);
  for (let i = 0, b = 0; i < K.length; i++) {
    const c = K[i], s = Math.floor(c / 268435456);
    if (anyGone[s] && gone[SRCS[s]].has(c % 268435456)) return miss('удалённый пост');
    const ov = b < OV.length && OV[b] === i;
    if (!ov && s !== GI) continue;
    const r = byCode(c);
    if (!r) return miss('нет трека');
    let v = r;
    if (ov) { v = byCode(OV[b + 1]); b += 2; if (!v) return miss('нет трека'); }
    byKey.setT(r, v);
    if ((b & 4095) === 0) await pause();
  }
  mark('ключи');
  const own = [];
  for (const [c] of J.own) { const t = byCode(c); if (!t) return miss('нет трека'); own.push(t); }
  // альбомы
  const albums = new AlbumMap(), albList = new Array(J.rows.length);
  let k = 0;
  for (let j = 0; j < J.rows.length; j++) {
    const [si, pid, , d] = J.rows[j], src = SRCS[si], p = raw[src] && raw[src].photo.get(pid);
    if (!p) return miss('нет обложки');
    const al = albumBase(src, p, p._pc2 || (p._pc2 = parseCaption(src, p.cap)));
    if (d) for (const f in d) al[f] = d[f] === null ? undefined : d[f];
    al.ix = null;
    const tl = new Array(ALN[j]);
    for (let x = 0; x < tl.length; x++) { const v = ALT[k++]; tl[x] = v >= 0 ? tracks[v] : own[-v - 1]; }
    al.tracks = tl;
    albums.set(al.key, al); albList[j] = al;
    if ((j & 1023) === 0) await pause();
  }
  for (const [a, b] of J.aalias) albums.alias.set(a, b);
  mark('альбомы');
  // всё нашлось — дальше только раскладываем (без отказов: треки уже меняются)
  const tpsAt = new Map(J.tps.map(([i, ...x]) => [i, new Set(x)]));
  for (let i = 0; i < n; i++) {
    const t = tracks[i], c = AC[i];
    if (c >= 0) { const [ks, ns] = J.combos[c]; t.ars = ks; t.arn = ns; t.pa = ks[0]; } else { t.ars = t.ai.ars; t.arn = t.ai.arn; t.pa = t.ai.ars[0]; }
    t.al = AL[i] >= 0 ? albList[AL[i]] : null;
    t.tps = tpsAt.get(i) || null;
  }
  for (let x = 0; x < J.own.length; x++) {
    const [, pi, a, tp] = J.own[x], c = own[x], pr = tracks[pi];
    c.ars = pr.ars; c.arn = pr.arn; c.pa = pr.pa; c.al = c._al = a >= 0 ? albList[a] : null; c.tps = c._tps = tp ? new Set(tp) : null; c.pk = pr.key;
  }
  await pause();
  // исполнители — в том же порядке, что у сборки
  const artists = new Map();
  for (let i = 0; i < n; i++) {
    if (AC[i] === -2) continue;
    const t = tracks[i], ks = t.ars;
    for (let x = 0; x < ks.length; x++) {
      let ar = artists.get(ks[x]);
      if (!ar) { ar = { an: ks[x], name: t.arn[x], tracks: [], albums: [], mine: 0, solo: 0, main: false }; artists.set(ks[x], ar); }
      ar.tracks.push(t);
      if (t.src === 'g') ar.mine++;
      if (ks.length === 1) ar.solo++;
    }
    if ((i & 16383) === 0) await pause();
  }
  const arList = [...artists.values()];
  for (const [i, name] of J.names) if (arList[i]) arList[i].name = name;
  for (let j = 0; j < albList.length; j++) {
    const ark = J.rows[j][2], al = albList[j];
    const ar = typeof ark === 'number' ? arList[ark] : artists.get(ark);
    al.ark = typeof ark === 'number' ? (ar ? ar.an : '') : ark;
    if (ar && !ar.albums.includes(al)) ar.albums.push(al);
  }
  for (const ar of arList) {
    ar.albums.sort((a, b) => (b.year || 0) - (a.year || 0));
    ar.main = ar.solo > 0 || ar.albums.length > 0 || ar.tracks.length >= 3;
  }
  mark('исполнители');
  const genres = new Map();
  genresOf(albums, genres);
  publish({ tracks, byKey, artists, albums, genres, alias: new Map(J.alias), owns: own, background: false });
  const fresh = rec.sig === sig;
  bcSig = rec.sig; bstash = null; lastRebuild = Date.now();
  dirty = false; staleBuild = !fresh;
  log('каталог из готовой сборки за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с (распаковка ' + ((t1 - t0) / 1000).toFixed(1) + ' с): ' + n + ' треков, ' + artists.size + ' исполнителей, ' + albums.size + ' альбомов (' + ph.join(', ') + ')' + (fresh ? '' : oldApp ? '; она от прошлой версии плеера — пересоберу, когда плеер будет без дела' : '; новые посты добавлю, когда плеер будет без дела'));
  emit();
  if (!fresh) rebuildLater();
  return true;
}
// для проверки: весь собранный каталог одной строкой (сравнить сборку и готовую сборку)
export function catalogDump() {
  const L = [], K = (t) => (t ? t.key : '-');
  for (const t of C.tracks) L.push('T' + t.key + '|' + t.ars.join(',') + '|' + t.arn.join(',') + '|' + t.pa + '|' + (t.al ? t.al.key : '') + '|' + (t.tps ? [...t.tps].join(',') : '') + '|' + (t.pk || ''));
  for (const s of SRCS) { const B = []; C.byKey.each(s, (v, id) => B.push([id, v])); B.sort((a, b) => a[0] - b[0]); for (const [id, v] of B) L.push('B' + s + id + '>' + K(v)); }
  for (const al of C.albums.values()) L.push('A' + al.key + '|' + al.ark + '|' + al.tracks.map((t) => K(t) + (t.pk ? '*' + t.ars.join(',') + '/' + (t.al ? t.al.key : '') + '/' + (t.tps ? [...t.tps].join(',') : '') : '')).join(',') + '|' + ALB_F.map((f) => JSON.stringify(al[f])).join('|'));
  for (const [a, b] of C.albums.alias) L.push('a' + a + '>' + b);
  for (const ar of C.artists.values()) L.push('R' + ar.an + '|' + ar.name + '|' + ar.mine + '|' + ar.solo + '|' + ar.main + '|' + ar.tracks.map(K).join(',') + '|' + ar.albums.map((a) => a.key).join(','));
  for (const [a, b] of C.alias) L.push('l' + a + '>' + b);
  for (const [k, g] of C.genres) L.push('G' + k + '|' + g.name + '|' + g.albums.map((a) => a.key).join(','));
  for (const tp of C.topics) L.push('P' + tp.id + '|' + tp.title + '|' + tp.tracks.map(K).join(','));
  L.push('F' + (C.favTopic ? C.favTopic.id : ''));
  return L.join('\n');
}
export function rawDump() { // для проверки: сырые записи всех источников
  const L = [];
  for (const src of SRCS) {
    for (const r of [...raw[src].audio.values()].sort((a, b) => a.id - b.id)) L.push(src + JSON.stringify([r.id, r.a, r.t, r.d, r.s, r.th, r.dt, tnOf(r), r.tp, r.key, r.an, r.ars, r.arn]));
    for (const p of [...raw[src].photo.values()].sort((a, b) => a.id - b.id)) L.push(src + 'p' + JSON.stringify([p.id, p.cap, p.tp]));
  }
  return L.join('\n');
}
export async function bcTest() { // тест: записать готовую сборку сейчас и разложить по ней
  bcSig = ''; await bcSave(); const a = catalogDump();
  const ok = await bcLoad(); return { ok, same: ok && a === catalogDump(), n: a.length };
}
// ---------- отчёт об артистах каналов (в лог — только по кнопке в настройках) ----------
// Данных каналов нет нигде, кроме телефона, поэтому что не так с артистами каналов, видно только отсюда.
// Раньше писался сам почти при каждом запуске (число треков менялось) и замирал интерфейс на ~0,4 с
export function artistReport() {
  const t0 = performance.now();
  const L = [];
  const ex = (arr, n) => [...new Set(arr)].slice(0, n).map((x) => '«' + String(x).slice(0, 70) + '»').join(', ');
  const ch = C.tracks.filter((t) => t.src !== 'g');
  const noArt = ch.filter((t) => !t.ars.length);
  L.push('треков каналов ' + ch.length + ', без исполнителя ' + noArt.length + (noArt.length ? ': ' + ex([...new Set(noArt.map((t) => t.a))], 6) : ''));
  const inAl = ch.filter((t) => t.al).length;
  L.push('в альбомах ' + inAl + ' (' + Math.round(inAl * 100 / Math.max(1, ch.length)) + '%)');
  const als = [...C.albums.values()].filter((a) => a.src !== 'g');
  const capOf = (a) => { const p = raw[a.src].photo.get(a.pid); return p ? p.cap.split('\n')[0] : ''; };
  const noCapArt = als.filter((a) => !/\s[-–—]\s/.test(capOf(a)));
  L.push('альбомов каналов ' + als.length + '; подпись не «Артист - Альбом» у ' + noCapArt.length + (noCapArt.length ? ': ' + ex(noCapArt.map(capOf), 10) : ''));
  const noArk = als.filter((a) => !C.artists.has(a.ark));
  L.push('альбом без артиста: ' + noArk.length + (noArk.length ? ': ' + ex(noArk.map(capOf), 6) : ''));
  const misArk = als.filter((a) => !a.loose && C.artists.has(a.ark) && a.an && !a.an.includes(a.ark) && !a.ark.includes(a.an.split(' ')[0]));
  L.push('альбом приписан другому артисту: ' + misArk.length + (misArk.length ? ': ' + ex(misArk.map((a) => capOf(a) + ' → ' + C.artists.get(a.ark).name), 8) : ''));
  const one = als.filter((a) => a.tracks.length === 1 && a.max !== 1).length;
  L.push('альбомов из 1 трека: ' + one + '; где «Треков: N» не совпало: ' + als.filter((a) => a.max && a.tracks.length !== a.max).length);
  const arts = [...C.artists.values()].filter((a) => a.tracks.some((t) => t.src !== 'g'));
  L.push('артистов каналов ' + arts.length + ', основных ' + arts.filter((a) => a.main).length);
  const big = arts.slice().sort((a, b) => b.tracks.length - a.tracks.length);
  L.push('крупнейшие: ' + big.slice(0, 15).map((a) => a.name + ' ' + a.tracks.length + '/' + a.albums.length + 'ал').join(', '));
  const noAlb = big.filter((a) => a.tracks.length >= 20 && !a.albums.length);
  L.push('20+ треков, но без альбомов: ' + noAlb.length + (noAlb.length ? ': ' + ex(noAlb.map((a) => a.name + ' ' + a.tracks.length), 8) : ''));
  const odd = arts.filter((a) => a.name.length > 45 || /\s[-–—]\s|\.(flac|wav|mp3)\b|^0\d|^\d+\s*[.)\-–—]|^[«"(\[]|\(\d{4}\)|[([]\s*(feat|ft)/i.test(a.name));
  L.push('странные имена: ' + odd.length + (odd.length ? ': ' + ex(odd.map((a) => a.name), 12) : ''));
  // одно и то же имя разными написаниями (без пробелов, знаков, «the»)
  const fk = new Map();
  for (const a of arts) { const k = a.an.replace(/^the /, '').replace(/[^\p{L}\p{N}]/gu, '').replace(/ё/g, 'е'); if (k) (fk.get(k) || fk.set(k, []).get(k)).push(a); }
  const dup = [...fk.values()].filter((x) => x.length > 1).sort((a, b) => b.reduce((s, x) => s + x.tracks.length, 0) - a.reduce((s, x) => s + x.tracks.length, 0));
  L.push('одно имя разным написанием: ' + dup.length + (dup.length ? ': ' + dup.slice(0, 10).map((x) => x.map((a) => a.name + ' ' + a.tracks.length).join(' = ')).join('; ') : ''));
  // совместные, которые остались одним «артистом»
  const amp = arts.filter((a) => /\s(&|\/|\+|vs\.?|with)\s|,/.test(a.name)).sort((a, b) => b.tracks.length - a.tracks.length);
  L.push('с «&», «/», «,» в имени: ' + amp.length + (amp.length ? ': ' + ex(amp.map((a) => a.name + ' ' + a.tracks.length), 10) : ''));
  log('АРТИСТЫ КАНАЛОВ (' + Math.round(performance.now() - t0) + ' мс):\n  ' + L.join('\n  '));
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
// ---------- поиск: точный → латиница/кириллица → с опечатками ----------
// fold: приводит русское и латиницу к одному «скелету»: «Король и Шут» и «korol i shut» → «korol i sut»
const RU = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'u', я: 'a' };
// Латиница по-простому: «Король» и «korol» сводятся к одному виду.
// Замены не выходят за пределы слова, поэтому считаем по словам и запоминаем слова (в названиях они повторяются) — в ~10 раз быстрее.
export function fold(s) { return foldNorm(norm(s)); }
const wordFold = new Map();
function foldNorm(n) {
  if (!n) return '';
  const ws = n.split(' ');
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    let f = wordFold.get(w);
    if (f === undefined) { f = foldWord(w); if (wordFold.size > 200000) wordFold.clear(); wordFold.set(w, f); }
    ws[i] = f;
  }
  return ws.join(' ');
}
function foldWord(w) {
  let x = '';
  for (const ch of w) x += RU[ch] !== undefined ? RU[ch] : ch;
  return x
    .replace(/[yj]([aeou])/g, '$1').replace(/i([aou])/g, '$1')
    .replace(/kh/g, 'h').replace(/ph/g, 'f').replace(/th/g, 't').replace(/gh/g, 'g').replace(/ck/g, 'k')
    .replace(/dzh|dj/g, 'z').replace(/zh/g, 'z').replace(/sch|shch/g, 's').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/ts|tz/g, 'c')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/[yj]/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
}
// расстояние Левенштейна с ранним выходом, если больше max
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
function fuzzyWord(words, w) {
  if (w.length < 4) return words.some((hw) => hw.startsWith(w));
  const max = w.length >= 7 ? 2 : 1;
  for (const hw of words) {
    if (hw.startsWith(w)) return true;
    if (hw.length + max < w.length) continue;
    if (lev(w, hw.length > w.length + max ? hw.slice(0, w.length) : hw, max) <= max) return true;
  }
  return false;
}
// Сопоставление: каждое слово запроса должно найтись хоть в одной части (исполнитель, название, альбом).
// Для транслита части сворачиваются fold() и запоминаются: у исполнителя и альбома — в общих объектах,
// у трека — только свёрнутое название (_ft). Для опечаток у треков списки слов не храним (слишком много памяти).
const foldOf = (o, s) => (o.f !== undefined ? o.f : (o.f = fold(s)));
function partsOfTrack(t, mode) {
  if (mode === 0) return [t.an, tnOf(t), t.al ? t.al.tn : ''];
  // латиница названия ещё не посчитана (сразу после запуска) — не считаем на ходу, чтобы не замирал экран;
  // когда досчитается, поиск повторится сам
  const ft = t._ft !== undefined ? t._ft : (warmDone || t.src === 'g' ? ftOf(t) : (partialSearch = true, ''));
  return [foldOf(t.ai, t.an), ft, t.al ? foldOf(t.al, t.al.an + ' ' + t.al.tn) : ''];
}
let partialSearch = false;
function matcher(q, mode) {
  const ws = (mode === 0 ? norm(q) : fold(q)).split(' ').filter(Boolean);
  if (mode < 2) return (parts) => ws.every((w) => parts.some((p) => p.includes(w)));
  return (parts, words) => ws.every((w) => parts.some((p) => p.includes(w)) || (words && fuzzyWord(words, w)));
}
function searchMode(q, mode) {
  const qn = norm(q);
  const m = matcher(q, mode);
  const wordsOf = (o, f) => (mode === 2 ? o._fw || (o._fw = f.split(' ')) : null);
  const artHit = (a) => (mode === 0 ? m([a.an]) : m([foldOf(a, a.an)], wordsOf(a, foldOf(a, a.an))));
  const albHit = (a) => (mode === 0 ? m([a.an, a.tn]) : m([foldOf(a, a.an + ' ' + a.tn)], wordsOf(a, foldOf(a, a.an + ' ' + a.tn))));
  const artAll = [...C.artists.values()].filter(artHit);
  const artists = artAll.slice()
    .sort((x, y) => (y.an === qn) - (x.an === qn) || (y.an.startsWith(qn)) - (x.an.startsWith(qn)) || y.main - x.main || y.mine - x.mine || y.tracks.length - x.tracks.length).slice(0, 8);
  const albums = [...C.albums.values()].filter(albHit)
    .sort((x, y) => (isOwner ? (x.src === 'g' || x.mine ? 0 : 1) - (y.src === 'g' || y.mine ? 0 : 1) : 0) || (y.year || 0) - (x.year || 0)).slice(0, 20);
  // опечатки в названиях треков проверяем у своей группы и у найденных исполнителей (на весь канал — слишком долго)
  const fuzzyArt = mode === 2 ? new Set(artAll.map((a) => a.an)) : null;
  const scored = [];
  // проход по всем трекам (их сотни тысяч) — без лишних массивов на каждый трек
  const ws = (mode === 0 ? qn : fold(q)).split(' ').filter(Boolean);
  const has3 = (a, b, c) => { for (const w of ws) if (!a.includes(w) && !b.includes(w) && !c.includes(w)) return false; return true; };
  for (const t of C.tracks) {
    let ok;
    if (mode === 0) ok = has3(t.an, tnOf(t), t.al ? t.al.tn : '');
    else if (mode === 1) {
      const ft = t._ft !== undefined ? t._ft : (warmDone || t.src === 'g' ? ftOf(t) : (partialSearch = true, ''));
      ok = has3(foldOf(t.ai, t.an), ft, t.al ? foldOf(t.al, t.al.an + ' ' + t.al.tn) : '');
    } else {
      // опечатки: остальные треки уже проверены транслитом (режим 1) — там всё то же самое
      if (!(t.src === 'g' || t.ars.some((k) => fuzzyArt.has(k)))) continue;
      const parts = partsOfTrack(t, mode);
      ok = m(parts, parts.join(' ').split(' '));
    }
    if (!ok) continue;
    const tn = tnOf(t);
    let s = 0;
    if (tn === qn) s += 6; else if (tn.startsWith(qn)) s += 3;
    if (t.an === qn) s += 2;
    if (t.src === 'g' && isOwner) s += 2; // своя группа выше — только у владельца
    scored.push([s, t]);
    if (scored.length > 3000) break;
  }
  scored.sort((a, b) => b[0] - a[0]);
  return { artists, albums, tracks: scored.slice(0, 150).map((x) => x[1]) };
}
export function searchLocal(q) {
  partialSearch = false;
  const r0 = searchLocal0(q);
  r0.partial = partialSearch;
  return r0;
}
function searchLocal0(q) {
  if (!norm(q)) return { artists: [], albums: [], tracks: [] };
  const r = searchMode(q, 0);
  // мало нашлось — пробуем транслит, потом опечатки; добавляем найденное в конец
  for (const mode of [1, 2]) {
    if (r.tracks.length >= 10 || r.artists.length >= 3) break;
    if (mode === 2 && fold(q).replace(/ /g, '').length < 4) break;
    const x = searchMode(q, mode);
    const add = (a, b, n) => { const seen = new Set(a); for (const v of b) if (!seen.has(v) && a.length < n) a.push(v); };
    add(r.artists, x.artists, 8); add(r.albums, x.albums, 20); add(r.tracks, x.tracks, 150);
    if (r.tracks.length || r.artists.length) r.approx = r.approx || mode;
  }
  return r;
}

export async function searchServer(q) {
  const r = await B.searchPage('c', 'audio', { q, limit: 60 });
  return r.recs.map((rec) => C.byKey.get('c' + rec.id) || makeTempTrack(rec));
}
const temp = new Map();
function makeTempTrack(rec) {
  const t = makeTrack('c', rec);
  temp.set(t.key, t);
  return t;
}
// Состав альбома — в лог (раз за запуск на альбом): какой файл играет каждая строка, откуда обложка.
// Нужен, чтобы видеть, а не гадать, когда «в альбоме не та запись». Только названия, длительности, номера постов
const albSaid = new Set();
export function albumReport(al) {
  if (!al || albSaid.has(al.key) || albSaid.size > 30) return;
  albSaid.add(al.key);
  const mm = (d) => Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0');
  const rows = al.tracks.map((t, i) => {
    const cs = coverSource(t);
    const p = t.pk ? C.byKey.get(t.pk) : null;
    return (i + 1) + '. «' + t.t + '» ' + mm(t.d) + ' ' + t.key + ' ' + (t.s / 1048576).toFixed(1) + 'МБ' +
      (p ? ' свой файл (основной ' + p.key + ' ' + mm(p.d) + (p.al ? ' «' + p.al.title + '»' : ' без альбома') + ')' : t.al && t.al !== al ? ' основной из «' + t.al.title + '»' : '') +
      ' обл:' + (cs ? cs.kind + ' ' + cs.src + cs.id : 'нет');
  });
  log('альбом «' + al.title + '» ' + al.key + (al.alt ? ' (склеен с ' + al.alt.join(', ') + ')' : '') + ':\n  ' + rows.join('\n  '));
}
// Пост удалён (в группе чистят дубли: первая пачка пересланных треков удалена, вторая осталась), а та же песня
// лежит в другом посте — её и играем: сначала ищем в том же источнике, потом в остальных (пост удалили из группы,
// а песня есть только в канале). Тот же исполнитель и название, ±3 с; ближе по длительности и размеру.
// Каталог пересоберётся без удалённого (когда плеер без дела) — в альбоме будет живая копия
export function altCopy(t) {
  if (!t || !raw[t.src]) return null;
  const tn = tnOf(t);
  for (const src of [t.src, ...SRCS.filter((s) => s !== t.src)]) {
    let best = null, bs = Infinity;
    for (const r of raw[src].audio.values()) {
      if ((src === t.src && r.id === t.id) || Math.abs((r.d || 0) - (t.d || 0)) > 3 || isGone(src + r.id)) continue;
      const x = makeTrack(src, r);
      if (x.an !== t.an || tnOf(x) !== tn) continue;
      const sc = Math.abs(x.d - t.d) * 1e10 + Math.abs((x.s || 0) - (t.s || 0));
      if (sc < bs) { bs = sc; best = x; }
    }
    if (best) { if (!best.al && t.al) best.al = t.al; return best; }
  }
  return null;
}
// плеер узнал об удалённом посте — каталог пересобрать без него (когда плеер без дела, см. rebuildLater)
export function goneNoted() { dirty = true; rebuildLater(); }
export function trackByKey(k) { return C.byKey.get(k) || temp.get(k) || null; }

// ---------- обложки ----------
const covMem = new Map(); // ключ -> Promise<url|null>
const covNow = new Map(); // ключ -> готовая ссылка (те же записи, что в covMem): обложку рисуем сразу, без мигания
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
  // трек группы со своей картинкой: берём её — фото-пост перед ним бывает от соседнего сингла
  if (x.src === 'g' && x.th) return { k: 'd' + x.key, src: x.src, id: x.id, kind: 'doc' };
  if (x.al) return coverSource(x.al);
  if (x.th) return { k: 'd' + x.key, src: x.src, id: x.id, kind: 'doc' };
  return null;
}
export function hasCover(x) { return !!coverSource(x); }
// Обложки на диске: не больше COV_MB, давно не показанные удаляются.
// covIdx: ключ -> [размер, когда показывали (unix, с)] — хранится в localStorage, сохраняется не чаще раза в 5 с
const COV_MB = 100;
const covIdx = store.json('covIdx', {});
let covTotal = 0, covSaveT = null;
for (const k in covIdx) covTotal += covIdx[k][0];
const now = () => Math.floor(Date.now() / 1000);
function covSave() { clearTimeout(covSaveT); covSaveT = setTimeout(() => store.setJson('covIdx', covIdx), 5000); }
function covTouch(k, size) {
  const e = covIdx[k];
  if (e) { e[1] = now(); if (size != null && size !== e[0]) { covTotal += size - e[0]; e[0] = size; } }
  else { covIdx[k] = [size || 30000, now()]; covTotal += size || 30000; }
  covSave();
}
async function covEvict() {
  if (covTotal <= COV_MB * 1048576) return;
  const old = Object.entries(covIdx).sort((a, b) => a[1][1] - b[1][1]);
  let n = 0;
  for (const [k, e] of old) {
    if (covTotal <= COV_MB * 0.8 * 1048576) break;
    delete covIdx[k]; covTotal -= e[0]; n++;
    await db.del('covers', k);
  }
  covSave();
  log('обложки: удалил ' + n + ' давних, осталось ' + Math.round(covTotal / 1048576) + ' МБ');
}
// при запуске: обложки, о которых индекс не знает (сохранены до лимита), считаем самыми давними
export async function covCheck() {
  const keys = await db.keys('covers');
  const set = new Set(keys);
  let add = 0;
  for (const k of keys) if (!covIdx[k]) { covIdx[k] = [30000, 0]; covTotal += 30000; add++; }
  for (const k in covIdx) if (!set.has(k)) { covTotal -= covIdx[k][0]; delete covIdx[k]; }
  if (add) log('обложки: в памяти ' + keys.length + ' шт.');
  covSave();
  covEvict();
}
export const covStats = () => ({ n: Object.keys(covIdx).length, size: covTotal });
export async function clearCovers() {
  await db.clear('covers');
  for (const k in covIdx) delete covIdx[k];
  covTotal = 0; covSave();
  covMem.clear(); covNow.clear(); bigMem.clear(); bigNo.clear();
}
// в памяти (ОЗУ) держим ссылки не больше чем на COV_MEM обложек — старые освобождаем
const COV_MEM = 600;
function covMemTrim() {
  if (covMem.size <= COV_MEM) return;
  let n = covMem.size - Math.round(COV_MEM * 0.75);
  for (const [k, p] of covMem) {
    if (n-- <= 0) break;
    covMem.delete(k); covNow.delete(k);
    p.then((u) => { if (u) setTimeout(() => URL.revokeObjectURL(u), 10000); });
  }
}
// Крупная обложка (800–1280 px) — только для полноэкранного плеера и страницы альбома: обычная (320 px)
// на большом экране телефона мутная. Есть только у фото-постов. На диске — в тех же «covers» (ключ 'X…')
// под общим пределом COV_MB, в ОЗУ — не больше BIG_MEM ссылок. Нет крупной — запоминаем на сеанс, не спрашиваем снова.
const BIG_MEM = 8;
const bigMem = new Map(); // ключ -> Promise<url|null>
const bigNo = new Set();
// Своя крупная мельче нужного (фото в канале бывает 320–600 px) или её нет — берём обложку альбома из Deezer (1000 px).
const isPC = () => !isPhone() && !/iPhone|iPad|Android/.test(navigator.userAgent);
export function coverBigUrl(x) {
  const al = x && (x.al || (x.tracks ? x : null));
  const need = isPC() ? 760 : 600;
  return ownBig(x).then((r) => {
    if (r && r.w >= need) return r.u;
    if (!al) return r ? r.u : null;
    return dzCover(al.artist, al.title, al.tracks ? al.tracks.length : 0).then((u) => u || (r ? r.u : null), () => (r ? r.u : null));
  });
}
function ownBig(x) {
  const s = coverSource(x);
  if (!s || s.kind !== 'photo' || bigNo.has(s.k)) return Promise.resolve(null);
  // на компьютере — сначала 1280 px (окно большое, экран часто с масштабом 125–150%), ключ свой ('Y'), под тем же пределом
  const hi = isPC();
  const k = (hi ? 'Y' : 'X') + s.k;
  if (bigMem.has(k)) { const p = bigMem.get(k); bigMem.delete(k); bigMem.set(k, p); return p; }
  const p = (async () => {
    let blob = await db.get('covers', k);
    if (blob) covTouch(k, blob.size);
    else {
      await slot();
      try { blob = await B.cover(s.src, s.id, s.kind, hi ? 2 : true); }
      catch (e) { if (covErrs++ < 5) log('крупная обложка: ' + (e.errorMessage || e.message)); bigMem.delete(k); return null; }
      finally { release(); }
      if (!blob) { if (bigNo.size > 2000) bigNo.clear(); bigNo.add(s.k); return null; }
      await db.put('covers', k, blob); covTouch(k, blob.size); covEvict();
    }
    let w = 9999;
    try { const bm = await createImageBitmap(blob); w = bm.width; bm.close(); } catch (e) {}
    return { u: URL.createObjectURL(blob), w };
  })();
  bigMem.set(k, p);
  while (bigMem.size > BIG_MEM) {
    const [ok, op] = bigMem.entries().next().value;
    bigMem.delete(ok);
    op.then((r) => { if (r) setTimeout(() => URL.revokeObjectURL(r.u), 10000); });
  }
  return p;
}
// уже загруженная обложка — сразу строкой (или null)
export function coverNowUrl(x) {
  const s = coverSource(x);
  return (s && covNow.get(s.k)) || null;
}
export function coverUrl(x) {
  const s = coverSource(x);
  if (!s) return Promise.resolve(null);
  if (covMem.has(s.k)) { const p = covMem.get(s.k); covMem.delete(s.k); covMem.set(s.k, p); return p; }
  const p = (async () => {
    let blob = await db.get('covers', s.k);
    if (blob) covTouch(s.k, blob.size);
    else {
      await slot();
      try { blob = await B.cover(s.src, s.id, s.kind); }
      catch (e) { if (covErrs++ < 5) log('обложка: ' + (e.errorMessage || e.message)); covMem.delete(s.k); return null; }
      finally { release(); }
      if (blob) { await db.put('covers', s.k, blob); covTouch(s.k, blob.size); covEvict(); }
    }
    const u = blob ? URL.createObjectURL(blob) : null;
    if (u && covMem.get(s.k) === p) covNow.set(s.k, u);
    return u;
  })();
  covMem.set(s.k, p);
  covMemTrim();
  return p;
}
