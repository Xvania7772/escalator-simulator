// Быстрый старт. Загрузчик (docs/index.html) берёт страницу app.html из памяти телефона (localStorage
// 'app-html-cache', ~8 КБ — та же одна запись, что и раньше), не дожидаясь сети. Отсюда:
// 1) если страница старая, а player.js уже новый (старого нет в кеше браузера) — страница и код не пара:
//    просим загрузчик взять свежую страницу из сети и перезапускаемся (один раз);
// 2) через несколько секунд после запуска тихо скачиваем свежую app.html, и если вышла новая версия —
//    заранее кладём её player.js в кеш браузера, чтобы следующее открытие было мгновенным.
/* global __BUILD_VER__ */
const K = 'app-html-cache';
const BUILD = typeof __BUILD_VER__ === 'string' ? __BUILD_VER__ : '';
export const bootFrom = (() => { try { return sessionStorage.getItem('boot') || ''; } catch (e) { return ''; } })();

(() => {
  const page = String(window.APP_VER || '');
  if (!BUILD || !page || page === BUILD || page === '__VER__') return;
  let tried = false;
  try { tried = sessionStorage.getItem('fresh_try') === page; } catch (e) {}
  if (tried) return; // уже пробовали — играем как есть, лишь бы не перезапускаться по кругу
  try { sessionStorage.setItem('fresh_try', page); sessionStorage.setItem('fresh', '1'); } catch (e) { return; }
  // Код старее страницы (попал в кеш браузера посреди выкладки, а живёт он там неделю — docs/_headers):
  // сначала берём его заново из сети мимо кеша. Страница старее кода — достаточно свежей страницы
  if (BUILD < page) {
    const go = () => location.reload();
    fetch('player.js?v=' + page, { cache: 'reload' }).then((x) => x.blob()).then(go, go);
    setTimeout(go, 10000);
  } else location.reload();
  throw new Error('перезапуск: страница ' + page + ', код ' + BUILD);
})();

export function refreshLater(log, ms = 4000) {
  setTimeout(async () => {
    try {
      const r = await fetch('app.html?ts=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const html = await r.text();
      const v = (html.match(/APP_VER = '(\d+)'/) || [])[1];
      if (!v) return;
      try { localStorage.setItem(K, html); } catch (e) {}
      if (v === String(window.APP_VER || '')) return;
      log('вышла новая версия ' + v + ' — включится при следующем открытии плеера');
      // выкладка могла ещё не дойти до всех серверов: код должен быть той же версии, иначе в кеш он не годится
      for (let i = 0; i < 3; i++) {
        const js = await fetch('player.js?v=' + v, i ? { cache: 'reload' } : {}).then((x) => (x.ok ? x.text() : '')).catch(() => '');
        if (js.includes('"' + v + '"')) break;
        await new Promise((r2) => setTimeout(r2, 30000));
      }
    } catch (e) {}
  }, ms);
}
