// Подборки: «Моя волна», миксы по артистам, жанровые миксы, радио по треку, забытое, новое в канале
import { C, likedTracks, artistByKey, ownerNow, fold } from './catalog.js';
import { lib, remoteTaste, loadTaste, saveTaste, isBannedArtist, isBanned } from './cloud.js';
import { hash, store, log, norm, ukey } from './util.js';
import { relCached, topCached, prepare, topByName, fetchTopByName } from './deezer.js';
import { plays, lastPlayed, hist, skips, statsVer, mon, monthKey, wstat } from './stats.js';

// ---------- профиль вкуса ----------
let profKey = '', prof = null;
function inc(m, a, b, w = 1) {
  let x = m.get(a);
  if (!x) { x = new Map(); m.set(a, x); }
  x.set(b, (x.get(b) || 0) + w);
}
function profile() {
  const own = ownerNow();
  const key = C.version + ':' + lib.likes.length + ':' + statsVer.v + ':' + own + ':' + remoteTaste.v + ':' + lib.follows.map((f) => f.an).join(',') + ':' + lib.albums.map((x) => x.k).join(',');
  if (prof && key === profKey) return prof;
  // Вес артиста для вас. Главное — что вы слушаете сейчас, а не что когда-то легло в группу:
  //   группа владельца — только «стартовый» вес, растёт как корень из числа треков (300 треков ≈ 35, 10 треков ≈ 6);
  //   ♥ — 3 за трек; дослушанное — 2 за раз (до 10 раз на трек);
  //   последние ~600 прослушиваний — до +4 за трек, свежие весят больше (вкус меняется);
  //   пропущенное в первые 30 с и не дослушанное ни разу — минус.
  // У родственника группа — не его вкус, поэтому его миксы строятся только по тому, что слушает он сам
  const aw = new Map();
  const add = (t, w) => { for (const a of t.ars) aw.set(a, (aw.get(a) || 0) + w); };
  if (own) {
    const gc = new Map();
    for (const t of C.tracks) if (t.src === 'g') for (const a of t.ars) gc.set(a, (gc.get(a) || 0) + 1);
    for (const [a, n] of gc) aw.set(a, 2 * Math.sqrt(n));
  }
  for (const t of likedTracks()) add(t, 3);
  // подписка — человек сам сказал «мне это нравится»: как ~4 трека с ♥. Пропуски этого артиста вес снижают
  for (const an of followedArtists()) aw.set(an, (aw.get(an) || 0) + FOLLOW_W);
  // любимый альбом — артисту как ~3 трека с ♥ (за каждый альбом)
  for (const al of savedAlbums()) { const an = al.ark || (al.tracks[0] && al.tracks[0].pa); if (an) aw.set(an, (aw.get(an) || 0) + ALBUM_W); }
  for (const [an, w] of listenWeights()) aw.set(an, (aw.get(an) || 0) + w);
  // то же с других устройств этого человека (телефон ↔ ПК), из облака Telegram
  for (const [an, w] of remoteTaste.aw) aw.set(an, (aw.get(an) || 0) + w);
  const skipA = new Set();
  for (const [a, w] of aw) if (w <= 0) { aw.delete(a); skipA.add(a); }
  // жанры артистов — из подписей альбомов канала
  const ag = new Map();
  for (const al of C.albums.values()) {
    if (!al.genres.length) continue;
    const ans = new Set(al.tracks.map((t) => t.pa));
    if (al.ark) ans.add(al.ark);
    for (const an of ans) for (const g of al.genres) inc(ag, an, g.toLowerCase());
  }
  // темы группы как «настроения» артиста
  const at = new Map();
  for (const tp of C.topics) for (const t of tp.tracks) for (const a of t.ars) inc(at, a, tp.id);
  // ваш жанровый профиль
  const gw = new Map();
  for (const [an, w] of aw) {
    const g = ag.get(an);
    if (!g) continue;
    let tot = 0; for (const c of g.values()) tot += c;
    for (const [gn, c] of g) gw.set(gn, (gw.get(gn) || 0) + (w * c) / tot);
  }
  // «эталон» для шкалы вкуса: вес почти самого любимого артиста (5-й процентиль сверху), чтобы один гигант не сжимал остальных
  const ws = [...aw.values()].sort((a, b) => b - a);
  const wref = ws.length ? ws[Math.min(ws.length - 1, Math.floor(ws.length * 0.05))] : 1;
  prof = { aw, ag, at, gw, skipA, wref };
  profKey = key;
  relMemo.clear();
  return prof;
}

const FOLLOW_W = 12, ALBUM_W = 9;
// любимые альбомы, которые есть в каталоге
// склеенный альбом мог быть сохранён под двумя ключами — показываем один раз
export function savedAlbums() { return [...new Set(lib.albums.map((x) => C.albums.get(x.k)).filter(Boolean))]; }
const savedAlbumTracks = () => savedAlbums().flatMap((al) => al.tracks).filter((t) => !isBanned(t));
// артисты, на которых подписан человек (только те, что есть в каталоге и не в «Не нравится»)
function followedArtists() { return lib.follows.map((f) => f.an).filter((an) => artistByKey(an) && !isBannedArtist(an)); }
// треки подписок для волны: до 40 у каждого артиста
const followPool = () => uniq(followedArtists().flatMap((an) => artistPool(an, 40)));

// Насколько вам нравится артист — множитель для перемешки в миксах: 0.4 (пропускаете) … 1 (нейтрально) … 2.5 (любимый)
export function affinity(an) {
  if (isBannedArtist(an)) return 0;
  const p = profile();
  const w = p.aw.get(an);
  if (w == null) return p.skipA && p.skipA.has(an) ? 0.4 : 1;
  // относительно ваших же артистов: самые любимые — 2.5, средние — ~1.6–2. Раньше было 1 + √w/5 с потолком 2.5 —
  // у владельца группы в потолок упирались почти все (проба волны: «вкус ×2.5» у всех), и вес ничего не различал
  return 1 + 1.5 * Math.min(1, Math.log1p(w) / Math.log1p(Math.max(p.wref, 2)));
}

// Вес артистов по прослушиваниям на ЭТОМ устройстве (без лайков и группы — они общие и так):
// дослушанное, последние ~600 прослушиваний (свежие весят больше), пропуски — минус
function listenWeights() {
  const aw = new Map();
  const add = (t, w) => { for (const a of t.ars) aw.set(a, (aw.get(a) || 0) + w); };
  for (const [k, n] of Object.entries(plays)) { const t = C.byKey.get(k); if (t) add(t, 2 * Math.min(n, 10)); }
  const H = hist.length;
  for (let i = Math.max(0, H - 600); i < H; i++) { const t = C.byKey.get(hist[i]); if (t) add(t, 4 * Math.pow(0.5, (H - 1 - i) / 150)); }
  for (const [k, n] of Object.entries(skips)) {
    if (n <= (plays[k] || 0)) continue;
    const t = C.byKey.get(k); if (t) add(t, -1.5 * Math.min(n - (plays[k] || 0), 4));
  }
  return aw;
}
// Раз в 5 минут (и когда плеер сворачивают) — выжимку этого устройства в облако, если что-то слушали
let tasteSaved = -1;
function pushTaste() {
  if (!C.full || !C.genres.size || statsVer.v === tasteSaved) return;
  tasteSaved = statsVer.v;
  const pairs = [...listenWeights().entries()].filter((x) => Math.abs(x[1]) >= 0.5)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 150).map(([an, w]) => [an, Math.round(w * 10) / 10]);
  saveTaste(pairs, monSummary());
}
// Итоги этого устройства для других: 13 последних месяцев, в каждом топ-25 треков и топ-15 артистов (~1 КБ на месяц)
function monSummary() {
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  const out = {};
  for (const k of Object.keys(mon).filter((x) => x[0] !== '_').sort().slice(-13)) out[k] = { s: mon[k].s, n: mon[k].n, t: top(mon[k].t, 25), a: top(mon[k].a, 15) };
  return out;
}
// Итоги за период: 'm' — этот месяц, 'pm' — прошлый, 'y' — этот год, 'all' — всё время.
// Своё устройство — полностью, другие — по их выжимкам (топ-25 треков в месяц), поэтому чужое в хвосте топа может не попасть.
export function wrapped(period) {
  const now = new Date();
  const cur = monthKey(now), prev = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)), yr = String(now.getFullYear());
  const inP = (k) => period === 'm' ? k === cur : period === 'pm' ? k === prev : period === 'y' ? k.startsWith(yr + '-') : true;
  const T = new Map(), A = new Map();
  let s = 0, n = 0, devs = 0;
  const addM = (m, entries) => { s += m.s || 0; n += m.n || 0; for (const [k, c] of entries(m.t)) T.set(k, (T.get(k) || 0) + c); for (const [k, c] of entries(m.a)) A.set(k, (A.get(k) || 0) + c); };
  for (const k of Object.keys(mon)) if (k[0] !== '_' && inP(k)) addM(mon[k], (o) => Object.entries(o || {}));
  for (const dm of remoteTaste.mon || []) {
    let used = false;
    for (const k of Object.keys(dm)) if (/^\d{4}-\d{2}$/.test(k) && inP(k)) { used = true; addM(dm[k], (o) => (Array.isArray(o) ? o : [])); }
    if (used) devs++;
  }
  // «всё время»: прослушивания до того, как появились итоги, — из счётчика дослушанного
  if (period === 'all') for (const [k, c] of Object.entries(plays)) if ((T.get(k) || 0) < c) T.set(k, c);
  const tracks = [...T.entries()].map(([k, c]) => [C.byKey.get(k), c]).filter((x) => x[0]).sort((a, b) => b[1] - a[1]);
  let arts;
  if (period === 'all') { const AA = new Map(); for (const [t, c] of tracks) for (const a of t.ars || [t.pa]) AA.set(a, (AA.get(a) || 0) + c); for (const [a, c] of A) if ((AA.get(a) || 0) < c) AA.set(a, c); arts = AA; } else arts = A;
  const artists = [...arts.entries()].map(([an, c]) => [artistByKey(an), c]).filter((x) => x[0]).sort((a, b) => b[1] - a[1]);
  return { sec: s, plays: n, tracks, artists, devs, since: mon._s || 0 };
}
export function startTasteSync() {
  loadTaste();
  setInterval(pushTaste, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pushTaste(); else loadTaste(); });
}

function cos(a, b) {
  if (!a || !b) return 0;
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) { na += v * v; const w = b.get(k); if (w) dot += v * w; }
  if (!dot) return 0;
  for (const v of b.values()) nb += v * v;
  return dot / Math.sqrt(na * nb);
}

// ---------- похожие артисты: общие жанры + общие темы-настроения ----------
const relMemo = new Map();
export function related(an, n = 6) {
  const p = profile();
  if (relMemo.has(an)) return relMemo.get(an).slice(0, n);
  const g = p.ag.get(an), tv = p.at.get(an);
  const out = [];
  if (g || tv) {
    for (const [bn, ar] of C.artists) {
      if (bn === an || ar.tracks.length < 3) continue;
      const s = cos(g, p.ag.get(bn)) + 1.2 * cos(tv, p.at.get(bn));
      if (s > 0.2) out.push([s + Math.min(p.aw.get(bn) || 0, 50) * 0.004, bn]);
    }
  }
  out.sort((a, b) => b[0] - a[0]);
  const res = out.slice(0, 20).map((x) => x[1]);
  relMemo.set(an, res);
  return res.slice(0, n);
}

function artistPool(an, cap = 60) {
  const a = artistByKey(an);
  if (!a) return [];
  const mine = a.tracks.filter((t) => t.src === 'g');
  const other = a.tracks.filter((t) => t.src !== 'g');
  // хиты по Deezer — в начало: иначе в первые cap треков большого артиста они могут не попасть
  const hits = topByName(a.name) ? artistHits(a, 10) : [];
  return uniq(hits.concat(mine, other)).slice(0, cap);
}
const uniq = (arr) => [...new Set(arr)];

function genreTracks(gk, cap = 1500) {
  const g = C.genres.get(gk);
  if (!g) return [];
  const out = [];
  // свежие альбомы первыми
  const albums = g.albums.slice().sort((a, b) => b.pid - a.pid);
  for (const al of albums) { for (const t of al.tracks) out.push(t); if (out.length >= cap) break; }
  return out;
}

export function topGenres(n = 6) {
  const p = profile();
  return [...p.gw.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]).filter((g) => C.genres.has(g)).slice(0, n);
}
// самые большие жанры канала — для того, кто ещё ничего не слушал
export function popularGenres(n = 6) {
  return [...C.genres.entries()].sort((a, b) => b[1].albums.length - a[1].albums.length).map((x) => x[0]).slice(0, n);
}
// своё: лайки, любимые альбомы и дослушанное этим человеком
function personalTracks() {
  const out = new Set(likedTracks().concat(savedAlbumTracks()));
  for (const k of Object.keys(plays)) { const t = C.byKey.get(k); if (t) out.add(t); }
  return [...out];
}
// Новичку показываем «выберите любимых артистов»: родственник, у которого ещё мало своего и меньше 3 подписок
export function needsOnboard() {
  if (ownerNow() || store.get(ukey('onb')) === '1') return false;
  return lib.follows.length < 3 && personalTracks().length < 15;
}
// кандидаты для выбора: самые «выкладываемые» артисты каналов, потом ваши
export function onboardArtists(n = 60) {
  const seen = new Set(), out = [];
  for (const t of popularTracks()) { if (!seen.has(t.pa)) { seen.add(t.pa); const a = C.artists.get(t.pa); if (a && !isBannedArtist(a.an)) out.push(a); } if (out.length >= n) break; }
  return out;
}
// «Моё» в медиатеке родственника: лайки, дослушанное и треки из его плейлистов (группа владельца — не его)
export function personalLibrary() {
  const ts = new Set(personalTracks());
  for (const p of lib.playlists) for (const k of p.tracks) { const t = C.byKey.get(k); if (t) ts.add(t); }
  const artists = new Set(), albums = new Set();
  for (const t of ts) {
    for (const an of t.ars) { const a = artistByKey(an); if (a) artists.add(a); }
    if (t.al) albums.add(t.al);
  }
  return { artists: [...artists], albums: [...albums] };
}
// артисты, которых человек реально слушает (у владельца — ещё и из его группы)
export function myTopArtists(n = 15) {
  const p = profile();
  const own = ownerNow();
  return [...p.aw.entries()]
    .filter(([an, w]) => { const a = C.artists.get(an); return a && a.main && (a.mine && own || w >= 6); })
    .sort((a, b) => b[1] - a[1]).slice(0, n).map(([an]) => C.artists.get(an));
}

// ---------- «Лучшее» у артиста ----------
// Сначала хиты артиста по Deezer (в их порядке), потом ваше: ♥ и что вы чаще дослушиваете.
// Одна песня — одна строка: версии («Remastered», «Live», другой альбом) склеиваются, берётся версия из группы, иначе из альбома.
const baseTitle = (s) => fold(String(s || '').replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '').replace(/\s+-\s+.*$/, ''));
function byTitle(a) {
  const own = a.tracks.filter((t) => !isBanned(t));
  const main = own.filter((t) => t.pa === a.an);
  const byT = new Map();
  for (const t of main.length ? main : own) {
    const b = baseTitle(t.t), c = byT.get(b);
    const rank = (x) => (x.src === 'g' ? 2 : 0) + (x.al ? 1 : 0);
    if (!c || rank(t) > rank(c)) byT.set(b, t);
  }
  return byT;
}
// только хиты по Deezer (то, что есть в каталоге), в их порядке
export function artistHits(a, n = 10) {
  const tops = topByName(a.name);
  if (!tops || !tops.length) return [];
  const byT = byTitle(a), out = [];
  for (const tt of tops) { const t = byT.get(fold(tt)); if (t && !out.includes(t)) out.push(t); if (out.length >= n) break; }
  return out;
}
export function artistBest(a, n = 10) {
  const byT = byTitle(a);
  const out = [], seen = new Set();
  const put = (t) => { if (t && !seen.has(t)) { seen.add(t); out.push(t); } };
  for (const tt of topByName(a.name) || []) { put(byT.get(fold(tt))); if (out.length >= n) return out; }
  const mine = [...byT.values()].map((t) => [t, (plays[t.key] || 0) + (isLikedT(t) ? 3 : 0)]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]);
  for (const [t] of mine) { put(t); if (out.length >= n) break; }
  return out;
}
const likedSet = () => new Set(likedTracks());
let lsMemo = null, lsKey = '';
function isLikedT(t) { const k = lib.likes.length + ':' + C.version; if (k !== lsKey) { lsKey = k; lsMemo = likedSet(); } return lsMemo.has(t); }
// есть ли хиты из Deezer (иначе «Лучшее» — только ваше) и догрузка их
export const bestHasHits = (a) => (topByName(a.name) || []).length > 0;
export const bestAsked = (a) => topByName(a.name) !== null;
export function loadBest(a) { return fetchTopByName(a.name, (nm) => fold(nm) === fold(a.name)); }

// ---------- похожие артисты: сначала Deezer (по поведению слушателей), иначе — по жанрам и темам ----------
// Имена Deezer сводятся к каталогу напрямую или через транслит («Kino» → «Кино»).
let foldIdx = null, foldVer = -1;
function byFold(name) {
  if (foldVer !== C.version) {
    foldIdx = new Map();
    for (const [an, a] of C.artists) if (a.main && a.tracks.length >= 3) { const f = fold(an); if (!foldIdx.has(f)) foldIdx.set(f, an); }
    foldVer = C.version;
  }
  return foldIdx.get(fold(name));
}
const simMemo = new Map();
let simVer = '';
export function similar(an, n = 6) {
  const a = C.artists.get(an);
  const r = a ? relCached(a.name) : null;
  const key = an + ':' + n;
  const ver = C.version + ':' + profKey;
  if (ver !== simVer) { simMemo.clear(); simVer = ver; }
  const m = simMemo.get(key);
  if (m && m.r === r) return m.out;
  const out = [];
  if (r) for (const [nm] of r) {
    const k0 = norm(nm), k = C.artists.has(k0) && C.artists.get(k0).tracks.length >= 3 ? k0 : byFold(nm);
    if (k && k !== an && !out.includes(k)) out.push(k);
    if (out.length >= n) break;
  }
  if (out.length < n) for (const k of related(an, n + 4)) { if (!out.includes(k) && k !== an) out.push(k); if (out.length >= n) break; }
  simMemo.set(key, { r, out });
  return out;
}

// ---------- догрузка из Deezer для волны: похожие на ваших артистов и хиты артистов волны ----------
// Не чаще раза в 10 минут; ответы — в dzRel/dzTop на неделю (CACHE.md). onDone — если что-то новое пришло.
let warmAt = 0, warmSig = '', warmJob = null;
function waveSeeds() {
  const p = profile();
  const rc = new Map();
  for (const k of hist.slice(-150)) { const t = C.byKey.get(k); if (t) rc.set(t.pa, (rc.get(t.pa) || 0) + 1); }
  const recentA = [...rc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]);
  const top = [...p.aw.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  return uniq(followedArtists().concat(recentA, top)).filter((an) => C.artists.has(an) && !isBannedArtist(an)).slice(0, 15);
}
export function warmWave(onDone) {
  if (warmJob) return warmJob;
  if (!C.full) return Promise.resolve(false);
  // те же артисты — не чаще раза в 10 минут; появились новые (подписались, выбрали при старте) — сразу
  const seeds = waveSeeds(), sig = seeds.join(',');
  if (!seeds.length || (sig === warmSig && Date.now() - warmAt < 10 * 60e3)) return Promise.resolve(false);
  warmAt = Date.now(); warmSig = sig;
  warmJob = (async () => {
    const names = seeds.map((an) => C.artists.get(an).name);
    const missRel = () => names.filter((nm) => !relCached(nm));
    const before = missRel().length;
    // prepare общий с «Открытиями недели»: если он был занят их запросами — повторяем для своих
    for (let i = 0; i < 2 && missRel().length; i++) await prepare(names, () => []).catch(() => false);
    // для «нового»: похожие на ваших любимых (как у «Открытий недели») и хиты рекомендованных
    const wkNames = wkBase().seeds.slice(0, 10).map((an) => C.artists.get(an).name);
    const missTop = () => dzTopIds().filter((id) => !topCached(id)).length;
    const beforeTop = missTop() + wkNames.filter((nm) => !relCached(nm)).length;
    for (let i = 0; i < 2 && missTop() + wkNames.filter((nm) => !relCached(nm)).length; i++) await prepare(wkNames, dzTopIds).catch(() => false);
    const dzChanged = missTop() + wkNames.filter((nm) => !relCached(nm)).length < beforeTop;
    // хиты: подписки и ваши артисты, затем похожие на первые 8
    const arts = uniq(seeds.concat(seeds.slice(0, 8).flatMap((an) => similar(an, 4)))).slice(0, 30).map((an) => C.artists.get(an)).filter(Boolean);
    const need = arts.filter((a) => topByName(a.name) === null);
    let i = 0;
    await Promise.all([0, 1, 2].map(async () => { while (i < need.length) await loadBest(need[i++]).catch(() => false); }));
    const changed = need.length > 0 || missRel().length < before || dzChanged;
    if (changed && onDone) onDone();
    return changed;
  })().finally(() => { warmJob = null; });
  return warmJob;
}

// ---------- режим волны: больше знакомого / баланс / больше нового ----------
// Хранится у человека на этом устройстве (localStorage `wmode`). Меняет доли частей волны: знакомые части ×2 или ×0.5.
export const waveMode = () => store.get(ukey('wmode')) || 'bal';
export function setWaveMode(m) { store.set(ukey('wmode'), m); }
function modeParts(parts) {
  const m = waveMode();
  const k = m === 'fam' ? 2 : m === 'new' ? 0.5 : 1;
  const L = partLearn(parts);
  return parts.map((x) => ({ ...x, p0: x.p, p: x.p * (x.fam ? k : 1 / k) * (L.get(x.id) || 1) }));
}
// Волна учится по частям: часть, которую вы дослушиваете чаще остальных, получает долю больше (до ×2),
// которую пропускаете — меньше (до ×0.5, совсем не пропадает: иначе нечем узнать, что вкус поменялся).
// Считается только часть, по которой набралось ≥ 8 треков (stats.js: wstat)
const PART_MIN = 8;
function partLearn(parts) {
  const rate = new Map();
  for (const x of parts) { const w = x.id && wstat[x.id]; if (w && w.ok + w.sk >= PART_MIN) rate.set(x.id, (w.ok + 1) / (w.ok + w.sk + 2)); }
  const out = new Map();
  if (rate.size < 2) return out;
  const avg = [...rate.values()].reduce((a, b) => a + b, 0) / rate.size;
  for (const [id, r] of rate) out.set(id, Math.max(0.5, Math.min(2, r / avg)));
  return out;
}
// для лога: «группа 38% (дослушано 12 из 14) · новое 9% (3 из 11)…»
const PART_NAME = { lib: 'группа', liked: '♥', fol: 'подписки', near: 'похожее', disc: 'новое', mine: 'своё', family: 'популярное в семье' };
export function partsInfo(parts) {
  if (!parts) return '';
  const tot = parts.reduce((a, x) => a + (x.list.length ? x.p : 0), 0) || 1;
  return parts.filter((x) => x.list.length).map((x) => { const w = wstat[x.id]; return (PART_NAME[x.id] || x.id) + (x.dz != null ? ' (' + (x.dz >= DISC_MIN ? 'Deezer: ' + x.dz + ' артистов' : 'по жанрам' + (x.dz ? ' + Deezer ' + x.dz : '')) + ')' : '') + ' ' + Math.round((x.p / tot) * 100) + '%' + (w ? ' (дослушано ' + Math.round(w.ok) + ' из ' + Math.round(w.ok + w.sk) + ')' : ''); }).join(' · ');
}
// хиты по Deezer у артистов этих треков — в перемешке весят больше (×2.5)
function hitSet(lists) {
  const ans = new Set();
  for (const l of lists) for (const t of l) ans.add(t.pa);
  const out = new Set();
  for (const an of ans) { const a = C.artists.get(an); if (a && topByName(a.name)) for (const t of artistHits(a, 10)) out.add(t.key); }
  return out;
}

// Чистка волны (по просьбе владельца): без концертных записей, интро/скитов и треков короче минуты;
// одна песня — в одной версии (♥ > студийная > из группы > из альбома, а не сборника), иначе «Старый крысолов»
// звучал дважды за полчаса: студийный и Live
const LIVE_T = /[([][^)\]]*(?<![\p{L}])(live|концерт)(?![\p{L}])/iu, LIVE_AL = /\blive\b|концерт|unplugged/i;
const JUNK_T = /^\s*(intro|outro|interlude|skit|интро|аутро|вступление|скит)(?![\p{L}])|[([]\s*(intro|outro|skit|интро|скит)\s*[)\]]/iu;
const ALT_T = /[([][^)\]]*(piano|acoustic|акустик|instrumental|инструментал|remix|ремикс|вариант|demo|демо|karaoke|минус|radio edit|version|версия|бонус|bonus)/i;
export const isLiveT = (t) => LIVE_T.test(t.t) || !!(t.al && (t.al.rt === 5 || LIVE_AL.test(t.al.title || '')));
const songKey = (t) => t.pa + '|' + norm(t.t.replace(/\s*[([][^)\]]*[)\]]/g, ''));
function waveClean(lists) {
  const liked = new Set(likedTracks());
  const rank = (t) => (liked.has(t) ? 8 : 0) + (ALT_T.test(t.t) ? 0 : 4) + (t.src === 'g' ? 2 : 0) + (t.al && t.al.rt !== 4 ? 1 : 0);
  const best = new Map();
  for (const l of lists) for (const t of l) {
    if ((t.d && t.d < 60) || JUNK_T.test(t.t) || isLiveT(t)) continue;
    const k = songKey(t), c = best.get(k);
    if (!c || rank(t) > rank(c)) best.set(k, t);
  }
  const keep = new Set(best.values());
  return lists.map((l) => l.filter((t) => keep.has(t)));
}

// «Новое» в волне: незнакомые вам артисты, которых Deezer советует по вашим любимым («фанаты этого слушают и …»,
// как «Открытия недели»), а не случайные треки ваших жанров по подписям альбомов («жанр тот, но не то»).
// У каждого — его популярные по Deezer треки, которых вы не слышали: у 15 самых рекомендуемых до 3, у остальных до 2.
// ok — набралось ≥ 12 таких артистов; иначе (Deezer недоступен, мало ваших любимых) волна добирает по жанрам, как раньше
const DISC_ART = 40, DISC_MIN = 12;
function dzDiscovery() {
  const b = wkBase();
  const { sc, id } = dzCands(b);
  const arts = [...sc.entries()].sort((x, y) => y[1] - x[1]).slice(0, DISC_ART).map((x) => x[0]);
  const out = [];
  let n = 0;
  arts.forEach((an, i) => {
    const a = C.artists.get(an), per = i < 15 ? 3 : 2;
    const pool = a.tracks.filter(b.ok), list = [];
    for (const tt of topCached(id.get(an)) || []) {
      const t = pool.find((x) => norm(x.t) === tt && !list.includes(x));
      if (t) list.push(t);
      if (list.length >= per) break;
    }
    // хитов Deezer ещё нет в памяти (догрузит warmWave) — пока треки из альбомов артиста
    if (!list.length) for (const t of pool) { if (t.al) list.push(t); if (list.length >= per) break; }
    if (list.length) { out.push(...list); n++; }
  });
  return { list: out, n, ok: n >= DISC_MIN };
}

// ---------- пулы для плеера ----------
// Возвращает {list, parts}. parts — доли: из какой части брать следующий трек
export function resolveMix(desc) {
  const p = profile();
  switch (desc.type) {
    case 'wave': {
      const own = ownerNow();
      const liked = uniq(likedTracks().concat(savedAlbumTracks()));
      if (own) {
        const library = C.tracks.filter((t) => t.src === 'g');
        const myArtists = new Set([...p.aw.keys()].filter((a) => (C.artists.get(a) || {}).mine));
        const disc = [];
        for (const g of topGenres(5)) for (const t of genreTracks(g, 400)) if (!myArtists.has(t.pa)) disc.push(t);
        const dz = dzDiscovery(), discovery = dz.ok ? dz.list : uniq(dz.list.concat(disc));
        // похожее на то, что вы слушали в последнее время (последние 150 прослушиваний), в том числе не из группы
        const rc = new Map();
        for (const k of hist.slice(-150)) { const t = C.byKey.get(k); if (t) rc.set(t.pa, (rc.get(t.pa) || 0) + 1); }
        const recentA = [...rc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]);
        const near = uniq(recentA.flatMap((an) => artistPool(an, 30).concat(similar(an, 4).flatMap((r) => artistPool(r, 25)))));
        const [library2, liked2, fol, near2, discovery2] = waveClean([library, liked, followPool(), near, discovery]);
        const parts = modeParts([{ id: 'lib', list: library2, p: 0.5, fam: 1 }, { id: 'liked', list: liked2, p: 0.2, fam: 1 }, { id: 'fol', list: fol, p: 0.15, fam: 1 }, { id: 'near', list: near2, p: 0.15 }, { id: 'disc', list: discovery2, p: 0.15, dz: dz.n }].filter((x) => x.list.length));
        return { list: uniq(library2.concat(liked2, fol, near2, discovery2)), parts, hits: hitSet([fol, near2]) };
      }
      // родственник: своё + подписки + похожее на своё; пока ничего нет — популярные жанры канала и популярное.
      const gs = topGenres(5).length ? topGenres(5) : popularGenres(6), dz = dzDiscovery();
      // Подписки — отдельная часть поверх прежних долей (без подписок волна та же; с ними ~26–42%): артист с 300 треками иначе утопил бы «своё»
      const [mineL, fol, near, discovery, family] = waveClean([personalTracks(), followPool(), uniq([...p.aw.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).flatMap(([an]) => similar(an, 4)).flatMap((r) => artistPool(r, 30))), dz.ok ? dz.list : uniq(dz.list.concat(gs.flatMap((g) => genreTracks(g, 300)))), popularTracks()]);
      const parts = mineL.length >= 15
        ? [{ id: 'mine', list: mineL, p: 0.5, fam: 1 }, { id: 'fol', list: fol, p: 0.35, fam: 1 }, { id: 'near', list: near, p: 0.3 }, { id: 'disc', list: discovery, p: 0.2, dz: dz.n }]
        : [{ id: 'mine', list: mineL, p: 0.3, fam: 1 }, { id: 'fol', list: fol, p: 0.5, fam: 1 }, { id: 'near', list: near, p: 0.2 }, { id: 'disc', list: discovery, p: 0.35, dz: dz.n }, { id: 'family', list: family, p: 0.15 }];
      const ps = modeParts(parts.filter((x) => x.list.length));
      return { list: uniq(ps.flatMap((x) => x.list)), parts: ps, hits: hitSet([fol, near]) };
    }
    case 'amix': {
      const rel = similar(desc.id, 6);
      const core = artistPool(desc.id, 80);
      const near = uniq(rel.flatMap((r) => artistPool(r, 40)));
      return { list: uniq(core.concat(near)), parts: [{ list: core, p: 0.45 }, { list: near, p: 0.55 }].filter((x) => x.list.length), hits: hitSet([core, near]) };
    }
    case 'gmix': {
      const ch = genreTracks(desc.id, 1500);
      const ofGenre = (t) => (p.ag.get(t.pa) || new Map()).has(desc.id);
      const mine = ownerNow() ? C.tracks.filter((t) => t.src === 'g' && ofGenre(t)) : personalTracks().filter(ofGenre);
      return { list: uniq(mine.concat(ch)), parts: [{ list: mine, p: 0.4 }, { list: ch, p: 0.6 }].filter((x) => x.list.length) };
    }
    case 'radio': {
      const t = C.byKey.get(desc.id);
      if (!t) return { list: [] };
      const core = uniq(t.ars.flatMap((a) => artistPool(a, 60)));
      const near = uniq(similar(t.pa, 6).flatMap((r) => artistPool(r, 40)));
      const gen = t.al ? uniq(t.al.genres.flatMap((g) => genreTracks(g.toLowerCase(), 300))) : [];
      const parts = [{ list: core, p: 0.35 }, { list: near, p: 0.45 }, { list: gen, p: 0.2 }].filter((x) => x.list.length);
      return { list: uniq([t].concat(core, near, gen)), parts, first: t, hits: hitSet([core, near]) };
    }
    case 'forgot': return { list: forgotten() };
    default: return null;
  }
}

// Давно не слушали: то, что вы дослушивали или лайкали, но не включали 3+ недели
export function forgotten() {
  const now = Date.now() / 1000;
  const recentSet = new Set(hist.slice(-400));
  const out = [];
  const cand = new Set(likedTracks());
  for (const k of Object.keys(plays)) { const t = C.byKey.get(k); if (t) cand.add(t); }
  for (const t of cand) {
    const lp = lastPlayed[t.key] || 0;
    if (!recentSet.has(t.key) && (!lp || now - lp > 21 * 86400)) out.push(t);
  }
  return out;
}

// ---------- «Открытия недели» ----------
// 30 треков, которых вы ещё не слышали, у артистов, похожих на ваших любимых, но вам незнакомых.
// «Похожих» берём у Deezer (по поведению слушателей: «фанаты этого также слушают») — жанровые метки каталога
// давали «жанр тот, но не то». Чем больше ваших любимых советуют артиста, тем он выше. От артиста —
// его самые популярные по Deezer треки (1, при нехватке 2), а не случайные. Deezer недоступен — по-старому, по жанрам.
// Подборка постоянна всю неделю (с понедельника): ключи треков — в localStorage `pick:weekly` (см. CACHE.md).
const weekKey = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const WK_V = 2, WK_N = 30;
let wkMemo = null, wkJob = null, dzTried = false;
function wkBase() {
  const p = profile();
  const heard = new Set(hist);
  for (const k of Object.keys(plays)) heard.add(k);
  for (const t of likedTracks()) heard.add(t.key);
  // знакомые артисты: заметный вес во вкусе или звучали в истории
  const known = new Set();
  for (const [an, w] of p.aw) if (w >= 2) known.add(an);
  for (const k of hist) { const t = C.byKey.get(k); if (t) for (const a of t.ars) known.add(a); }
  const bad = (an) => known.has(an) || isBannedArtist(an) || p.skipA.has(an);
  const seeds = [...p.aw.entries()].filter(([an]) => C.artists.has(an)).sort((a, b) => b[1] - a[1]).slice(0, 15).map((x) => x[0]);
  const ok = (t) => !heard.has(t.key) && !isBanned(t) && (!t.d || (t.d >= 60 && t.d <= 900));
  return { heard, bad, seeds, ok };
}
// кандидаты от Deezer: артист каталога → очки (сумма по вашим любимым, ближние в списке Deezer весят больше) и id в Deezer
function dzCands(b) {
  const sc = new Map(), id = new Map();
  b.seeds.slice(0, 10).forEach((an, i) => {
    const r = relCached(C.artists.get(an).name);
    if (r) r.forEach(([nm, did], j) => {
      const ar = C.artists.get(norm(nm));
      if (!ar || b.bad(ar.an)) return;
      sc.set(ar.an, (sc.get(ar.an) || 0) + (1 - i / 20) / (1 + j * 0.15));
      id.set(ar.an, did);
    });
  });
  return { sc, id };
}
const dzTopIds = () => { const { sc, id } = dzCands(wkBase()); return [...sc.entries()].sort((x, y) => y[1] - x[1]).slice(0, 45).map(([an]) => id.get(an)); };
function computeWeekly(wk) {
  const b = wkBase();
  const seed = hash(wk);
  const jit = (an) => 0.75 + (hash(seed + ':' + an) % 1000) / 2000; // ×0.75…1.25: каждую неделю немного другой состав
  const out = [], used = new Set(), per = new Map();
  const { sc, id } = dzCands(b);
  const dzList = [...sc.entries()].map(([an, v]) => [an, v * jit(an)]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
  // у каждого артиста — его популярные по Deezer треки, которые есть в каталоге и вы их не слышали
  const tops = new Map();
  for (const an of dzList) {
    const titles = topCached(id.get(an));
    if (!titles) continue;
    const pool = C.artists.get(an).tracks.filter(b.ok);
    const seen = new Set(), list = [];
    for (const tt of titles) {
      const t = pool.find((x) => !seen.has(x.key) && norm(x.t) === tt);
      if (t) { seen.add(t.key); list.push(t); }
    }
    if (list.length) tops.set(an, list);
  }
  for (let round = 0; round < 2 && out.length < WK_N; round++) {
    for (const an of dzList) {
      const l = tops.get(an);
      if (!l || !l[round] || used.has(l[round].key)) continue;
      out.push(l[round]); used.add(l[round].key); per.set(an, (per.get(an) || 0) + 1);
      if (out.length >= WK_N) break;
    }
  }
  const src = out.length >= 10 ? 'dz' : 'tags';
  if (out.length < WK_N) {
    // добор (или весь список, если Deezer недоступен): похожие по жанровым меткам, по одному треку
    const ts = new Map();
    b.seeds.forEach((an, i) => related(an, 20).forEach((r, j) => {
      if (!b.bad(r) && !per.has(r)) ts.set(r, (ts.get(r) || 0) + (1 - i / 30) / (1 + j * 0.3));
    }));
    if (ts.size < 45) for (const g of topGenres(5)) for (const t of genreTracks(g, 400)) if (!ts.has(t.pa) && !b.bad(t.pa) && !per.has(t.pa)) ts.set(t.pa, 0.05);
    const cands = [...ts.entries()].map(([an, v]) => [an, v * jit(an)]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
    for (const an of cands) {
      if (out.length >= WK_N) break;
      const a = C.artists.get(an);
      if (!a) continue;
      const pool = a.tracks.filter(b.ok);
      if (!pool.length) continue;
      const inAl = pool.filter((t) => t.al);
      const src2 = inAl.length ? inAl : pool;
      out.push(src2[hash(wk + an) % src2.length]);
    }
  }
  return { list: out, src };
}
function wkFinish(wk, own) {
  const t0 = performance.now();
  const r = computeWeekly(wk);
  log('«Открытия недели»: ' + r.list.length + ' треков' + (r.src === 'dz' ? ' (похожие от Deezer)' : ' (по жанрам)') + ' за ' + Math.round(performance.now() - t0) + ' мс');
  wkMemo = { wk, own, list: r.list, src: r.src };
  if (r.list.length) store.setJson('pick:weekly', { v: WK_V, wk, own, src: r.src, list: r.list.map((t) => t.key) });
  return r.list;
}
// спросить Deezer (что не в памяти) и пересчитать; later() — когда готово
function wkUpgrade(wk, own, later) {
  if (wkJob || dzTried) return;
  dzTried = true;
  const names = wkBase().seeds.slice(0, 10).map((an) => C.artists.get(an).name);
  wkJob = prepare(names, dzTopIds).catch(() => false).then(() => {
    wkJob = null;
    if (weekKey() !== wk) return;
    wkFinish(wk, own);
    if (later) later();
  });
}
// → список треков, или null пока каталог не готов (или идёт первый запрос к Deezer)
// later — функция: долгий расчёт не делаем во время отрисовки, а чуть позже, потом зовём later()
export function weekly(later) {
  const wk = weekKey(), own = ownerNow() ? 1 : 0;
  const okB = (t) => !isBanned(t);
  if (wkMemo && wkMemo.wk === wk && wkMemo.own === own) {
    if (later && wkMemo.src !== 'dz') wkUpgrade(wk, own, later);
    return wkMemo.list.filter(okB);
  }
  const s = store.json('pick:weekly', null);
  if (s && s.v === WK_V && s.wk === wk && s.own === own && s.list.length) {
    const list = s.list.map((k) => C.byKey.get(k)).filter(Boolean);
    if (list.length >= s.list.length * 0.8 || C.full) {
      if (C.full) { wkMemo = { wk, own, list, src: s.src }; if (later && s.src !== 'dz') wkUpgrade(wk, own, later); }
      return list.filter(okB);
    }
  }
  if (!C.full || (!C.genres.size && performance.now() < 20000)) return null; // без жанров добор бедный — ждём их, но не дольше 20 с
  if (later && !dzTried) { wkUpgrade(wk, own, later); return null; }
  return wkFinish(wk, own).filter(okB);
}

// ---------- что показать на главной ----------
// Главная не должна прыгать: пока каталог читается — заглушки (null), потом выбор фиксируется до конца запуска.
// При следующем запуске он пересчитывается, если вы с тех пор что-то слушали или лайкали (иначе — тот же весь день).
// Хранится в localStorage `pick:home`, `pick:genres` — по одному короткому списку, см. CACHE.md.
// Считаем только когда прочитаны жанры каталога канала (без них «похожие» пустые и миксы выходят бедными),
// но не ждём дольше 20 с.
const dayKey = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const picks = {};
const tasteSig = () => hist.length + ':' + (hist[hist.length - 1] || '') + ':' + lib.likes.length;
function stable(name, compute, ok) {
  const own = ownerNow() ? 1 : 0;
  if (!C.full) {
    // каталог ещё читается с диска (секунды): сегодняшний выбор уже сохранён — показываем его сразу,
    // если все его артисты уже известны (обычно это артисты группы — она читается первой)
    if (picks[name]) return picks[name].list.filter(ok);
    const s = store.json('pick:' + name, null);
    return s && s.day === dayKey() && s.own === own && s.sig === tasteSig() && s.list.length && s.list.every(ok) ? s.list : null;
  }
  let p = picks[name];
  if (!p || p.own !== own) { // за один запуск выбор не меняется (даже после полуночи)
    const s = store.json('pick:' + name, null);
    if (s && s.day === dayKey() && s.own === own && s.sig === tasteSig() && s.list.some(ok)) p = s;
    else {
      if (!C.genres.size && performance.now() < 20000) return null;
      p = { day: dayKey(), own, sig: tasteSig(), list: compute() };
      if (p.list.length) store.setJson('pick:' + name, p);
    }
    if (p.list.length) picks[name] = p; // пустой не фиксируем: появятся, когда будет из чего
  }
  return p.list.filter(ok);
}
function computeHome() {
  const p = profile();
  const own = ownerNow();
  const artists = [...p.aw.entries()]
    .filter(([an, w]) => { const a = C.artists.get(an); return a && a.tracks.length >= 5 && (a.mine && own || w >= 6); })
    .sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const chosen = [], covered = new Set();
  for (const an of artists) {
    if (covered.has(an)) continue;
    const rel = related(an, 6);
    const a = C.artists.get(an);
    chosen.push({ an, sub: rel.length ? 'и ' + rel.slice(0, 2).map((r) => C.artists.get(r).name).join(', ') : 'и похожие', cov: a.albums && a.albums[0] ? a.albums[0].key : '' });
    covered.add(an); rel.slice(0, 2).forEach((r) => covered.add(r));
    if (chosen.length >= 8) break;
  }
  return chosen;
}
export function homeMixes() {
  const list = stable('home', computeHome, (x) => C.artists.has(x.an));
  return list && list.map((x) => {
    const a = C.artists.get(x.an);
    return { desc: { type: 'amix', id: x.an, title: 'Микс: ' + a.name }, title: 'Микс: ' + a.name, sub: x.sub, coverOf: (x.cov && C.albums.get(x.cov)) || a };
  });
}
export function genreMixes() {
  const list = stable('genres', () => { const gs = topGenres(6); return (gs.length ? gs : popularGenres(6)).map((gk) => ({ gk, cov: (C.genres.get(gk).albums[0] || {}).key || '' })); }, (x) => C.genres.has(x.gk));
  return list && list.map(({ gk, cov }) => ({
    desc: { type: 'gmix', id: gk, title: '#' + C.genres.get(gk).name + ' микс' },
    title: C.genres.get(gk).name, sub: 'жанровый микс', coverOf: (cov && C.albums.get(cov)) || C.genres.get(gk).albums[0], gk,
  }));
}
// только clubfanlossless: номера постов разных каналов несравнимы, а musicbox161 давно не пополняется
// ---------- подписки на артистов ----------
// Самый свежий пост каждого источника — «отметка»: всё, что выше неё, появилось после (id постов растут).
let hiVer = -1, hiMemo = {};
export function catalogHi() {
  if (hiVer === C.version) return hiMemo;
  const m = {};
  for (const t of C.tracks) if (!(m[t.src] >= t.id)) m[t.src] = t.id;
  hiVer = C.version; hiMemo = m;
  return m;
}
const isNewPost = (src, id) => lib.fseen[src] != null && id > lib.fseen[src];
// Лента подписок: альбомы и отдельные треки артистов, на которых подписаны. Сначала новое (появилось после
// последнего просмотра ленты), потом — по году альбома, свежие сверху. {al | t, a: артист, isNew}
let feedKey = '', feedMemo = [];
const COMP_RE = /^(va|v a|various|various artists|сборник|разные|разные исполнители)\b/;
const isCompAlbum = (al) => al.rt === 4 || COMP_RE.test(norm(al.artist || ''));
export function followFeed(limit = 60) {
  const k = C.version + '|' + lib.follows.map((f) => f.an).join(',') + '|' + JSON.stringify(lib.fseen);
  if (k !== feedKey) {
    const out = [], seen = new Set();
    for (const f of lib.follows) {
      const a = artistByKey(f.an);
      if (!a) continue;
      const inAl = new Set();
      for (const al of a.albums) {
        if (seen.has(al)) continue;
        seen.add(al);
        // сборники разных исполнителей («VA-500 лучших песен…») — не новинка артиста, в ленту не берём
        if (isCompAlbum(al)) continue;
        let top = 0;
        for (const t of al.tracks) { inAl.add(t); if (t.id > top) top = t.id; }
        out.push({ al, a, isNew: isNewPost(al.src, top), year: +al.year || 0, top });
      }
      // треки без альбома (из группы, из чата); трек из чужого сборника и так виден в том альбоме
      for (const t of a.tracks) if (!inAl.has(t) && !t.al && !seen.has(t)) { seen.add(t); out.push({ t, a, isNew: isNewPost(t.src, t.id), year: 0, top: t.id }); }
    }
    out.sort((x, y) => y.isNew - x.isNew || y.year - x.year || y.top - x.top);
    feedKey = k; feedMemo = out;
  }
  return feedMemo.slice(0, limit);
}
export const followNewCount = () => followFeed(100000).filter((x) => x.isNew).length;
// для «Слушать новинки»: сначала новое, потом свежие альбомы — не больше 300 треков
export function followTracks() {
  const out = [];
  for (const x of followFeed(200)) { for (const t of x.al ? x.al.tracks : [x.t]) out.push(t); if (out.length >= 300) break; }
  return out;
}

export function newAlbums(n = 20) {
  return [...C.albums.values()].filter((a) => a.src === 'c').sort((a, b) => b.pid - a.pid).slice(0, n);
}
export function dailySeed() { const d = new Date(); return hash(d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate()); }

// ---------- фильтр «Случайно» ----------
// f = { src: 'all'|'g'|'c' ('c' — оба канала: clubfanlossless и musicbox161), genres: [ключ жанра], dec: [1980, …], fresh: bool }
// Жанр трека — из подписи его альбома в канале; у треков группы и треков без жанра — жанры их артиста (по альбомам канала).
// Год — только у альбомов канала: с выбранным десятилетием треки без года не проходят.
export function filterTracks(f) {
  const p = profile();
  const gs = new Set(f.genres || []);
  const ds = new Set((f.dec || []).map(Number));
  const out = [];
  for (const t of C.tracks) {
    if (f.src === 'g' && t.src !== 'g') continue;
    if (f.src === 'c' && t.src === 'g') continue;
    if (f.fresh && (plays[t.key] || lastPlayed[t.key])) continue;
    if (ds.size) {
      const y = t.al && parseInt(t.al.year, 10);
      if (!y || !ds.has(Math.floor(y / 10) * 10)) continue;
    }
    if (gs.size) {
      let ok = false;
      const ag = t.al && t.al.genres.length ? null : p.ag.get(t.pa);
      if (ag) { for (const g of gs) if (ag.has(g)) { ok = true; break; } }
      else if (t.al) { for (const g of t.al.genres) if (gs.has(g.toLowerCase())) { ok = true; break; } }
      if (!ok) continue;
    }
    out.push(t);
  }
  return out;
}
export function filterTitle(f) {
  const parts = [];
  if (f.genres && f.genres.length) parts.push(f.genres.map((g) => '#' + ((C.genres.get(g) || {}).name || g)).join(' '));
  if (f.dec && f.dec.length) parts.push(f.dec.map((d) => (d % 100 === 0 ? d : d % 100) + '-е').join(', '));
  if (f.src === 'g') parts.push('моя музыка'); else if (f.src === 'c') parts.push('каналы');
  if (f.fresh) parts.push('новое');
  return parts.join(' · ') || 'Вся музыка';
}

// ---------- «Популярное» (главная у родственников вместо музыки и подборок группы) ----------
// Общей статистики прослушиваний нет, просмотров постов в каталоге тоже. Мерило популярности — канал:
// чем больше у исполнителя альбомов в каналах, тем чаще его выкладывают. Берём 200 таких, до 40 треков у каждого.
let popKey = '', popList = [];
export function popularTracks() {
  if (popKey === String(C.version)) return popList;
  const ars = [...C.artists.values()]
    .filter((a) => a.albums.length && !/^(va|various|сборник)/.test(a.an))
    .map((a) => [a, a.albums.filter((al) => al.src !== 'g').length])
    .filter((x) => x[1] > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 200);
  const out = [];
  for (const [a] of ars) {
    let n = 0;
    for (const t of a.tracks) { if (t.src !== 'g' && t.pa === a.an) { out.push(t); if (++n >= 40) break; } }
  }
  popKey = String(C.version); popList = out;
  return out;
}
