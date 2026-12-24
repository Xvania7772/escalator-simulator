// Вайтлист: экран ожидания у нового человека и список у владельца. Правила и хранение — allow.js
import { $, h, tg, log, sleep, store, UID, UNAME, APP } from './util.js';
import { personTag } from './libsync.js';
import { ownerNow } from './catalog.js';
import { verdict, newList, put, askMark, loginsOf, ASK_MAX } from './allow.js';
import { audio } from './player.js';
import { noNet } from './net.js';
import { hideSplash } from './install.js';

const KEY = 'wl@' + UID, CHECK_EVERY = 10 * 60000;
let impl = null, tagP = null;
// открыли код в обычном браузере — Telegram не говорит, кто это: метка на сам браузер
function myTag() {
  return tagP = tagP || (UID === 'anon' ? Promise.resolve(store.get('dev_tag') || (() => {
    const t = Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => x.toString(16).padStart(2, '0')).join('');
    store.set('dev_tag', t); return t;
  })()) : personTag());
}
const relative = () => impl.viaFamily() && store.get('owner@' + UID) !== '1';

// ---------- экран «ждём ответа» / «закрыто» ----------
let box = null, shut = false;
// закрыто — значит закрыто: ни пробел, ни кнопка на экране блокировки не включат скачанное
audio.addEventListener('play', () => { if (box && shut) audio.pause(); });
function screen(kind, tag) {
  if (kind === 'ok') { if (box) { box.remove(); box = null; } return; }
  const mark = h('b', { class: 'gate-m' }, askMark(tag));
  const body = kind === 'no'
    ? [h('h1', null, 'Доступ закрыт'), h('p', { class: 'sub' }, 'Владелец закрыл вам вход в плеер. Если это ошибка — напишите ему и назовите знаки ниже.'), mark]
    : kind === 'net'
      ? [h('h1', null, 'Проверяю доступ'), h('p', { class: 'sub' }, 'Не получается связаться с Telegram. Пробую снова — ничего нажимать не нужно.')]
      : [h('h1', null, 'Почти готово'), h('p', { class: 'sub' }, 'Запрос ушёл владельцу. Как только он нажмёт «Пустить», плеер откроется сам — код вводить заново не придётся.'), mark,
        h('p', { class: 'sub' }, 'Эти же знаки видит владелец: по ним он поймёт, что это вы.')];
  const el = h('div', { class: 'inst gate' }, h('img', { src: 'icon-180.png', alt: '' }), ...body);
  if (box) box.replaceWith(el); else $('app').appendChild(el);
  box = el; shut = kind !== 'net'; hideSplash();
}
async function decide(shared) {
  const st = impl.allow(), tag = await myTag(), list = await st.pull();
  let v = verdict(list, tag);
  if (v !== 'wait') return { v, tag };
  const ask = (await st.asks()).find((a) => a.tag === tag);
  v = verdict(list, tag, { shared, ask, created: shared ? 0 : await impl.loginCreated() });
  if (!ask) {
    const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    await st.ask(tag, { n: UNAME || (APP ? 'приложение' : 'браузер'), u: u && u.username, t: Math.floor(Date.now() / 1000), old: v === 'old' });
    log(v === 'old' ? 'список доступа: вход был раньше списка — записался' : 'список доступа: отправил запрос владельцу');
  }
  return { v, tag };
}
const pass = (v) => v === 'ok' || v === 'old';
// Зовётся из impl.init сразу после подключения, до создания своего входа. Кого пускали раньше — не задерживаем: проверим позже
export async function gate(im, { shared = false } = {}) {
  impl = im;
  if (!relative() || store.get(KEY) === 'ok') return;
  await wait(shared);
}
async function wait(shared) {
  for (let n = 0; ; n++) {
    let r = null;
    try { r = await decide(shared); } catch (e) { if (!n) log('список доступа: ' + (e.errorMessage || e.message) + ' — пробую снова'); }
    if (r) {
      const was = store.get(KEY);
      if (pass(r.v)) { store.set(KEY, 'ok'); if (was && was !== 'ok') log('список доступа: пустили'); screen('ok'); return; }
      store.set(KEY, r.v); screen(r.v, r.tag);
    } else if (!box) screen(store.get(KEY) || 'net', await myTag());
    // первые пять минут — почти сразу после «Пустить», дальше реже; свёрнутый плеер не спрашивает
    await sleep(n < 60 ? 5000 : 30000);
    while (document.hidden) await sleep(1000);
  }
}
// вход отключён, Telegram просит войти заново: экран не должен закрывать собой форму с кодом
export const gateOff = () => screen('ok');
// закрыли в прошлый раз — экран сразу, не дожидаясь сети (иначе скачанное играло бы дальше)
export async function gateEarly(im) {
  impl = im;
  const v = store.get(KEY);
  if (relative() && (v === 'no' || v === 'wait')) screen(v, await myTag());
}
// тот, кого пускали: закрыл ли владелец доступ с тех пор — после запуска и раз в 10 минут, пока плеер на виду
export function watchAccess() {
  let busy = false, at = 0;
  const check = async () => {
    if (busy || document.hidden || noNet() || !relative() || Date.now() - at < CHECK_EVERY) return;
    busy = true; at = Date.now();
    try {
      const r = await decide(impl.onShared());
      if (!pass(r.v)) { log('список доступа: ' + (r.v === 'no' ? 'доступ закрыт' : 'нужен ответ владельца')); store.set(KEY, r.v); audio.pause(); screen(r.v, r.tag); await wait(impl.onShared()); }
    } catch (e) { log('список доступа: ' + (e.errorMessage || e.message)); }
    finally { busy = false; }
  };
  setTimeout(check, 8000); setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(check, 3000); });
}

// ---------- владелец ----------
export const access = { list: null, asks: [] };
const subs = [];
export const onAccess = (f) => subs.push(f);
const tell = () => { for (const f of subs) f(); };
let chain = Promise.resolve();
const queue = (f) => (chain = chain.catch(() => {}).then(f));
let onAsk = null;
export function pollAccess() {
  if (!impl || !ownerNow() || noNet()) return Promise.resolve();
  return queue(async () => {
    const st = impl.allow(), me = [await myTag(), UNAME || 'владелец'];
    let list = await st.pull();
    if (!list) { list = newList(Math.floor(Date.now() / 1000), me); await st.push(list); log('список доступа создан: кто уже подключён — остаётся, новые — с вашего разрешения'); }
    const was = JSON.stringify([access.list, access.asks]);
    const asks = await st.asks(), left = [];
    let next = list.ok.some((x) => x[0] === me[0]) ? list : put(list, me[0], me[1], true);
    const done = [];
    for (const a of asks) {
      const known = next.ok.some((x) => x[0] === a.tag) || next.no.some((x) => x[0] === a.tag);
      if (known) done.push(a.tag);
      else if (a.old) { next = put(next, a.tag, a.n, true); done.push(a.tag); }
      else left.push(a);
    }
    if (next !== list) await st.push(next);
    for (const t of new Set(done)) await st.drop(t);
    const had = new Set(access.asks.map((a) => a.tag)), fresh = left.filter((a) => !had.has(a.tag));
    access.list = next; access.asks = left.slice(0, ASK_MAX);
    if (JSON.stringify([access.list, access.asks]) !== was) tell();
    if (fresh.length && next.on && onAsk) onAsk(fresh[0]);
  });
}
export function startAccess(im, asked) {
  impl = im; onAsk = asked;
  const poll = () => { if (!document.hidden) pollAccess().catch((e) => log('список доступа: ' + (e.errorMessage || e.message))); };
  setTimeout(poll, 4000); setInterval(poll, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(poll, 2000); });
}
const change = (f) => queue(async () => {
  const st = impl.allow(), l = f((await st.pull()) || access.list);
  await st.push(l); access.list = l;
  return st;
});
export async function letIn(tag, name) {
  await change((l) => put(l, tag, name, true)).then((st) => st.drop(tag));
  access.asks = access.asks.filter((a) => a.tag !== tag); tell();
}
// Закрыть: запись в списке и отключение входов человека в твинк. Возвращает, сколько входов отключено и сколько не вышло
export async function shutOut(tag, name) {
  await change((l) => put(l, tag, name, false)).then((st) => st.drop(tag));
  access.asks = access.asks.filter((a) => a.tag !== tag); tell();
  let cut = 0, bad = 0;
  for (const l of loginsOf(await impl.familyList(), name, access.list.ok)) {
    try { await impl.familyRevoke(l.hash); cut++; } catch (e) { bad++; log('отключить вход: ' + (e.errorMessage || e.message)); }
  }
  return { cut, bad };
}
export async function setAccessOn(on) { await change((l) => ({ ...l, on: on ? 1 : 0 })); tell(); }
export const isMe = async (tag) => tag === (await myTag());
