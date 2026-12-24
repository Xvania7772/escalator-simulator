// Компьютер: боковое меню с плейлистами, поиск с клавиатуры, «Назад» мышью, цвет и заголовок окна приложения,
// быстрые пункты на значке в панели задач. Ничего не хранит.
import { $, h, tg, log, isStandalone } from './util.js';

let U = null, box = null, was = '';
// ---------- боковое меню ----------
// Список строится, только когда окно широкое и состав изменился: render() зовёт нас на каждый переход
export function side() {
  if (!U || !box || !U.wide()) return;
  const list = U.lists(), s = U.where();
  const on = (x) => s.v === x.v && (!x.args || (s.args && s.args.type === x.args.type && (s.args.id || '') === (x.args.id || '')));
  const sig = list.map((g) => g.title + g.items.map((x) => [x.name, x.sub, x.ck, on(x) ? 1 : 0].join('\u0001')).join('\u0002')).join('\u0003');
  if (sig === was) return;
  was = sig;
  const y = box.scrollTop;
  box.replaceChildren(...list.filter((g) => g.items.length || g.add).map((g) => h('section', null,
    h('div', { class: 'sd-h' }, h('span', null, g.title), g.add ? U.ibtn('plus', g.add, 'dim', 18, g.addName) : null),
    g.items.map((x) => h('div', { class: 'sd-i' + (on(x) ? ' on' : ''), role: 'link', title: x.name, onclick: () => U.open(x.v, x.args) },
      x.icon ? h('div', { class: 'cov glyph ' + (x.cls || '') }, U.icon(x.icon, 18)) : x.cov(),
      h('div', { class: 'mid' }, h('div', { class: 'tt' }, x.name), h('div', { class: 'ts' }, x.sub)))))));
  box.scrollTop = y;
}
// ---------- окно приложения ----------
// цвет полосы с кнопками окна — как верх страницы: без этого сверху торчит чёрная полоса
export function frame(color) {
  if (tg) return;
  let m = document.querySelector('meta[name=theme-color]');
  if (!m) { m = h('meta', { name: 'theme-color' }); document.head.appendChild(m); }
  if (m.content !== color) m.content = color;
}
// что играет — в заголовке окна: видно в панели задач и по Alt+Tab
export function title(t, artist) { if (!tg) document.title = t ? t.t + ' — ' + artist : 'Vinyl'; }

// ---------- запуск с быстрого пункта (правая кнопка на значке) ----------
// Окно одно (launch_handler в манифесте): приложение уже открыто — пункт приходит сюда, без перезагрузки и обрыва музыки
let pending = '', ready = false;
const run = () => { if (ready && pending) { const g = pending; pending = ''; log('быстрый запуск: ' + g); U.launch(g); } };
if (!tg && window.launchQueue) {
  window.launchQueue.setConsumer((p) => {
    try { const g = p && p.targetURL && new URL(p.targetURL).searchParams.get('go'); if (/^(wave|likes|search)$/.test(g || '')) { pending = g; run(); } } catch (e) {}
  });
}
export function deskReady() { ready = true; run(); }

export function deskInit(api) {
  U = api;
  box = h('div', { id: 'side' });
  $('tabs').append(box, h('button', { class: 'sd-set', onclick: () => U.open('settings') }, U.icon('gear', 22), h('span', null, 'Настройки')));
  if (!tg && isStandalone()) document.body.appendChild(h('div', { id: 'tbar' }, h('span', null, 'Vinyl')));
  document.addEventListener('keydown', (e) => {
    const k = e.code, inp = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '') && e.target.type !== 'range';
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 'KeyF' || k === 'KeyK')) { e.preventDefault(); U.search(); }
    else if (k === 'Slash' && !inp && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); U.search(); }
    else if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); U.back(); }
  });
  // боковая кнопка мыши — «Назад» по экранам плеера
  document.addEventListener('mousedown', (e) => { if (e.button === 3 || e.button === 4) e.preventDefault(); });
  document.addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); U.back(); } else if (e.button === 4) e.preventDefault(); });
}
