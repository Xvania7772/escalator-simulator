import { tg, log, sleep, store } from './util.js';
import * as real from './tg.js';
import * as mock from './mock.js';
import { setBackend, loadLocal, sync, setStage } from './catalog.js';
import { setPlayerBackend, restore } from './player.js';
import { loadLib } from './cloud.js';
import { startUI, prompt, toast } from './ui.js';

if (tg) {
  try { tg.ready(); tg.expand(); } catch (e) {}
  try { if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes(); } catch (e) {}
  // на весь экран (Bot API 8.0+); выключается в настройках
  try { if (tg.isVersionAtLeast('8.0') && store.get('fullscreen') !== '0' && !tg.isFullscreen) tg.requestFullscreen(); } catch (e) {}
  try { if (tg.isVersionAtLeast('6.1')) { tg.setHeaderColor('bg_color'); tg.setBackgroundColor('bg_color'); } } catch (e) {}
}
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
  topics: async () => { await ready; return impl.topics(); },
  logout: () => impl.logout(),
};
setBackend(backend);
setPlayerBackend(backend);

log('Telegram.WebApp: ' + (tg && tg.initData ? 'v' + tg.version + ' ' + tg.platform : 'нет') + (isMock ? ' [ТЕСТОВЫЕ ДАННЫЕ]' : ''));

(async () => {
  startUI(backend);
  await Promise.all([loadLib(), loadLocal()]);
  restore();
  setStage('подключаюсь к Telegram…');
  try {
    await impl.init((title, hint, secret) => prompt(title, hint, '', secret, false));
    setStage('ищу канал и группу…');
    await impl.resolve();
    readyRes();
  } catch (e) {
    log('ОШИБКА входа: ' + (e.errorMessage || e.message || e));
    setStage('нет связи с Telegram — откройте ⚙ → лог');
    toast('Не удалось подключиться к Telegram');
    return;
  }
  await sync();
  // догоняем новые посты, пока приложение открыто
  let lastSync = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastSync > 10 * 60 * 1000) { lastSync = Date.now(); sync(); }
  });
  for (;;) { await sleep(15 * 60 * 1000); lastSync = Date.now(); await sync(); }
})();
