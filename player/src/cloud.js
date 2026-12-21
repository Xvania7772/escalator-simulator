// Лайки и плейлисты: Telegram CloudStorage (переживает переустановку) + локальная копия
import { tg, store, log, ukey, APP } from './util.js';

const CS = tg && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9') ? tg.CloudStorage : null;
const CHUNK = 4000;

function csGet(keys) {
  return new Promise((res) => {
    try { CS.getItems(keys, (err, v) => res(err ? null : v)); } catch (e) { res(null); }
  });
}
function csSet(k, v) {
  return new Promise((res) => { try { CS.setItem(k, v, (err) => res(!err)); } catch (e) { res(false); } });
}
function csDel(keys) {
  return new Promise((res) => { try { CS.removeItems(keys, () => res()); } catch (e) { res(); } });
}

// Значение произвольной длины хранится как name = число кусков, name_0..name_n
export async function cloudRead(name) {
  if (!CS) return null;
  const head = await csGet([name]);
  if (!head || !head[name]) return null;
  const n = parseInt(head[name], 10);
  if (!n) return '';
  const keys = Array.from({ length: n }, (_, i) => name + '_' + i);
  const parts = await csGet(keys);
  if (!parts) return null;
  return keys.map((k) => parts[k] || '').join('');
}
export async function cloudWrite(name, value) {
  if (!CS) return;
  const n = Math.ceil(value.length / CHUNK);
  for (let i = 0; i < n; i++) await csSet(name + '_' + i, value.slice(i * CHUNK, (i + 1) * CHUNK));
  const old = parseInt(((await csGet([name])) || {})[name] || '0', 10);
  await csSet(name, String(n));
  if (old > n) await csDel(Array.from({ length: old - n }, (_, i) => name + '_' + (n + i)));
}

export async function cloudRemove(name) {
  if (!CS) return;
  const n = parseInt(((await csGet([name])) || {})[name] || '0', 10);
  await csDel([name].concat(Array.from({ length: n }, (_, i) => name + '_' + i)));
}

// ---------- модель ----------
export const lib = {
  likes: [],      // ключи треков
  unlikes: [],    // треки из темы «Любимое», которые сняли с лайка
  playlists: [],  // {id, name, tracks:[ключи], created}
  follows: [],    // подписки на артистов: {an: ключ артиста, name, at: когда подписались (мс)}
  albums: [],     // любимые альбомы: {k: ключ альбома, at: когда добавили (мс)}
  fseen: {},      // до какого поста (по источникам: c, m, h, a, g) новинки подписок уже видели
  ban: { t: [], a: [] }, // «Не нравится»: ключи треков и {an, name} артистов — не попадают в миксы, радио и перемешку
};
const listeners = new Set();
export function onLib(fn) { listeners.add(fn); }
function emit() { listeners.forEach((f) => f()); }

function serialize() { return JSON.stringify({ v: 1, likes: lib.likes, unlikes: lib.unlikes, playlists: lib.playlists, follows: lib.follows, albums: lib.albums, fseen: lib.fseen, ban: lib.ban }); }
function apply(j) {
  if (!j || j.v !== 1) return false;
  lib.likes = j.likes || []; lib.unlikes = j.unlikes || []; lib.playlists = j.playlists || [];
  lib.follows = j.follows || []; lib.fseen = j.fseen || {}; lib.albums = j.albums || [];
  lib.ban = { t: (j.ban && j.ban.t) || [], a: (j.ban && j.ban.a) || [] }; banVer++;
  return true;
}

export async function loadLib() {
  apply(store.json(ukey('lib'), null));
  emit();
  try {
    const s = await cloudRead('lib');
    if (s) {
      const j = JSON.parse(s);
      if (apply(j)) { store.set(ukey('lib'), s); log('плейлисты загружены из облака Telegram'); emit(); }
    } else if (CS && (lib.likes.length || lib.playlists.length)) {
      await cloudWrite('lib', serialize());
    }
  } catch (e) { log('облако: ' + e.message); }
  if (!CS) log(APP ? 'лайки и плейлисты — общие с плеером в Telegram, сверяются, когда есть сеть' : 'CloudStorage недоступен — плейлисты только на этом устройстве');
}

// Сверка с приложением на экране «Домой» (libsync.js): снимок, замена извне и сигнал «изменили»
let saveHook = null;
export const onSaveLib = (f) => { saveHook = f; };
export const libSnapshot = () => JSON.parse(serialize());
export function replaceLib(j) {
  if (!apply(j)) return;
  const s = serialize();
  store.set(ukey('lib'), s);
  emit();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => cloudWrite('lib', s).catch(() => {}), 800);
}
// настройка человека в облаке Telegram — видят все его устройства
export const cloudFlag = async (k) => (CS ? ((await csGet([k])) || {})[k] || '' : '');
export const setCloudFlag = (k, v) => (CS ? csSet(k, v) : Promise.resolve(false));

let saveTimer = null;
export function saveLib() {
  const s = serialize();
  store.set(ukey('lib'), s);
  emit();
  if (saveHook) saveHook();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => cloudWrite('lib', s).catch(() => {}), 800);
}

export function newPlaylist(name) {
  const p = { id: Date.now().toString(36), name, tracks: [], created: Date.now() };
  lib.playlists.unshift(p);
  saveLib();
  return p;
}
export function addToPlaylist(p, key) {
  if (!p.tracks.includes(key)) { p.tracks.push(key); saveLib(); return true; }
  return false;
}
export function removeFromPlaylist(p, key) { p.tracks = p.tracks.filter((k) => k !== key); saveLib(); }
export function deletePlaylist(p) { lib.playlists = lib.playlists.filter((x) => x !== p); saveLib(); }
export function renamePlaylist(p, name) { p.name = name; saveLib(); }

// ---------- подписки на артистов ----------
// Хранятся вместе с лайками в облаке Telegram (у каждого человека своё): ~60 байт на подписку,
// не больше FOLLOW_MAX — чтобы запись «lib» не разрасталась (облако даёт 1024 ключа по 4 КБ).
export const FOLLOW_MAX = 300;
export const isFollowed = (an) => lib.follows.some((f) => f.an === an);
export function follow(an, name, hi) {
  if (isFollowed(an)) return false;
  if (lib.follows.length >= FOLLOW_MAX) return null;
  // первая подписка: «новым» считается то, что появится с этой минуты (а не весь каталог)
  if (!Object.keys(lib.fseen).length && hi) lib.fseen = { ...hi };
  lib.follows.unshift({ an, name, at: Date.now() });
  saveLib();
  return true;
}
export function unfollow(an) { lib.follows = lib.follows.filter((f) => f.an !== an); saveLib(); }
// «видели» — тихо, без перерисовки: метки «новое» на открытой ленте не должны пропасть у человека на глазах
export function markFollowsSeen(hi) {
  lib.fseen = { ...lib.fseen, ...hi };
  const v = serialize();
  store.set(ukey('lib'), v);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => cloudWrite('lib', v).catch(() => {}), 800);
}

// ---------- любимые альбомы ----------
// В той же записи «lib» (облако, у каждого своё): ~30 байт на альбом, не больше ALBUM_MAX.
export const ALBUM_MAX = 300;
// alt — прежние ключи склеенного альбома (catalog.js, mergeSameAlbums): лайк, поставленный по ним, тоже засчитан
export const isSavedAlbum = (k, alt) => lib.albums.some((x) => x.k === k || (alt && alt.includes(x.k)));
export function saveAlbum(k) {
  if (isSavedAlbum(k)) return false;
  if (lib.albums.length >= ALBUM_MAX) return null;
  lib.albums.unshift({ k, at: Date.now() });
  saveLib();
  return true;
}
export function unsaveAlbum(k, alt) { lib.albums = lib.albums.filter((x) => x.k !== k && !(alt && alt.includes(x.k))); saveLib(); }

// ---------- «Не нравится» ----------
// Тоже в записи «lib» (облако, у каждого своё). Пределы: BAN_T треков (~15 КБ) и BAN_A артистов —
// при переполнении забывается самое старое. Что скрыто — видно и возвращается в «Настройки → Не нравится».
export const BAN_T = 1000, BAN_A = 200;
let banVer = 0, banSets = null;
function sets() {
  if (!banSets || banSets.v !== banVer) banSets = { v: banVer, t: new Set(lib.ban.t), a: new Set(lib.ban.a.map((x) => x.an)) };
  return banSets;
}
export const isBannedArtist = (an) => sets().a.has(an);
export const isBannedTrack = (key) => sets().t.has(key);
export function isBanned(t) {
  if (!t) return false;
  const s = sets();
  if (!s.t.size && !s.a.size) return false;
  if (s.t.has(t.key)) return true;
  if (!s.a.size) return false;
  if (t.ars) { for (const a of t.ars) if (s.a.has(a)) return true; return false; }
  return s.a.has(t.pa) || s.a.has(t.an);
}
export function banTrack(key) {
  if (isBannedTrack(key)) return;
  lib.ban.t.push(key); if (lib.ban.t.length > BAN_T) lib.ban.t.splice(0, lib.ban.t.length - BAN_T);
  banVer++; saveLib();
}
export function unbanTrack(key) { lib.ban.t = lib.ban.t.filter((k) => k !== key); banVer++; saveLib(); }
export function banArtist(an, name) {
  if (isBannedArtist(an)) return;
  lib.ban.a.push({ an, name }); if (lib.ban.a.length > BAN_A) lib.ban.a.splice(0, lib.ban.a.length - BAN_A);
  banVer++; saveLib();
}
export function unbanArtist(an) { lib.ban.a = lib.ban.a.filter((x) => x.an !== an); banVer++; saveLib(); }

// ---------- вкус с других устройств ----------
// Каждое устройство (телефон, ПК) раз в несколько минут кладёт в облако Telegram свою выжимку прослушиваний:
// до 150 артистов с весом (дослушанное, недавнее, пропуски) — ключ `tst-<id устройства>`, обычно 1–2 куска по 4000 знаков.
// Остальные устройства этого же человека прибавляют её к своему профилю: телефон и ПК подстраиваются вместе,
// а при переезде или переустановке вкус не теряется. Выжимки старше 120 дней удаляются при чтении.
// У каждого человека своё облако (оно привязано к его Telegram), чужой вкус сюда не попадает.
export const remoteTaste = { aw: new Map(), v: 0, mon: [] }; // mon — итоги по месяцам с других устройств (по одному объекту на устройство)
const TASTE_MAX_AGE = 120 * 86400;
// вкус из общей копии (libsync.js): {id устройства: выжимка}; myTaste — своя последняя выжимка
let extTaste = {}, myTaste = null, shared = new Set(); // shared — устройства с общей историей: их прослушивания уже в наших счётчиках
export const ownTaste = () => (myTaste ? { id: devId(), j: myTaste } : null);
export function setExtTaste(o, sd) { extTaste = o || {}; shared = new Set(Array.isArray(sd) ? sd : []); return loadTaste(); }
export function devId() {
  let d = store.get('dev_id');
  if (!d || !/^[a-z0-9]{6,12}$/.test(d)) { d = Math.random().toString(36).slice(2, 10); store.set('dev_id', d); }
  return d;
}
function csKeys() {
  return new Promise((res) => { try { CS.getKeys((err, k) => res(err ? [] : k || [])); } catch (e) { res([]); } });
}
export async function loadTaste() {
  if (!CS && !Object.keys(extTaste).length) return;
  try {
    const me = 'tst-' + devId();
    const names = CS ? (await csKeys()).filter((k) => /^tst-[a-z0-9]+$/.test(k) && k !== me) : [];
    const now = Date.now() / 1000;
    const aw = new Map(), mons = [];
    let n = 0;
    const take = (j, d) => {
      if (!shared.has(d)) for (const [an, w] of j.a) if (typeof an === 'string' && typeof w === 'number') aw.set(an, (aw.get(an) || 0) + w);
      if (j.m && typeof j.m === 'object') mons.push(j.m);
      n++;
    };
    for (const [d, j] of Object.entries(extTaste)) if ('tst-' + d !== me && !names.includes('tst-' + d) && j && Array.isArray(j.a) && now - (j.t || 0) < TASTE_MAX_AGE) take(j, d);
    for (const name of names.slice(0, 20)) {
      const s = await cloudRead(name);
      let j = null;
      try { j = s ? JSON.parse(s) : null; } catch (e) {}
      if (!j || !Array.isArray(j.a)) continue;
      if (now - (j.t || 0) > TASTE_MAX_AGE) { await cloudWrite(name, ''); await csDel([name]); continue; }
      take(j, name.slice(4));
    }
    remoteTaste.aw = aw; remoteTaste.mon = mons; remoteTaste.v++;
    if (n) log('вкус с других устройств: ' + n + ' шт., ' + aw.size + ' артистов');
  } catch (e) { log('вкус из облака: ' + e.message); }
}
export async function saveTaste(pairs, m) {
  if (!pairs.length) return;
  myTaste = { t: Math.floor(Date.now() / 1000), a: pairs, m };
  if (!CS) return;
  try { await cloudWrite('tst-' + devId(), JSON.stringify(myTaste)); }
  catch (e) { log('вкус в облако: ' + e.message); }
}

// ---------- «Продолжить с другого устройства» ----------
// Каждое устройство кладёт в облако Telegram, что у него играет: ключ `now-<id устройства>`, одно значение
// (≤ 4000 знаков): время, трек и позиция, до 40 ключей очереди, контекст. Пишется при смене трека, паузе,
// сворачивании и раз в минуту, пока играет. Чужие читаются при запуске и при возврате из фона.
// Записи старше NOW_MAX_AGE удаляются при чтении (после переустановки у устройства новый id — старый ключ уйдёт сам).
// Приложению на экране «Домой» облако не видно, поэтому у тех, кто его поставил, последняя запись лежит ещё и в «Избранном»
// твинка (libsync.js, nowRemote): одна на человека — нужна только самая свежая.
const NOW_MAX_AGE = 7 * 86400 * 1000;
let nowRemote = null;
export const setNowRemote = (r) => { nowRemote = r; };
export async function saveNow(o, urgent) {
  o.d = devId(); o.ap = APP ? 1 : 0;
  if (nowRemote) nowRemote.save(o, urgent);
  if (!CS) return false;
  const s = JSON.stringify(o);
  if (s.length > CHUNK) return false;
  return csSet('now-' + devId(), s);
}
const nowOk = (j) => j && Array.isArray(j.q) && j.q.every((k) => typeof k === 'string') && typeof j.t === 'number' && Date.now() - j.t < NOW_MAX_AGE;
export async function loadNows() {
  const [a, b] = await Promise.all([loadCloudNows().catch(() => []), nowRemote ? nowRemote.load().catch(() => null) : null]);
  return a.concat(nowOk(b) && b.d !== devId() ? [b] : []);
}
async function loadCloudNows() {
  if (!CS) return [];
  const me = 'now-' + devId();
  const names = (await csKeys()).filter((k) => /^now-[a-z0-9]+$/.test(k) && k !== me).slice(0, 20);
  if (!names.length) return [];
  const v = (await csGet(names)) || {};
  const out = [], old = [];
  for (const k of names) {
    let j = null;
    try { j = v[k] ? JSON.parse(v[k]) : null; } catch (e) {}
    if (!j || !Array.isArray(j.q) || typeof j.t !== 'number') { old.push(k); continue; }
    if (Date.now() - j.t > NOW_MAX_AGE) { old.push(k); continue; }
    out.push(j);
  }
  if (old.length) csDel(old);
  return out;
}
