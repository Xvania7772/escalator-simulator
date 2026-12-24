// Vinyl на экране «Домой»: код из адреса, подсказка для iPhone и кнопка установки для остальных
import { $, h, isIOS, isStandalone, tg, store, log } from './util.js';
import { normCode, isShortCode, prettyCode } from './invite.js';

export const APP_URL = 'https://vinyl-player.vinylmusic.workers.dev/';
export const appUrl = (code) => APP_URL + '?app=1#c=' + code;
// код приложения из адреса (#c=…); он остаётся в адресе значка, поэтому нужен только до входа
export function urlCode() {
  const m = /[#&]c=([^&]+)/.exec(location.hash);
  return m && isShortCode(m[1]) ? normCode(m[1]) : '';
}
// Android и компьютер: браузер сам предлагает установку — ловим его предложение, чтобы показать свою кнопку
let deferred = null; const subs = new Set();
export const canInstall = () => !!deferred && !isStandalone();
export const onInstall = (f) => { subs.add(f); };
if (!tg) {
  // событие ловит загрузчик (docs/index.html): оно приходит раньше, чем запускается плеер, и второй раз не повторяется
  const take = () => { if (window.__bip) { deferred = window.__bip; window.__bip = null; log('браузер готов установить приложение'); subs.forEach((f) => f()); } };
  window.addEventListener('vinyl-bip', take); take();
  window.addEventListener('appinstalled', () => { deferred = null; store.set('instcard', '0'); log('приложение установлено'); subs.forEach((f) => f()); });
}
export async function install() {
  if (!deferred) return;
  const d = deferred; deferred = null;
  try { await d.prompt(); } catch (e) {}
  subs.forEach((f) => f());
}
// Компьютер: предложение браузера приходит не сразу (Chrome ждёт клика и ~30 секунд на странице) —
// карточку показываем с самого начала, а до предложения объясняем, где установка в меню браузера
export const offerInstall = () => !tg && !isIOS && !isStandalone() && store.get('instcard') !== '0';
export const hideInstall = () => store.set('instcard', '0');
// код остаётся в адресной строке на виду (снимки экрана, история). После входа он не нужен; на iPhone адрес запоминает значок — там не трогаем
export function dropUrlCode() {
  if (tg || isIOS || !urlCode()) return;
  try { history.replaceState(history.state, '', location.pathname + location.search); log('код убран из адреса'); } catch (e) {}
}
// Заставка: убрать, когда экран готов
export function hideSplash() {
  store.del('boot_try'); // запуск удался (docs/index.html)
  for (const s of document.querySelectorAll('#spl:not(.off)')) { s.classList.add('off'); setTimeout(() => s.remove(), 350); }
}
// Картинка, которую iPhone показывает в самый первый миг, пока страница ещё не открыта. Без неё там чёрный экран.
// Нужна точно под экран телефона, поэтому рисуем на месте (нигде не хранится). iOS берёт её, когда добавляют значок
export async function startupImage() {
  try {
    const W = Math.min(screen.width, screen.height), H = Math.max(screen.width, screen.height), k = window.devicePixelRatio || 1;
    const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
    const spl = $('spl'), disc = spl && spl.querySelector('.sp-d'), svg = spl && spl.querySelector('.sp-l svg'); if (!svg) return;
    const x = c.getContext('2d'), lab = new Image(), s = 128 * k, cx = c.width / 2, cy = c.height / 2;
    lab.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg).replace('<svg ', '<svg width="' + s * 0.4 + '" height="' + s * 0.4 + '" '));
    await Promise.all([disc.decode(), lab.decode()]);
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    const R = 154 * k, g = x.createRadialGradient(cx, cy, 0, cx, cy, R);
    [[0, '255,61,139,.24'], [0.45, '154,69,245,.16'], [0.72, '63,107,255,.055'], [1, '63,107,255,0']].forEach(([p, v]) => g.addColorStop(p, 'rgba(' + v + ')'));
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(disc, cx - s / 2, cy - s / 2, s, s);
    x.drawImage(lab, cx - s * 0.2, cy - s * 0.2, s * 0.4, s * 0.4);
    document.head.appendChild(h('link', { rel: 'apple-touch-startup-image', media: 'screen and (orientation: portrait)', href: c.toDataURL('image/png') }));
  } catch (e) { log('заставка: ' + e.message); }
}
// iPhone, вкладка Safari: как поставить. Закончится, только если человек решил слушать прямо здесь
export function installScreen() {
  return new Promise((res) => {
    const code = urlCode(), copy = async (v, el) => { try { await navigator.clipboard.writeText(v); el.textContent = 'Скопировано'; } catch (e) { el.textContent = prettyCode(code); } };
    const step = (n, ...t) => h('div', { class: 'ist' }, h('b', null, n), h('span', null, ...t));
    const box = h('div', { class: 'inst' },
      h('img', { src: 'icon-180.png', alt: '' }), h('h1', null, 'Vinyl на экран «Домой»'),
      h('p', { class: 'sub' }, 'Откроется без интернета и без Telegram.'),
      step('1', 'Эта страница должна быть открыта в Safari. Если она внутри Telegram — скопируйте ссылку кнопкой ниже и вставьте в Safari.'),
      step('2', 'Нажмите «Поделиться» (квадрат со стрелкой вверх; если его не видно — он под «⋯»), затем «На экран „Домой“» и «Добавить».'),
      step('3', 'Откройте Vinyl с экрана «Домой». Если попросит код: ', h('b', null, prettyCode(code))),
      h('button', { class: 'btn wide pri', onclick: (e) => copy(appUrl(code), e.currentTarget) }, 'Скопировать ссылку'),
      h('button', { class: 'btn wide', onclick: (e) => copy(prettyCode(code), e.currentTarget) }, 'Скопировать код'),
      h('button', { class: 'btn wide ghost', onclick: () => { box.remove(); res(); } }, 'Слушать прямо здесь, без установки'));
    $('app').appendChild(box); hideSplash();
    log('показал, как поставить на экран «Домой»');
  });
}
