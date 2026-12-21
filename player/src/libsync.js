// Одни и те же лайки, плейлисты, подписки и вкус в Telegram и в приложении на экране «Домой».
// Общая копия — файл в «Избранном» твинка (tg.js: libPull / libPush), по одному на человека. Сверка — в три стороны
// (libmerge.js): что было в прошлый раз (база — IndexedDB kv `libbase`), что сейчас здесь, что сейчас там. Поэтому лайк,
// поставленный в самолёте, не пропадёт, а снятый — не вернётся.
// Приложение сверяется всегда, плеер в Telegram — только если человек поставил приложение (флаг `applink` в облаке).
import { store, log, UID, UNAME, APP, ukey } from './util.js';
import { db } from './db.js';
import { noNet } from './net.js';
import { mergeLib } from './libmerge.js';
import { libSnapshot, replaceLib, onSaveLib, cloudFlag, setCloudFlag, setExtTaste, ownTaste } from './cloud.js';

const TASTE_DEV = 6, TASTE_OLD = 6 * 3600; // выжимок вкуса в файле не больше 6; свою обновляем не чаще раза в 6 часов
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
  const st = (await db.get('kv', 'libbase')) || {};
  let base = st.h === h ? st.lib : null;
  const r = await api.libPull(h, base ? st.ver : '');
  let doc = null;
  if (r && !r.same) { try { doc = JSON.parse(r.text); } catch (e) { log('сверка лайков: файл не читается'); } }
  if (doc && (doc.v !== 1 || !doc.lib)) doc = null;
  // с этого места и до replaceLib — без ожиданий: пока ждали сеть, человек мог поставить лайк
  const cur = libSnapshot(), curS = str(cur);
  // здесь вдруг пусто, а в прошлый раз было не пусто — это пропала память, а не «всё удалили»: ничего не стираем
  const count = (l) => l.likes.length + l.playlists.length + l.follows.length + l.albums.length;
  if (base && !count(cur) && count(base) > 4) { log('сверка лайков: здесь пусто — беру общую копию целиком'); base = null; if (r && r.same) { r.same = false; doc = { v: 1, lib: st.lib, ts: st.ts }; } }
  const there = doc ? doc.lib : r && r.same ? base : null;
  const res = there ? mergeLib(base, cur, there) : cur, resS = str(res);
  if (resS !== curS) replaceLib(res);
  let ts = (doc && doc.ts) || st.ts || {};
  if (APP && doc && doc.n && store.get('app_name') !== doc.n) { store.set('app_name', doc.n); store.set('tg_dm', 'Vinyl · ' + doc.n.slice(0, 24) + ' · приложение'); }
  const mine = ownTaste(), had = mine && ts[mine.id];
  const tasteNew = mine && (!had || mine.j.t - had.t > TASTE_OLD);
  let ver = r ? r.ver : '';
  const push = !there || str(there) !== resS || tasteNew;
  if (push) {
    if (mine) ts = { ...ts, [mine.id]: mine.j };
    ts = Object.fromEntries(Object.entries(ts).sort((a, b) => b[1].t - a[1].t).slice(0, TASTE_DEV));
    ver = (await api.libPush(h, JSON.stringify({ v: 1, n: UNAME || (doc && doc.n) || '', lib: res, ts }), UNAME)) || '';
  }
  if (push || !r || !r.same) await db.put('kv', 'libbase', { h, ver, lib: JSON.parse(resS), ts });
  setExtTaste(ts);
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

// после входа. Плеер в Telegram: флаг мог поставить другой его телефон или компьютер
export async function startLibSync(backend) {
  api = backend;
  if (!on) {
    if (UID === 'anon') return;
    on = store.get(ukey('applink')) === '1' || (await cloudFlag('applink')) === '1';
    if (!on) return;
    store.set(ukey('applink'), '1');
  }
  onSaveLib(() => soon(document.hidden ? 1000 : 15000));
  window.addEventListener('online', () => soon(4000));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (timer) { clearTimeout(timer); timer = null; syncLib('свернули'); } } else if (Date.now() - lastAt > 60000) syncLib('вернулись');
  });
  await syncLib('запуск');
}
// человек поставил приложение: с этой минуты сверяемся и здесь
export async function enableLibSync(backend) {
  store.set(ukey('applink'), '1'); setCloudFlag('applink', '1');
  if (on) return syncLib('приложение');
  return startLibSync(backend);
}
