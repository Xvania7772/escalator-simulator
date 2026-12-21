// Офлайн: скачанные треки хранятся в памяти телефона (IndexedDB).
// Обычный кеш — последние прослушанные (старые удаляются, когда кончается лимит);
// закреплённые — то, что скачали кнопкой «Скачать» (не удаляются сами)
import { db } from './db.js';
import { store, log, busy, sleep } from './util.js';
import { isOffline } from './net.js';

const meta = new Map(); // key -> {key, size, t, pin, mime}
const listeners = new Set();
export const offVer = { v: 0 };
export function onOffline(f) { listeners.add(f); return () => listeners.delete(f); }
function emit() { offVer.v++; listeners.forEach((f) => { try { f(); } catch (e) {} }); }

let quotaMB = 0; // сколько браузер разрешает занять всего (0 — неизвестно)
export async function loadOffline() {
  for (const m of await db.all('fmeta')) if (m && m.key) meta.set(m.key, m);
  emit();
  try {
    if (navigator.storage && navigator.storage.persist) {
      const p = await navigator.storage.persist();
      const est = navigator.storage.estimate ? await navigator.storage.estimate() : null;
      if (est && est.quota) quotaMB = Math.round(est.quota / 1048576);
      log('память: ' + (p ? 'постоянная' : 'обычная') + (est ? ', доступно ~' + quotaMB + ' МБ, занято ' + Math.round((est.usage || 0) / 1048576) + ' МБ' : '') + ', скачано ' + meta.size + ' треков');
    }
  } catch (e) {}
  setTimeout(cleanup, 5000);
}
// мусор: файлы без записи о них (оборвалась запись) и записи без файлов — удаляем
async function cleanup() {
  try {
    const files = new Set(await db.keys('files'));
    let a = 0, b = 0;
    for (const k of files) if (!meta.has(k)) { await db.del('files', k); a++; }
    for (const k of [...meta.keys()]) if (!files.has(k)) { meta.delete(k); await db.del('fmeta', k); b++; }
    if (a || b) { log('память: убрал мусор — файлов ' + a + ', записей ' + b); emit(); }
    await evict(0, false); // лимит могли уменьшить
  } catch (e) { log('память: проверка не удалась (' + e.message + ')'); }
}

// лимит под музыку; не больше 80% того, что вообще разрешено браузером
// По умолчанию (сам человек не выбирал) — по месту: чем больше песен, которые уже играли, лежит в телефоне,
// тем чаще песня стартует сразу, без Telegram и его пауз для аккаунта без Premium
const defMB = () => (quotaMB >= 7000 ? 5000 : quotaMB >= 3500 ? 2000 : 1000);
export const limitMB = () => {
  const want = parseInt(store.get('cacheMB') || String(defMB()), 10);
  return quotaMB ? Math.min(want, Math.floor(quotaMB * 0.8)) : want;
};
// влезет ли список: сколько нужно докачать и сколько свободно под лимитом с учётом уже скачанного кнопкой
export function fitCheck(tracks) {
  let need = 0;
  for (const t of tracks) if (!meta.has(t.key)) need += t.s || 3e7;
  const st = offStats();
  const free = limitMB() * 1048576 - st.psize;
  return { need, free, ok: need <= free, limit: limitMB(), quotaMB };
}
export const isCached = (key) => meta.has(key);
export const isPinned = (key) => !!(meta.get(key) || {}).pin;
export function offStats() {
  let n = 0, size = 0, pn = 0, psize = 0;
  for (const m of meta.values()) { n++; size += m.size; if (m.pin) { pn++; psize += m.size; } }
  return { n, size, pn, psize };
}
export function cachedKeys() { return [...meta.values()].sort((a, b) => b.t - a.t).map((m) => m.key); }

export async function getBlob(key) {
  const m = meta.get(key);
  if (!m) return null;
  const b = await db.get('files', key);
  if (!b) { meta.delete(key); db.del('fmeta', key); emit(); return null; }
  m.t = Date.now(); db.put('fmeta', key, m);
  return b;
}

export async function save(key, blob, pin = false) {
  const old = meta.get(key);
  if (old) { if (pin && !old.pin) { old.pin = true; await db.put('fmeta', key, old); emit(); } return true; }
  if (!pin && limitMB() <= 0) return false;
  await evict(blob.size, false);
  try {
    await db.putStrict('files', key, blob);
  } catch (e) {
    log('память: не записал (' + ((e && e.name) || e) + ') — освобождаю место');
    await evict(blob.size, true);
    try { await db.putStrict('files', key, blob); } catch (e2) { log('память: нет места — ' + ((e2 && e2.name) || e2)); return false; }
  }
  const m = { key, size: blob.size, t: Date.now(), pin, mime: blob.type };
  meta.set(key, m);
  await db.put('fmeta', key, m);
  emit();
  return true;
}

// Заменить файл тем же треком, но уже выровненным по громкости (extra.lv): дальше он играет с диска телефона,
// а не из оперативной памяти. Лимит тот же (размер почти тот же), «скачано кнопкой» сохраняется
export async function replace(key, blob, extra) {
  const old = meta.get(key);
  if (!old) return false;
  try { await db.putStrict('files', key, blob); } catch (e) { log('память: не заменил файл (' + ((e && e.name) || e) + ')'); return false; }
  Object.assign(old, extra || {}, { size: blob.size, mime: blob.type, t: Date.now() });
  await db.put('fmeta', key, old);
  emit();
  return true;
}
export const isLevelled = (key) => !!(meta.get(key) || {}).lv;

// Удаляем самые давние незакреплённые: обычно — пока не влезем в лимит, при нехватке места — сколько нужно
async function evict(need, hard) {
  const lim = limitMB() * 1048576;
  let size = offStats().size, freed = 0;
  const cand = [...meta.values()].filter((m) => !m.pin).sort((a, b) => a.t - b.t);
  for (const m of cand) {
    if (hard ? freed >= need * 2 : size + need <= lim) break;
    await remove(m.key, true);
    size -= m.size; freed += m.size;
  }
  if (freed) emit();
}
export async function remove(key, quiet) {
  meta.delete(key);
  await db.del('files', key); await db.del('fmeta', key);
  if (!quiet) emit();
}
export async function unpinKeys(keys) {
  for (const k of keys) { const m = meta.get(k); if (m && m.pin) { m.pin = false; await db.put('fmeta', k, m); } }
  await evict(0, false);
  emit();
}
export async function clearOffline(withPinned) {
  for (const m of [...meta.values()]) if (withPinned || !m.pin) await remove(m.key, true);
  emit();
}

// ---------- «Скачать альбом/плейлист» ----------
export const job = { active: false, done: 0, total: 0, failed: 0, cur: '' };
const todo = [];
let dl = null, cancels = 0;
// недокачанное — в память телефона (только ключи, не больше TODO_MAX): плеер закрыли посередине — при следующем
// запуске докачает сам
const TODO_MAX = 1000;
function keepTodo() {
  const l = (job.cur ? [job.cur] : []).concat(todo.map((t) => t.key)).slice(0, TODO_MAX);
  if (l.length) store.setJson('dltodo', l); else store.del('dltodo');
}
export function resumeDownloads(byKey) {
  const l = store.json('dltodo', []).map(byKey).filter((t) => t && !isPinned(t.key));
  if (!l.length) { store.del('dltodo'); return; }
  log('докачиваю начатое в прошлый раз: ' + l.length);
  downloadTracks(l);
}
// экран не гаснет, пока качается: с погасшим экраном iPhone останавливает загрузку (музыка играет — не нужно)
let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && !document.hidden && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); if (!job.active) keepAwake(false); }
    else if (!on && wake) { const w = wake; wake = null; await w.release(); }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && job.active) keepAwake(true); });
export function setDownloader(fn) { dl = fn; } // (t) -> Promise<Blob>
export function inJob(key) { return todo.some((t) => t.key === key) || job.cur === key; }

export async function downloadTracks(tracks) {
  let added = 0;
  for (const t of tracks) {
    if (isPinned(t.key) || inJob(t.key)) continue;
    if (isCached(t.key)) { await save(t.key, null, true); continue; } // уже в кеше — просто закрепить
    todo.push(t); added++;
  }
  job.total += added;
  keepTodo();
  emit();
  run();
  return added;
}
export function cancelJob() { cancels++; todo.length = 0; store.del('dltodo'); job.total = job.done + (job.cur ? 1 : 0); emit(); }

async function run() {
  if (job.active || !dl) return;
  job.active = true; emit(); keepAwake(true);
  const t0 = Date.now();
  while (todo.length) {
    while (todo.length && (busy.loading || isOffline())) await sleep(500); // сначала — то, что играет сейчас; сети нет — ждём
    const t = todo.shift(), c0 = cancels;
    if (!t) break;
    job.cur = t.key; emit();
    try {
      const blob = await dl(t);
      if (await save(t.key, blob, true)) job.done++; else { job.failed++; if (!todo.length) break; }
    } catch (e) {
      if (isOffline() && c0 === cancels) { todo.unshift(t); job.cur = ''; emit(); await sleep(1000); continue; } // пропала сеть — тот же трек потом
      job.failed++;
      log('скачать «' + t.t + '»: ' + ((e && (e.errorMessage || e.message)) || e));
      await sleep(3000);
    }
    job.cur = ''; if (c0 === cancels) keepTodo(); emit();
  }
  log('загрузка закончена: ' + job.done + ' из ' + job.total + (job.failed ? ', ошибок ' + job.failed : '') + ' за ' + Math.round((Date.now() - t0) / 1000) + ' с');
  if (!todo.length) store.del('dltodo');
  keepAwake(false);
  job.active = false; job.cur = ''; job.done = 0; job.total = 0; job.failed = 0;
  emit();
}
