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
    $('app').appendChild(box);
    log('показал, как поставить на экран «Домой»');
  });
}
