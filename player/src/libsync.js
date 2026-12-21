// Одни и те же лайки, плейлисты, подписки и вкус в Telegram и в приложении на экране «Домой».
// Общая копия — файл в «Избранном» твинка (tg.js: libPull / libPush), по одному на человека. Сверка — в три стороны
// (libmerge.js): что было в прошлый раз (база — IndexedDB kv `libbase@…`), что сейчас здесь, что сейчас там. Поэтому лайк,
// поставленный в самолёте, не пропадёт, а снятый — не вернётся.
// Приложение сверяется всегда, плеер в Telegram — только если человек поставил приложение (флаг `applink` в облаке).
import { store, log, UID, UNAME, APP, ukey } from './util.js';
import { db } from './db.js';
import { noNet } from './net.js';
import { mergeLib } from './libmerge.js';
import { statSnapshot, replaceStats, statsVer } from './stats.js';
import { mergeStats, packStats, cleanStats } from './statmerge.js';
import { devId, setNowRemote, libSnapshot, replaceLib, onSaveLib, cloudFlag, setCloudFlag, setExtTaste, ownTaste } from './cloud.js';

const TASTE_DEV = 6, TASTE_OLD = 6 * 3600; // выжимок вкуса в файле не больше 6; свою обновляем не чаще раза в 6 часов
const BASE = 'libbase@' + UID, LK = 'libsynced@' + UID;
// история прослушиваний: общие счётчики в том же файле (`s`), sd — какие устройства в них участвуют.
// Отправляем не чаще раза в 10 минут (или заодно с лайками)
const SBASE = 'statbase@' + UID, SK = 'statsynced@' + UID, STATS_EVERY = 10 * 60000;
let statSent = -1, statAt = 0;
let api = null, on = APP, running = null, again = false, timer = null, lastAt = 0;
export const syncOn = () => on;
// метка человека: по ней приложение находит свой файл. Не номер Telegram, а хеш от него
export async function personTag() {
  if (APP) return UID.slice(1);
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vinyl-app:' + UID)));
  return Array.from(b.slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
}
const str = (l) => JSON.stringify(mergeLib(l, l, l)); // одинаковый порядок полей — чтобы сравнивать строкой

async function once(why) {
  const h = await personTag();
  const st = (await db.get('kv', BASE)) || {};
  // лайки лежат в localStorage, база — в IndexedDB. Если браузер стёр первое, а второе осталось, «пусто» выглядело бы
  // как «всё удалили»: метка LK рядом с лайками — без неё базе не верим и просто объединяем
  const base = st.h === h && store.get(LK) === '1' ? st.lib : null;
  // база истории: метка SK — в localStorage, рядом со счётчиками. Есть метка, а базы нет — считаем своё уже учтённым
  // (лучше не прибавить, чем посчитать дважды); нет метки — первая сверка, складываем всё
  const sb = store.get(SK) === '1' ? await db.get('kv', SBASE) : null;
  const sbOk = sb && sb.h === h;
  const r = await api.libPull(h, base && sbOk ? st.ver : '');
  let doc = null;
  if (r && !r.same) { try { doc = JSON.parse(r.text); } catch (e) { log('сверка лайков: файл не читается'); } }
  if (doc && (doc.v !== 1 || !doc.lib)) doc = null;
  // с этого места и до replaceLib — без ожиданий: пока ждали сеть, человек мог поставить лайк
  const cur = libSnapshot(), curS = str(cur);
  const there = doc ? doc.lib : r && r.same ? base : null;
  const res = there ? mergeLib(base, cur, there) : cur, resS = str(res);
  if (resS !== curS) replaceLib(res);
  let ts = (doc && doc.ts) || st.ts || {};
  if (APP && doc && doc.n && store.get('app_name') !== doc.n) { store.set('app_name', doc.n); store.set('tg_dm', 'Vinyl · ' + doc.n.slice(0, 24) + ' · приложение'); }
  const theirS = doc ? cleanStats(doc.s) : null;
  const me = devId(), sd0 = doc ? (Array.isArray(doc.sd) ? doc.sd : []) : st.sd || [];
  const sBase = () => (sbOk ? sb.t : store.get(SK) === '1' ? statSnapshot().t : {});
  await db.put('kv', SBASE, { h, t: mergeStats(sBase(), statSnapshot(), theirS).known, p: sbOk ? sb.p : 0 });
  // без ожиданий между расчётом и заменой: пока писали базу, мог доиграть трек
  const sm = mergeStats(sBase(), statSnapshot(), theirS);
  if (theirS) replaceStats(sm.all);
  const vNow = statsVer.v;
  store.set(SK, '1');
  const sNew = !sd0.includes(me) || (sbOk && sb.p) || (doc && !theirS) || (sm.news > 0 && Date.now() - statAt > STATS_EVERY);
  const mine = ownTaste(), had = mine && ts[mine.id];
  const tasteNew = mine && (!had || mine.j.t - had.t > TASTE_OLD);
  let ver = r ? r.ver : '';
  const push = !there || str(there) !== resS || tasteNew || sNew;
  let sd = sd0;
  if (push) {
    if (mine) ts = { ...ts, [mine.id]: mine.j };
    ts = Object.fromEntries(Object.entries(ts).sort((a, b) => b[1].t - a[1].t).slice(0, TASTE_DEV));
    sd = [me].concat(sd0.filter((x) => x !== me && typeof x === 'string')).slice(0, 20);
    // база — до отправки и с пометкой p: ответ мог не дойти, хотя файл записан; иначе своё новое посчиталось бы дважды
    await db.put('kv', SBASE, { h, t: sm.all.t, p: 1 });
    ver = (await api.libPush(h, JSON.stringify({ v: 1, n: UNAME || (doc && doc.n) || '', lib: res, ts, s: packStats(sm.all), sd }), UNAME)) || '';
    await db.put('kv', SBASE, { h, t: sm.all.t });
    statAt = Date.now();
  }
  if (push || !sm.news) statSent = vNow;
  if (push || !r || !r.same) await db.put('kv', BASE, { h, ver, lib: JSON.parse(resS), ts, sd });
  store.set(LK, '1');
  if (theirS || push) log('история прослушиваний: общая, треков ' + Object.keys(sm.all.t).length + (push ? ', отправил' : ''));
  setExtTaste(ts, sd);
  if (resS !== curS || push) log('сверка лайков (' + why + '): ' + [resS !== curS ? 'взял новое' : '', push ? 'отправил своё' : ''].filter(Boolean).join(', ') + ' — ♥ ' + res.likes.length + ', плейлистов ' + res.playlists.length);
  lastAt = Date.now();
}
export function syncLib(why) {
  if (!api || !on || noNet()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = once(why).catch((e) => log('сверка лайков: ' + (e.errorMessage || e.message) + ' — повторю позже')).finally(() => {
    running = null;
    if (again) { again = false; soon(3000); }
  });
  return running;
}
function soon(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = null; syncLib('изменения'); }, ms); }

// ---------- «Продолжить»: что играет ----------
// Пишем редко — это правка сообщения, а Telegram за частые запросы просит подождать: пауза и сворачивание — сразу
// (не чаще 8 с), новый трек — не чаще 45 с, тот же трек — раз в 3 минуты
const NOW_URGENT = 8000, NOW_NEXT = 45000, NOW_SAME = 180000;
let nowAt = 0, nowKey = '', nowWant = null, nowT = null, nowBusy = false;
function nowSave(o, urgent) {
  nowWant = o;
  const wait = nowAt + (urgent ? NOW_URGENT : o.q[0] !== nowKey ? NOW_NEXT : NOW_SAME) - Date.now();
  if (wait <= 0) nowFlush();
  else if (urgent && !nowT) nowT = setTimeout(() => { nowT = null; nowFlush(); }, wait);
}
async function nowLoad() {
  if (noNet()) return null;
  const s = await api.nowPull(await personTag());
  try { return s ? JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)) : null; } catch (e) { return null; }
}
async function nowFlush() {
  if (!nowWant || nowBusy || noNet()) return;
  const o = nowWant; nowWant = null; nowBusy = true; nowAt = Date.now(); nowKey = o.q[0];
  try {
    // запись залежалась (не было сети): за это время могли слушать на другом устройстве — свежее не затираем
    const x = Date.now() - o.t > 30000 ? await nowLoad() : null;
    if (x && x.t > o.t) return;
    let s = JSON.stringify(o); if (s.length > 3500) s = JSON.stringify({ ...o, ctx: null });
    if (s.length <= 3500) await api.nowPush(await personTag(), s);
  } catch (e) { if (!nowWant) nowWant = o; log('что играет: не записал (' + (e.errorMessage || e.message) + ')'); }
  finally { nowBusy = false; }
}

// после входа. Плеер в Telegram: флаг мог поставить другой его телефон или компьютер
export async function startLibSync(backend, onNow) {
  api = backend;
  if (!on) {
    if (UID === 'anon') return;
    on = store.get(ukey('applink')) === '1' || (await cloudFlag('applink')) === '1';
    if (!on) return;
    store.set(ukey('applink'), '1');
  }
  setNowRemote({ save: nowSave, load: nowLoad });
  window.addEventListener('online', () => setTimeout(nowFlush, 5000));
  if (onNow) onNow();
  onSaveLib(() => soon(document.hidden ? 1000 : 15000));
  window.addEventListener('online', () => soon(4000));
  // послушали — история уходит в общую копию раз в 10 минут и когда сворачивают
  const statDue = () => statsVer.v !== statSent && Date.now() - statAt > STATS_EVERY;
  setInterval(() => { if (statDue()) syncLib('история'); }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !timer && statDue()) syncLib('история');
    else if (document.hidden) { if (timer) { clearTimeout(timer); timer = null; syncLib('свернули'); } } else if (Date.now() - lastAt > 60000) syncLib('вернулись');
  });
  await syncLib('запуск');
}
// человек поставил приложение: с этой минуты сверяемся и здесь
export async function enableLibSync(backend) {
  store.set(ukey('applink'), '1'); setCloudFlag('applink', '1');
  if (on) return syncLib('приложение');
  return startLibSync(backend);
}
