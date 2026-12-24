// Фейковый бэкенд для проверки интерфейса без Telegram (?mock=1)
import { sleep, hash } from './util.js';
import { track, waitTurn } from './dlsched.js';

const ART = ['Король и Шут', 'Спектакль Джо', 'Кино', 'Сплин', 'Ария', 'Пикник', 'Агата Кристи', 'Nirvana', 'Metallica', 'Radiohead', 'Muse', 'Linkin Park', 'Земфира', 'Би-2', 'Ленинград', 'Наутилус Помпилиус'];
const WORDS = ['Лесник', 'Ночь', 'Дорога', 'Ветер', 'Звезда', 'Город', 'Пламя', 'Тень', 'Море', 'Сон', 'Камень', 'Рыцарь', 'Друид', 'Цирк', 'Песня', 'Зима', 'Свет', 'Время', 'Дом', 'Небо'];
const GEN = ['Rock', 'Punk', 'Metal', 'Alternative', 'Folk', 'Indie'];

function build() {
  const g = { audio: [], photo: [] }, c = { audio: [], photo: [] };
  let id = 10;
  const topics = [208, 1988, 2069, 2118];
  for (let al = 0; al < 25; al++) {
    const a = ART[al % 8];
    g.photo.push({ id: id++, cap: (2000 + al) + ' - Альбом ' + WORDS[al % 20] + '\nFLAC (16-bit / 44.1 kHz) • Треков: 8', tp: 0 });
    for (let i = 0; i < 8; i++) {
      g.audio.push({ id: id++, a, t: WORDS[(al * 3 + i) % 20] + ' ' + (i + 1), d: 120 + ((al * 7 + i * 13) % 180), s: 25e6, tp: 0, th: i % 2 === 0, dt: 0 });
    }
  }
  g.audio.push({ id: id++, a: 'Спектакль Джо, Кино', t: 'Фит один', d: 200, s: 2e7, tp: 0, th: false, dt: 0 });
  g.audio.push({ id: id++, a: 'СПЕКТАКЛЬ ДЖО feat. Сплин', t: 'Фит два', d: 210, s: 2e7, tp: 0, th: false, dt: 0 });
  g.audio.push({ id: id++, a: 'Ария;Пикник', t: 'Фит три', d: 220, s: 2e7, tp: 0, th: false, dt: 0 });
  for (let i = 0; i < 60; i++) {
    const src = g.audio[(i * 17) % g.audio.length];
    g.audio.push({ ...src, id: id++, tp: topics[i % 4] });
  }
  id = 1000;
  for (let al = 0; al < 300; al++) {
    const a = ART[al % ART.length];
    const y = 1985 + (al % 38);
    c.photo.push({ id: id++, cap: a + ' - ' + WORDS[al % 20] + ' ' + WORDS[(al * 7) % 20] + ' (' + y + ') #' + GEN[al % 6] + ' #' + GEN[(al + 2) % 6], tp: 0 });
    for (let i = 0; i < 10; i++) {
      c.audio.push({ id: id++, a, t: WORDS[(al + i * 3) % 20] + ' ' + WORDS[(al * 5 + i) % 20], d: 150 + ((al + i * 31) % 200), s: 30e6, tp: 0, th: false, dt: 0 });
    }
  }
  return { g, c };
}
const DATA = build();
// для проверок: настоящие данные можно подложить через window.__mockData = { g, c }
if (typeof window !== 'undefined' && window.__mockData) Object.assign(DATA, window.__mockData);

import { noNet, netWait } from './net.js';
import { allowStore } from './allow.js';
import { store } from './util.js';
export async function init(ui) { if (noNet()) { ui.net(false); while (await netWait(60000)); ui.net(true); } await sleep(200); if (window.__mockNoLogin) await ui.ask('Код от владельца', 'K7PQ-2MXZ-4RT'); if (ui.gate) await ui.gate({ shared: onShared() }); }
// window.__mockRelative = true — проверить, как видит приложение родственник
export async function groupCreatorId() { return window.__mockRelative ? 'someone' : 'anon'; }
export const viaFamily = () => !!window.__mockRelative;
export function inviteCode() { return 'TEST-INVITE'; }
const fam = [{ hash: 1, name: 'Мама', active: Math.floor(Date.now() / 1000) - 3600, current: false }];
export async function familyLink(name) { await sleep(800); fam.push({ hash: fam.length + 1, name, active: Math.floor(Date.now() / 1000), current: false }); return { code: 'A'.repeat(400), shared: false }; }
export async function familyInvite() { await sleep(500); return { code: 'B'.repeat(400), short: 'K7PQ2MXZ4RT' }; }
// «Добавить музыку»: в тесте пост сразу появляется в группе. window.__mockAddErr — ошибка вместо отправки
const addId = () => Math.max(...DATA.g.audio.map((r) => r.id), ...DATA.g.photo.map((r) => r.id)) + 1;
const addErr = () => { if (window.__mockAddErr) { const e = new Error(window.__mockAddErr); e.errorMessage = window.__mockAddErr; if (/WAIT|раз/.test(e.message)) window.__mockAddErr = ''; throw e; } };
export async function addPhoto(blob, cap, topic) { await sleep(20); addErr(); DATA.g.photo.push({ id: addId(), cap, tp: topic, _k: undefined, _own: 1 }); (window.__added = window.__added || []).push({ photo: blob.size, cap, topic }); }
export async function addAudio(file, m, thumb, onProgress, stopped) {
  for (let i = 1; i <= 4; i++) { await sleep(window.__mockUpl || 10); if (stopped()) throw new Error('остановлено'); onProgress(i / 4); }
  addErr(); DATA.g.audio.push({ id: addId(), a: m.a, t: m.t, d: m.d, s: file.size, tp: m.topic, th: !!thumb, dt: Math.floor(Date.now() / 1000) }); (window.__added = window.__added || []).push({ ...m, thumb: thumb ? thumb.size : 0 });
}
// тема «Разобрать»: window.__fwd([{name, bytes, a, t, d, cap}]) — как будто переслали
window.__fwd = (l) => { for (const x of l) if (x.cap) DATA.g.photo.push({ id: addId(), cap: x.cap, tp: 9000 }); else DATA.g.audio.push({ id: addId(), a: x.a || 'Неизвестный исполнитель', t: x.t, d: x.d || 0, s: x.bytes.length, tp: 9000, th: false, dt: 0, _f: x }); };
const fw = (id) => DATA.g.audio.find((r) => r.id === id);
export async function groupFile(id) { await sleep(window.__mockLag || 10); return { name: fw(id)._f.name, voice: false }; }
export async function groupPart(id, o, n) { await sleep(window.__mockLag || 10); window.__parts = (window.__parts || 0) + 1; return fw(id)._f.bytes.slice(o, o + n); }
export async function copyAudio(id, topic) { await sleep(window.__mockUpl || 10); addErr(); const r = fw(id); DATA.g.audio.push({ id: addId(), a: r.a, t: r.t, d: r.d, s: r.s, tp: topic, th: false, dt: 0, _own: 1 }); (window.__added = window.__added || []).push({ copy: r.t, topic }); }
export async function copyPhoto(id, cap, topic) { await sleep(10); addErr(); DATA.g.photo.push({ id: addId(), cap, tp: topic, _own: 1 }); (window.__added = window.__added || []).push({ copyPhoto: id, cap, topic }); }
export async function aliveIn(ids, topic) { await sleep(20); return ids.filter((i) => DATA.g.audio.some((r) => r.id === i && r.tp === topic)); }
export async function deleteOwn(ids, topic) { await sleep(20); const own = (r) => r._own && r.tp === topic && ids.includes(r.id), out = [...DATA.g.audio, ...DATA.g.photo].filter(own).map((r) => r.id); for (const k of ['audio', 'photo']) DATA.g[k] = DATA.g[k].filter((r) => !own(r)); (window.__deleted = window.__deleted || []).push(...out); return out; }
export async function createTopic(title) { await sleep(200); if (title !== 'Разобрать' && !window.__mockNoTopic) { (window.__topicsX = window.__topicsX || []).push({ id: 9100 + (window.__topicsX || []).length, title }); return; } if (window.__mockNoTopic) { const e = new Error('CHAT_ADMIN_REQUIRED'); e.errorMessage = e.message; throw e; } window.__mockInbox = true; }
export async function topicLink(id) { return 'https://t.me/c/1/' + id; }
export async function sendToMe() { await sleep(400); return 'Donald'; }
export async function familyResetLink() { await sleep(300); }
export async function indexerKey() { await sleep(500); return 'C'.repeat(400); }
export async function indexerStatus() { await sleep(100); return null; }
export async function familyList() { await sleep(200); return fam.slice(); }
// список доступа: сообщения — в памяти страницы или, если тест дал window.__wl(op, …), общие для двух страниц
const wlMem = []; let wlN = 0, allowS = null;
const wl = async (op, a, b) => { await sleep(30); if (window.__wl) return window.__wl(op, a, b);
  if (op === 'search') return wlMem.filter((m) => m.text.startsWith(a + '\n')); if (op === 'get') return wlMem.find((m) => m.id === a) || null;
  if (op === 'send') { wlMem.push({ id: ++wlN, text: a }); return wlN; } if (op === 'edit') { wlMem.find((m) => m.id === a).text = b; return null; }
  for (const id of a) { const i = wlMem.findIndex((m) => m.id === id); if (i >= 0) wlMem.splice(i, 1); } return null; };
export const allow = () => (allowS = allowS || allowStore(Object.fromEntries(['search', 'get', 'send', 'edit', 'del'].map((k) => [k, (a, b) => wl(k, a, b)])), store));
export async function loginCreated() { await sleep(20); return window.__mockCreated || Math.floor(Date.now() / 1000) + 60; }
export const onShared = () => !!window.__mockShared;
export async function familyRevoke(hash) { const i = fam.findIndex((x) => x.hash === hash); if (i >= 0) fam.splice(i, 1); }
// приложение на экран «Домой»: общая копия лайков — в localStorage тестовой страницы
export async function appLink(h, own) { await sleep(300); window.__mockAppLink = [h, own]; return 'K7PQ2MXZ4RT'; }
const docGet = () => { try { return JSON.parse(localStorage.getItem('mock_doc') || 'null'); } catch (e) { return null; } };
export async function libPull(h, ver) { await sleep(50); const d = docGet(); return !d || d.h !== h ? null : d.ver === ver ? { ver, same: true } : { ver: d.ver, text: d.text }; }
export async function libPush(h, text) { await sleep(50); const ver = String(Date.now()); localStorage.setItem('mock_doc', JSON.stringify({ h, ver, text })); return ver; }
export async function nowPull() { await sleep(30); return localStorage.getItem('mock_now'); }
export async function nowPush(h, text) { await sleep(30); localStorage.setItem('mock_now', '\n' + text); localStorage.setItem('mock_now_n', String(1 + +(localStorage.getItem('mock_now_n') || 0))); return true; }
export async function resolve() { return { g: true, c: true }; }
export function connected() { return true; }
export async function topics() {
  return [...(window.__topicsX || []), ...(window.__mockInbox ? [{ id: 9000, title: 'Разобрать' }] : []), { id: 1, title: 'General' }, { id: 208, title: 'Любимое' }, { id: 1988, title: 'Мрачное и сюжетное' }, { id: 2069, title: 'Тяжёлое и боевое' }, { id: 2118, title: 'Лиричное и грустное' }];
}
export async function searchPage(src, kind, { q = '', offsetId = 0, minId = 0, limit = 100 } = {}) {
  await sleep(src === 'c' ? 120 : 30);
  let arr = DATA[src][kind].slice().sort((x, y) => y.id - x.id);
  if (q) { const n = q.toLowerCase(); arr = arr.filter((r) => ((r.a || '') + ' ' + (r.t || r.cap)).toLowerCase().includes(n)); }
  const count = arr.length;
  if (minId) arr = arr.filter((r) => r.id > minId);
  if (offsetId) arr = arr.filter((r) => r.id < offsetId);
  arr = arr.slice(0, limit);
  return { recs: arr.map((r) => ({ ...r })), ids: arr.map((r) => r.id), count };
}
export async function download(src, id, onProgress, ctl) {
  // как tg.js: песню, которую ждут прямо сейчас, качают одну — остальные стоят (dlsched.js)
  const untrack = track(ctl);
  try { await waitTurn(ctl); return await download0(src, id, onProgress, ctl); } finally { untrack(); }
}
async function download0(src, id, onProgress, ctl) {
  // тест удалённого поста: window.__mockGone = ['g12', …] — как Telegram: «сообщение не найдено»
  if (window.__mockGone && window.__mockGone.includes(src + id)) { await sleep(50); const e = new Error('сообщение ' + id + ' не найдено'); e.gone = true; throw e; }
  if (noNet()) { await sleep(50); throw new Error('mock: нет сети'); }
  const f = 't2_' + ((id % 5) + 1) + '.flac';
  const r = await fetch(f);
  const b = new Uint8Array(await r.arrayBuffer());
  for (let i = 1; i <= 4; i++) {
    if (ctl.cancelled) throw new Error('отменено');
    await sleep(window.__mockSlow || 150);
    while (ctl.paused && !ctl.cancelled) await sleep(100);
    await waitTurn(ctl);
    // тест обрыва связи посреди песни: window.__mockBreak = сколько раз оборвать на 3/4 файла
    // тест «звук встал в фоне»: window.__mockHang = на сколько мс зависнуть на середине файла
    if (i === 3 && window.__mockHang > 0) { const h = window.__mockHang; window.__mockHang = 0; await sleep(h); }
    if (i === 3 && window.__mockBreak > 0) { window.__mockBreak--; throw new Error('mock: связь пропала'); }
    onProgress((b.length * i) / 4, b.length);
    // тест экономной загрузки: что решил плеер про темп на каждой четверти файла
    if (ctl.pace) (window.__paceLog = window.__paceLog || []).push([id, i, ctl.pace((b.length * i) / 4, b.length), !!(ctl.boost && ctl.boost())]);
    if (ctl.onContig) ctl.onContig(b, Math.floor((b.length * i) / 4), i === 4, 'audio/flac');
    if (i === 2 && ctl.onPrefix) ctl.onPrefix(b.slice(0, b.length / 2), 'audio/flac', window.__mockEta);
  }
  return { bytes: b, mime: 'audio/flac' };
}
export async function cover(src, id, kind, big) {
  if (big && kind !== 'photo') return null;
  const W = big ? 800 : 320, k = W / 320;
  (window.__mockBig = window.__mockBig || []).push(big ? 1 : 0);
  if (window.__mockCover) { const u = window.__mockCover(src, id); if (u) return (await fetch(u)).blob(); } // проверка вида на настоящих картинках
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const x = c.getContext('2d');
  const hu = hash(src + id) % 360;
  const gr = x.createLinearGradient(0, 0, W, W);
  gr.addColorStop(0, 'hsl(' + hu + ',60%,45%)'); gr.addColorStop(1, 'hsl(' + ((hu + 60) % 360) + ',60%,20%)');
  x.fillStyle = gr; x.fillRect(0, 0, W, W);
  x.fillStyle = 'rgba(255,255,255,.85)'; x.font = 'bold ' + 120 * k + 'px sans-serif'; x.fillText('♪', 110 * k, 200 * k);
  await sleep(80);
  return new Promise((res) => c.toBlob(res, 'image/jpeg'));
}
export function logout() {}
export async function speedTest(src, id, secs = 30, threads = 8, rate = 0) { await sleep(Math.min(secs, 3) * 1000); return { mb: 12.5, secs: Math.min(secs, 3), first: 0.4, floods: rate ? 0 : 1, prem: rate ? 0 : 1, wait: rate ? 0 : 5, threads, rate, floodAt: rate ? null : { mb: 10, s: 2.4 }, err: '' }; }
// логи семьи: в тесте — в памяти страницы
const mlog = window.__mockLog = [];
export async function logPost(text) { await sleep(50); if (window.__mockLogFail) throw new Error('нет связи'); mlog.push({ date: Math.floor(Date.now() / 1000), text }); }
export async function logRead() { await sleep(100); return mlog.slice().reverse(); }
export async function logPrune() {}
// тест: window.__mockIdx = [{id, kind, v, top, nA, bytes}] — файлы каталога; сам файл берётся по адресу __idx/<id>
export async function catalogFiles() { return window.__mockIdx || null; }
export async function catalogDownload(id, onProgress, parts) {
  const r = await fetch('__idx/' + id);
  const b = new Uint8Array(await r.arrayBuffer());
  // проверка докачки: по кускам, как tg.js; __mockStop — «обрыв» после стольких кусков
  if (parts && window.__mockStop != null) {
    const C = 524288, n = Math.ceil(b.length / C), out = new Uint8Array(b.length), got = new Set();
    for (const [i, x] of await parts.load(id + ':' + b.length)) { out.set(x, i * C); got.add(i); }
    window.__mockParts = { had: got.size, n, took: 0 };
    for (let i = 0; i < n; i++) if (!got.has(i)) {
      if (window.__mockParts.took >= window.__mockStop) { window.__mockParts.stuck = true; await new Promise(() => {}); }
      const x = b.slice(i * C, (i + 1) * C); await sleep(15); out.set(x, i * C); got.add(i); window.__mockParts.took++; await parts.save(i, x); onProgress(got.size * C, b.length);
    }
    return out;
  }
  onProgress(b.length, b.length);
  return b;
}

export async function historyPage(src, { offsetId = 0, minId = 0, limit = 100 } = {}) {
  await sleep(src === 'c' ? 120 : 30);
  let all = DATA[src].audio.map((r) => ['audio', r]).concat(DATA[src].photo.map((r) => ['photo', r])).sort((x, y) => y[1].id - x[1].id);
  const count = all.length;
  if (minId) all = all.filter((x) => x[1].id > minId);
  if (offsetId) all = all.filter((x) => x[1].id < offsetId);
  all = all.slice(0, limit);
  return { audio: all.filter((x) => x[0] === 'audio').map((x) => ({ ...x[1] })), photo: all.filter((x) => x[0] === 'photo').map((x) => ({ ...x[1] })), ids: all.map((x) => x[1].id), count };
}
