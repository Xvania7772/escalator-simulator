// Лайки и плейлисты: Telegram CloudStorage (переживает переустановку) + локальная копия
import { tg, store, log, ukey } from './util.js';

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
async function cloudRead(name) {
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
async function cloudWrite(name, value) {
  if (!CS) return;
  const n = Math.ceil(value.length / CHUNK);
  for (let i = 0; i < n; i++) await csSet(name + '_' + i, value.slice(i * CHUNK, (i + 1) * CHUNK));
  const old = parseInt(((await csGet([name])) || {})[name] || '0', 10);
  await csSet(name, String(n));
  if (old > n) await csDel(Array.from({ length: old - n }, (_, i) => name + '_' + (n + i)));
}

// ---------- модель ----------
export const lib = {
  likes: [],      // ключи треков
  unlikes: [],    // треки из темы «Любимое», которые сняли с лайка
  playlists: [],  // {id, name, tracks:[ключи], created}
};
const listeners = new Set();
export function onLib(fn) { listeners.add(fn); }
function emit() { listeners.forEach((f) => f()); }

function serialize() { return JSON.stringify({ v: 1, likes: lib.likes, unlikes: lib.unlikes, playlists: lib.playlists }); }
function apply(j) {
  if (!j || j.v !== 1) return false;
  lib.likes = j.likes || []; lib.unlikes = j.unlikes || []; lib.playlists = j.playlists || [];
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
  if (!CS) log('CloudStorage недоступен — плейлисты только на этом устройстве');
}

let saveTimer = null;
export function saveLib() {
  const s = serialize();
  store.set(ukey('lib'), s);
  emit();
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
