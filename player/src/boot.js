// Быстрый старт. Загрузчик (docs/index.html) берёт страницу app.html из памяти телефона (localStorage
// 'app-html-cache', ~8 КБ — та же одна запись, что и раньше), не дожидаясь сети. Отсюда:
// 1) если страница старая, а player.js уже новый (старого нет в кеше браузера) — страница и код не пара:
//    просим загрузчик взять свежую страницу из сети и перезапускаемся (один раз);
// 2) через несколько секунд после запуска тихо скачиваем свежую app.html, и если вышла новая версия —
//    заранее кладём её player.js в кеш браузера, чтобы следующее открытие было мгновенным;
// 3) вне Telegram — служебный поток sw.js: он хранит страницу и код, и плеер открывается без интернета.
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

let newer = '', checkedAt = 0;
// Приложение на экране «Домой» iOS держит открытым днями — «следующего открытия» можно не дождаться. Вернулись после
// перерыва, ничего не играет, новая версия уже скачана — перезапускаемся сразу (очередь и место в песне сохраняются)
export function updateOnReturn(log, idle) {
  let hid = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hid = Date.now(); return; }
    const away = hid ? Date.now() - hid : 0;
    if (newer && away > 5 * 60000 && idle()) { log('включаю новую версию ' + newer); setTimeout(() => location.reload(), 50); return; }
    if (!newer && Date.now() - checkedAt > 3600000) refreshLater(log, 3000);
  });
}
export function refreshLater(log, ms = 4000) {
  checkedAt = Date.now();
  setTimeout(async () => {
    try {
      const r = await fetch('app.html?ts=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const html = await r.text();
      const v = (html.match(/APP_VER = '(\d+)'/) || [])[1];
      if (!v) return;
      const keep = () => { try { localStorage.setItem(K, html); } catch (e) {} };
      if (v === String(window.APP_VER || '')) { keep(); return; }
      // выкладка могла ещё не дойти до всех серверов: код должен быть той же версии, иначе в кеш он не годится
      for (let i = 0; i < 3; i++) {
        const js = await fetch('player.js?v=' + v, i ? { cache: 'reload' } : {}).then((x) => (x.ok ? x.text() : '')).catch(() => '');
        // страницу запоминаем только вместе с её кодом: иначе открыли бы без сети — а кода новой версии нет
        if (js.includes('"' + v + '"')) { keep(); newer = v; log('вышла новая версия ' + v + ' — включится при следующем открытии'); break; }
        await new Promise((r2) => setTimeout(r2, 30000));
      }
    } catch (e) {}
  }, ms);
}

// Вне Telegram: всё нужное для запуска без интернета — в кеш (sw.js). Вернёт true, когда готово
export async function offlineShell(log) {
  if (!('serviceWorker' in navigator) || !window.caches) return false;
  try {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100));
    const url = 'player.js?v=' + (window.APP_VER || '');
    if (!(await caches.match(url))) await fetch(url).then((r) => r.blob());
    const ok = !!(await caches.match(url)) && !!(await caches.match(new URL('./', location.href).href));
    log(ok ? 'без интернета: плеер откроется (версия ' + (window.APP_VER || '?') + ' в памяти)' : 'без интернета: плеер ещё не сохранён');
    return ok;
  } catch (e) { log('без интернета: не вышло сохранить плеер — ' + e.message); return false; }
}
