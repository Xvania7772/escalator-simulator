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
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; subs.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; log('приложение установлено'); subs.forEach((f) => f()); });
}
export async function install() {
  if (!deferred) return;
  const d = deferred; deferred = null;
  try { await d.prompt(); } catch (e) {}
  subs.forEach((f) => f());
}
// Заставка: убрать, когда экран готов
export function hideSplash() {
  store.del('boot_try'); // запуск удался (docs/index.html)
  for (const s of document.querySelectorAll('#spl:not(.off)')) { s.classList.add('off'); setTimeout(() => s.remove(), 350); }
}
// Картинка, которую iPhone показывает в самый первый миг, пока страница ещё не открыта. Без неё там чёрный экран.
// Нужна точно под экран телефона, поэтому рисуем на месте (нигде не хранится). iOS берёт её, когда добавляют значок
export function startupImage() {
  try {
    const W = Math.min(screen.width, screen.height), H = Math.max(screen.width, screen.height), k = window.devicePixelRatio || 1;
    const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
    const svg = $('spl') && $('spl').querySelector('svg'); if (!svg) return;
    const x = c.getContext('2d'), im = new Image();
    im.onload = () => {
      const s = 112 * k; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      const g = x.createRadialGradient(c.width / 2, c.height / 2, s * 0.3, c.width / 2, c.height / 2, s * 1.1);
      g.addColorStop(0, 'rgba(173,73,225,.24)'); g.addColorStop(1, 'rgba(173,73,225,0)'); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, (c.width - s) / 2, (c.height - s) / 2, s, s);
      document.head.appendChild(h('link', { rel: 'apple-touch-startup-image', media: 'screen and (orientation: portrait)', href: c.toDataURL('image/png') }));
    };
    const el = svg.cloneNode(true); el.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); el.setAttribute('width', 112 * k); el.setAttribute('height', 112 * k);
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el));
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
