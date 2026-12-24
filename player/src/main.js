import { bootFrom, refreshLater, offlineShell, updateOnReturn } from './boot.js';
import { $, tg, log, sleep, store, UID, fsOn, ukey, APP, isIOS, isStandalone } from './util.js';
import * as real from './tg.js';
import * as mock from './mock.js';
import { setBackend, loadLocal, sync, setStage, setOwner, ownerNow, covCheck, setSnapKeys, saveSnap, trackByKey, likedTracks, C } from './catalog.js';
import { setPlayerBackend, restore, warmRestored, recent, audio, checkHandoff, prepWave, waveNextKey, catalogReady } from './player.js';
import { startRemoteLog } from './rlog.js';
import { levelAfter } from './level.js';
import { loadLib } from './cloud.js';
import { loadOffline, resumeDownloads, job } from './offline.js';
import { startTasteSync, followNewCount, followFeed, myTopArtists } from './mixes.js';
import { lib } from './cloud.js';
import { setAddBackend, takeInbox } from './addmusic.js';
import { startLibSync } from './libsync.js';
import { urlCode, dropUrlCode, installScreen, hideSplash, startupImage } from './install.js';
import { deskReady } from './desk.js';
import { gate, gateEarly, gateOff, watchAccess, startAccess } from './access.js';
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
try { localStorage.removeItem('rg'); localStorage.removeItem('loud'); localStorage.removeItem('artrep'); localStorage.removeItem('level'); } catch (e) {}
// ResizeObserver loop — не ошибка: браузер перенёс замер размеров на следующий кадр
window.addEventListener('error', (e) => { if (!/^ResizeObserver loop/.test(e.message || '')) log('JS-ошибка: ' + e.message); });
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
  ...Object.fromEntries(['groupFile', 'groupPart', 'copyAudio', 'copyPhoto', 'createTopic', 'topicLink', 'aliveIn', 'deleteOwn'].map((k) => [k, async (...a) => { await ready; return impl[k](...a); }])),
  addPhoto: async (...a) => { await ready; return impl.addPhoto(...a); },
  addAudio: async (...a) => { await ready; return impl.addAudio(...a); },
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
  logPost: async (x) => { await ready; return impl.logPost(x); },
  logRead: async (n) => { await ready; return impl.logRead(n); },
  logPrune: async () => { await ready; return impl.logPrune(); },
  speedTest: async (...a) => { await ready; return impl.speedTest(...a); },
  libPull: async (...a) => { await ready; return impl.libPull(...a); },
  nowPull: async (...a) => { await ready; return impl.nowPull(...a); },
  nowPush: async (...a) => { await ready; return impl.nowPush(...a); },
  libPush: async (...a) => { await ready; return impl.libPush(...a); },
  appLink: async (...a) => { await ready; return impl.appLink(...a); },
  isOwner: () => ownerNow(),
};
setBackend(backend);
setPlayerBackend(backend);
setAddBackend(backend);

log('Telegram.WebApp: ' + (tg && tg.initData ? 'v' + tg.version + ' ' + tg.platform : 'нет' + (isStandalone() ? ', приложение с экрана «Домой»' : ', браузер')) + (isMock ? ' [ТЕСТОВЫЕ ДАННЫЕ]' : ''));
// сколько открывалась сама страница — до этого момента Telegram показывает свою заставку и наш лог ещё пуст
try {
  const res = performance.getEntriesByType('resource');
  const one = (re, name) => {
    const e = res.find((x) => re.test(x.name));
    if (!e) return null;
    const kb = e.transferSize ? Math.round(e.transferSize / 1024) + ' КБ' : e.name.startsWith(location.origin) ? 'из кеша' : '';
    return name + ' ' + (e.duration / 1000).toFixed(1) + ' с' + (kb ? ' (' + kb + ')' : '');
  };
  const nav = performance.getEntriesByType('navigation')[0];
  const first = nav ? 'загрузчик ' + (nav.responseEnd / 1000).toFixed(1) + ' с' : null;
  const page = bootFrom === 'ls' ? 'app.html из памяти телефона' : one(/app\.html/, 'app.html');
  log('версия ' + (window.APP_VER || '?') + ', страница открылась за ' + (performance.now() / 1000).toFixed(1) + ' с: ' + [first, page, one(/telegram-web-app/, 'telegram.org'), one(/player\.js/, 'плеер')].filter(Boolean).join(', '));
} catch (e) {}

refreshLater(log); // свежая версия плеера — в фоне, к следующему открытию

// библиотека Telegram на непонятный ответ сервера показывает окно alert() — сам ответ она пропускает, работе это не мешает
window.alert = (m) => log('alert: ' + m);
(async () => {
  if (!tg) { offlineShell(log); updateOnReturn(log, () => audio.paused && !job.active); if (isIOS) startupImage(); }
  if (!tg && isStandalone()) {
    document.documentElement.classList.add('alone');
    const size = () => innerWidth + '×' + innerHeight, s0 = size();
    setTimeout(() => log('экран ' + screen.width + '×' + screen.height + ', окно ' + s0 + (size() === s0 ? '' : ' → ' + size()) + ', сверху ' + getComputedStyle($('app')).paddingTop), 3000);
  }
  // iPhone: сайт во вкладке и значок на «Домой» — разная память. Вход по коду — один раз, поэтому не здесь, а в приложении
  if (!tg && isIOS && !isStandalone() && !isMock && !store.get('tg_session') && urlCode()) await installScreen();
  // владелец — сразу по прошлому запуску, не дожидаясь Telegram (иначе первые секунды настройки были «как у родственника»)
  if (store.get('owner@' + UID) === '1') setOwner(true);
  startUI(backend);
  gateEarly(impl);
  setTimeout(hideSplash, 1500);
  // что положить в снимок для быстрого старта: очередь, недавнее, миксы и артисты главной
  setSnapKeys(() => {
    const keys = [];
    const ps = store.json(ukey('pstate'), null);
    if (ps && ps.q) keys.push(...ps.q);
    const wn = waveNextKey(); if (wn) keys.push(wn);
    for (const t of recent(15)) keys.push(t.key);
    const albumOf = (k) => { const al = k && C.albums.get(k); if (al && al.tracks[0]) keys.push(al.tracks[0].key); };
    for (const n of ['home', 'genres']) {
      const p = store.json('pick:' + n, null);
      if (p && p.list) for (const x of p.list) { const a = x.an && C.artists.get(x.an); if (a && a.tracks[0]) keys.push(a.tracks[0].key); albumOf(x.cov); }
    }
    for (const an of myTopArtists(15)) { const a = C.artists.get(an.an || an); if (a && a.tracks[0]) keys.push(a.tracks[0].key); if (a && a.albums[0]) albumOf(a.albums[0].key); }
    for (const t of likedTracks()) keys.push(t.key); // «Любимое» — сразу целиком (сколько влезет)
    return keys;
  });
  const lib0 = loadLib(), off0 = loadOffline();
  // выравнивание громкости заранее (не для трека, который ждут) — только когда каталог собран
  let localDone; levelAfter(new Promise((r) => { localDone = r; }).then(() => sleep(3000)));
  // очередь — сразу по снимку, не дожидаясь всего каталога; последний трек — сразу готовим к игре
  const local = Promise.all([lib0, loadLocal(() => { hideSplash(); off0.then(() => { restore(); warmRestored(); }); }), off0]);
  local.then(localDone, localDone); local.then(hideSplash, hideSplash);
  // Связь с Telegram не ждёт каталога: на iPhone его сборка — секунды (660 тыс. треков), и раньше подключение
  // начиналось только после неё. Теперь одно идёт параллельно с другим.
  const conn = (async () => {
    const startParam = tg ? tg.initDataUnsafe && tg.initDataUnsafe.start_param : urlCode();
    await impl.init({ ask: (title, hint, secret) => { gateOff(); return prompt(title, hint, '', secret, false); }, choose: (...a) => { gateOff(); return choose(...a); }, showQr, hideQr,
      net: (ok) => { setStage(ok ? '' : 'нет связи с Telegram — подключусь, как появится. Скачанное играет'); }, gate: (o) => gate(impl, o) }, startParam);
    await impl.resolve();
    readyRes();
  })();
  conn.catch(() => {}); // ошибку разбираем ниже, после загрузки каталога
  await local;
  catalogReady();
  startTasteSync();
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
    deskReady(); // пункт с значка в панели задач (компьютер)
  }
  setTimeout(covCheck, 8000);
  restore(); // без снимка — здесь; со снимком — пересчитывает контекст очереди по полному каталогу
  warmRestored();
  setTimeout(checkHandoff, 1500);
  saveSnap();
  setInterval(saveSnap, 120000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSnap(); });
  try {
    await conn;
    dropUrlCode();
    // владелец группы видит своё «Любимое» из темы группы; остальные — только свои лайки
    const ownKey = 'owner@' + UID;
    if (store.get(ownKey) === '1') setOwner(true);
    // владелец — создатель группы или тот, кто сам вошёл в твинк (родственники входят только по ссылке)
    if (!impl.viaFamily()) setOwner(true);
    impl.groupCreatorId().then((cid) => {
      const own = (!!cid && cid === UID) || !impl.viaFamily();
      store.set(ownKey, own ? '1' : '0');
      setOwner(own);
      if (own) startAccess(impl, (a) => toast((a.n || 'Кто-то') + ' просит доступ — ответ на главной')); else watchAccess();
      log(own ? 'вы — владелец (' + (cid === UID ? 'создатель группы' : 'вход в твинк без ссылки') + ')' : 'пользователь: ' + UID + ' (вход по ссылке)');
    }).catch(() => {});
  } catch (e) {
    log('ОШИБКА входа: ' + (e.errorMessage || e.message || e));
    setStage('нет связи с Telegram — откройте ⚙ → лог');
    toast('Не удалось подключиться к Telegram');
    return;
  }
  startRemoteLog(backend, () => !audio.paused);
  setTimeout(() => { const f = () => { try { if (prepWave()) saveSnap(); } catch (e) { log('волна наготове: ' + e.message); } }; f(); setInterval(f, 15000); }, 12000);
  setTimeout(() => resumeDownloads(trackByKey), 12000);
  setTimeout(() => startLibSync(backend, () => checkHandoff(true)).catch((e) => log('сверка лайков: ' + e.message)), APP ? 500 : 6000);
  if (tg && impl.appLinkWipe) setTimeout(() => impl.appLinkWipe().catch(() => {}), 60000);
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
  // переслали музыку в тему «Разобрать» — раскладываем: при запуске, при возврате и раз в минуту, пока плеер на виду
  const inbox = () => { if (!document.hidden) takeInbox().catch((e) => log('«Разобрать»: ' + (e.errorMessage || e.message))); };
  setTimeout(inbox, 3000); setInterval(inbox, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(inbox, 4000); });
  // догоняем новые посты, пока приложение открыто
  let lastSync = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastSync > 10 * 60 * 1000) { lastSync = Date.now(); sync(); }
  });
  // в фоне не синхронизируем: пересборка каталога (сотни тысяч треков) там убивала WebView посреди трека —
  // iOS закрывал плеер ровно через 15 мин игры. Вернёшься в приложение — visibilitychange выше догонит
  for (;;) { await sleep(15 * 60 * 1000); if (document.hidden) continue; lastSync = Date.now(); await sync(); tellFollows(); }
})();
