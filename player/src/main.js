import { tg, log, sleep, store, UID, fsOn } from './util.js';
import * as real from './tg.js';
import * as mock from './mock.js';
import { setBackend, loadLocal, sync, setStage, setOwner, covCheck, C, onCatalog } from './catalog.js';
import { deezerProbe } from './deezer.js';
import { setPlayerBackend, restore } from './player.js';
import { loadLib } from './cloud.js';
import { loadOffline } from './offline.js';
import { startTasteSync, followNewCount, followFeed } from './mixes.js';
import { lib } from './cloud.js';
import { startUI, prompt, toast, choose, showQr, hideQr, openShared } from './ui.js';

if (tg) {
  try { tg.ready(); tg.expand(); } catch (e) {}
  try { if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes(); } catch (e) {}
  // на весь экран (Bot API 8.0+); выключается в настройках. По умолчанию — только на телефоне, на компьютере — окно
  try { if (tg.isVersionAtLeast('8.0') && fsOn() && !tg.isFullscreen) tg.requestFullscreen(); } catch (e) {}
  try {
    const dark = store.get('theme') !== 'tg';
    if (tg.isVersionAtLeast('6.1')) { tg.setHeaderColor(dark ? '#000000' : 'bg_color'); tg.setBackgroundColor(dark ? '#000000' : 'bg_color'); }
    if (dark && tg.isVersionAtLeast('7.10')) tg.setBottomBarColor('#000000');
  } catch (e) {}
}
// выравнивание громкости убрано — его данные больше не нужны
try { localStorage.removeItem('rg'); localStorage.removeItem('loud'); } catch (e) {}
window.addEventListener('error', (e) => log('JS-ошибка: ' + e.message));
window.addEventListener('unhandledrejection', (e) => log('Promise-ошибка: ' + ((e.reason && (e.reason.errorMessage || e.reason.message)) || e.reason)));

const isMock = /[?&]mock=1/.test(location.search);
const impl = isMock ? mock : real;

// Пока нет соединения — вызовы ждут его
let readyRes;
const ready = new Promise((r) => { readyRes = r; });
const backend = {
  searchPage: async (...a) => { await ready; return impl.searchPage(...a); },
  historyPage: async (...a) => { await ready; return impl.historyPage(...a); },
  download: async (...a) => { await ready; return impl.download(...a); },
  cover: async (...a) => { await ready; return impl.cover(...a); },
  sendToMe: async (...a) => { await ready; return impl.sendToMe(...a); },
  topics: async () => { await ready; return impl.topics(); },
  catalogFiles: async () => { await ready; return impl.catalogFiles(); },
  catalogDownload: async (...a) => { await ready; return impl.catalogDownload(...a); },
  logout: () => impl.logout(),
  inviteCode: () => impl.inviteCode(),
  familyLink: async (n, ask) => { await ready; return impl.familyLink(n, ask); },
  familyInvite: async (ask) => { await ready; return impl.familyInvite(ask); },
  familyResetLink: async () => { await ready; return impl.familyResetLink(); },
  indexerKey: async () => { await ready; return impl.indexerKey(); },
  indexerStatus: async () => { await ready; return impl.indexerStatus(); },
  familyList: async () => { await ready; return impl.familyList(); },
  familyRevoke: async (x) => { await ready; return impl.familyRevoke(x); },
};
setBackend(backend);
setPlayerBackend(backend);

log('Telegram.WebApp: ' + (tg && tg.initData ? 'v' + tg.version + ' ' + tg.platform : 'нет') + (isMock ? ' [ТЕСТОВЫЕ ДАННЫЕ]' : ''));
// сколько открывалась сама страница — до этого момента Telegram показывает свою заставку и наш лог ещё пуст
try {
  const res = performance.getEntriesByType('resource');
  const one = (re, name) => {
    const e = res.find((x) => re.test(x.name));
    if (!e) return null;
    const kb = e.transferSize ? Math.round(e.transferSize / 1024) + ' КБ' : e.name.startsWith(location.origin) ? 'из кеша' : '';
    return name + ' ' + (e.duration / 1000).toFixed(1) + ' с' + (kb ? ' (' + kb + ')' : '');
  };
  log('версия ' + (window.APP_VER || '?') + ', страница открылась за ' + (performance.now() / 1000).toFixed(1) + ' с: ' + [one(/app\.html/, 'app.html'), one(/telegram-web-app/, 'telegram.org'), one(/player\.js/, 'плеер')].filter(Boolean).join(', '));
} catch (e) {}

// библиотека Telegram на непонятный ответ сервера показывает окно alert() — сам ответ она пропускает, работе это не мешает
window.alert = (m) => log('alert: ' + m);
(async () => {
  // владелец — сразу по прошлому запуску, не дожидаясь Telegram (иначе первые секунды настройки были «как у родственника»)
  if (store.get('owner@' + UID) === '1') setOwner(true);
  startUI(backend);
  const local = Promise.all([loadLib(), loadLocal(), loadOffline()]);
  // Связь с Telegram не ждёт каталога: на iPhone его сборка — секунды (660 тыс. треков), и раньше подключение
  // начиналось только после неё. Теперь одно идёт параллельно с другим.
  const conn = (async () => {
    const startParam = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
    await impl.init({ ask: (title, hint, secret) => prompt(title, hint, '', secret, false), choose, showQr, hideQr }, startParam);
    await impl.resolve();
    readyRes();
  })();
  conn.catch(() => {}); // ошибку разбираем ниже, после загрузки каталога
  await local;
  startTasteSync();
  // разведка Deezer (похожие артисты) — после сборки каталога, не мешая запуску
  { let on = false; const go = () => { if (!on && C.full) { on = true; setTimeout(deezerProbe, 8000); } }; go(); onCatalog(go); }
  // открыли по ссылке «поделиться» (трек, альбом, артист)
  // Параметр берём из данных Telegram, а если их нет — из адреса (tgWebAppStartParam) или ?share=.
  // В лог — что пришло: иначе не понять, дошла ли ссылка до плеера (если плеер уже был открыт,
  // Telegram его просто показывает, не перезапуская, — и параметр не приходит)
  {
    const q = (k) => { try { return new URLSearchParams(location.search).get(k) || new URLSearchParams(location.hash.slice(1)).get(k); } catch (e) { return null; } };
    const sp = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || q('tgWebAppStartParam') || q('share') || '';
    const kind = /^(t|al|ar|a|pl)_/.test(sp) ? sp.split('_')[0] : '';
    log('запуск: ' + (kind ? 'по ссылке «поделиться» (' + kind + ')' : sp ? 'с параметром (не «поделиться»)' : 'без параметра'));
    if (kind) openShared(sp);
  }
  setTimeout(covCheck, 8000);
  restore();
  try {
    await conn;
    // владелец группы видит своё «Любимое» из темы группы; остальные — только свои лайки
    const ownKey = 'owner@' + UID;
    if (store.get(ownKey) === '1') setOwner(true);
    // владелец — создатель группы или тот, кто сам вошёл в твинк (родственники входят только по ссылке)
    if (!impl.viaFamily()) setOwner(true);
    impl.groupCreatorId().then((cid) => {
      const own = (!!cid && cid === UID) || !impl.viaFamily();
      store.set(ownKey, own ? '1' : '0');
      setOwner(own);
      log(own ? 'вы — владелец (' + (cid === UID ? 'создатель группы' : 'вход в твинк без ссылки') + ')' : 'пользователь: ' + UID + ' (вход по ссылке)');
    });
  } catch (e) {
    log('ОШИБКА входа: ' + (e.errorMessage || e.message || e));
    setStage('нет связи с Telegram — откройте ⚙ → лог');
    toast('Не удалось подключиться к Telegram');
    return;
  }
  await sync();
  // новое у подписок — сказать один раз за запуск (лента — на главной и в «Подписках»)
  const tellFollows = () => {
    if (!lib.follows.length || store.get('ftold') === String(followNewCount())) return;
    const n = followNewCount();
    store.set('ftold', String(n));
    if (!n) return;
    const x = followFeed(1)[0];
    const what = x.al ? x.a.name + ' — ' + x.al.title : x.a.name + ' — ' + x.t.t;
    log('новое у подписок: ' + n);
    toast('Новое у подписок: ' + what + (n > 1 ? ' и ещё ' + (n - 1) : ''));
  };
  setTimeout(tellFollows, 3000);
  // догоняем новые посты, пока приложение открыто
  let lastSync = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastSync > 10 * 60 * 1000) { lastSync = Date.now(); sync(); }
  });
  for (;;) { await sleep(15 * 60 * 1000); lastSync = Date.now(); await sync(); tellFollows(); }
})();
