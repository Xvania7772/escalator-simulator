// «Добавить музыку»: бросили файлы или папки — плеер сам читает теги, собирает альбомы, раскладывает по порядку и
// отправляет в группу «Моя музыка»: обложка с подписью «Артист - Альбом (год)», за ней треки. Такие посты каталог и так
// понимает (catalog.js), отдельного списка нигде нет. Тема группы — та, где этот исполнитель уже лежит.
// На телефоне и ПК ничего не хранится: закрыли плеер посередине — бросьте то же ещё раз, готовое пропустится (groupHas).
import { log, sleep, busy, norm, hash, store, markGone } from './util.js';
import { C, INBOX, groupHas, splitArtists, artistByKey, sync, syncGroup, catchUp, isInbox, topicByName, soloTopics, misplaced, goneNoted, syncTopics, inboxTopic, inboxNew, ownerNow } from './catalog.js';
import { related, similar } from './mixes.js';
import { readTags, baseDir } from './tags.js';
import { noNet, netWait } from './net.js';
import { lib, saveLib } from './cloud.js';

let B = null;
export const setAddBackend = (b) => { B = b; };
const AUDIO = /\.(flac|mp3|m4a|aac|wav|og[ga]|opus|alac)$/i, IMAGE = /\.(jpe?g|png|webp)$/i;
const MAX_FILE = 400 * 1048576; // больше плеер не проиграет (iPhone не удержит)
const MIME = { flac: 'audio/flac', mp3: 'audio/mpeg', m4a: 'audio/mp4', alac: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg' };
// groups: [{ artist, album, year, topic: {id, title} | null, items: [{file, tag, st}], st: '' | 'up' | 'ok' | 'err' , sent}]
export const add = { active: false, reading: 0, readN: 0, groups: [], total: 0, done: 0, failed: 0, dup: 0, bad: 0, frac: 0, cur: '', err: '', stop: false, inbox: false };
const subs = new Set();
export const onAdd = (f) => { subs.add(f); return () => subs.delete(f); };
const emit = (big) => subs.forEach((f) => { try { f(big); } catch (e) { log('добавление: ' + e.message); } });

// ---------- что бросили ----------
// → [{file, dir}] — папки обходим целиком. Записи (webkitGetAsEntry) взять надо сразу, пока событие не кончилось
export function dropped(dt) {
  const ents = [...(dt.items || [])].map((i) => (i.kind === 'file' && i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
  if (!ents.length) return Promise.resolve([...(dt.files || [])].map((file) => ({ file, dir: '' })));
  const out = [];
  const walk = async (e, dir) => {
    if (e.isFile) { const file = await new Promise((r) => e.file(r, () => r(null))); if (file) out.push({ file, dir }); return; }
    const rd = e.createReader();
    for (;;) { const l = await new Promise((r) => rd.readEntries(r, () => r([]))); if (!l.length) break; for (const x of l) await walk(x, dir ? dir + '/' + e.name : e.name); }
  };
  return (async () => { for (const e of ents) await walk(e, ''); return out; })();
}
export const picked = (list) => [...list].map((file) => ({ file, dir: (file.webkitRelativePath || '').split('/').slice(0, -1).join('/') }));

// длительность, которой нет в тегах (MP3, WAV), — у самого браузера
function duration(file) {
  return new Promise((res) => {
    const a = new Audio(), u = URL.createObjectURL(file), end = (d) => { clearTimeout(tm); a.removeAttribute('src'); URL.revokeObjectURL(u); res(isFinite(d) ? d : 0); };
    const tm = setTimeout(() => end(0), 6000);
    a.preload = 'metadata'; a.onloadedmetadata = () => end(a.duration); a.onerror = () => end(0); a.src = u;
  });
}
const VA = /^(va|v\/a|v\.a\.?|various( artists)?|сборник|разные( исполнители)?)$/i;
const prim = (a) => (splitArtists(a || '')[0] || a || '').trim();
const natural = (a, b) => a.localeCompare(b, 'ru', { numeric: true });

// ---------- альбомы ----------
export function group(items) {
  const by = new Map(), singles = [];
  for (const x of items) {
    if (!x.tag.al) { singles.push(x); continue; }
    const k = norm(x.tag.al) + '|' + (x.tag.aa ? norm(x.tag.aa) : '/' + baseDir(x.dir));
    (by.get(k) || by.set(k, []).get(k)).push(x);
  }
  const out = [];
  const mk = (list, artist) => {
    const seen = new Set();
    list.sort((p, q) => (p.tag.disc || 1) - (q.tag.disc || 1) || (p.tag.n || 999) - (q.tag.n || 999) || natural(p.dir + '/' + p.file.name, q.dir + '/' + q.file.name));
    out.push({ artist, album: list[0].tag.al, year: (list.find((x) => x.tag.y) || { tag: {} }).tag.y || '', genres: list.map((x) => x.tag.g).find(Boolean) || '', dir: baseDir(list[0].dir), items: list.filter((x) => !seen.has(x) && seen.add(x)), st: '', sent: 0 });
  };
  for (const list of by.values()) {
    const aa = list[0].tag.aa, na = norm(aa);
    // исполнитель альбома должен быть и у самих треков, иначе каталог счёл бы их чужими (саундтреки, сборники лейблов)
    if (aa) { const own = list.filter((x) => { const n = norm(x.tag.a); return n.includes(na) || (n && na.includes(n)); }); mk(list, VA.test(aa) || own.length < list.length * 0.6 ? 'Various Artists' : aa); continue; }
    const cnt = new Map();
    for (const x of list) { const p = prim(x.tag.a), k = norm(p); const c = cnt.get(k) || cnt.set(k, { p, l: [] }).get(k); c.l.push(x); }
    const top = [...cnt.values()].sort((a, b) => b.l.length - a.l.length);
    if (top[0].l.length >= list.length * 0.6) mk(list, top[0].p || 'Неизвестный исполнитель');
    // «Greatest Hits» двух разных артистов, брошенные россыпью, — два альбома; много артистов по одной песне — сборник
    else if (top.every((c) => c.l.length >= 3)) for (const c of top) mk(c.l, c.p);
    else mk(list, 'Various Artists');
  }
  out.sort((a, b) => natural(a.artist, b.artist) || natural(a.year, b.year));
  const one = new Map();
  for (const x of singles) { const p = prim(x.tag.a) || 'Неизвестный исполнитель', k = norm(p); (one.get(k) || one.set(k, { artist: p, album: '', year: '', genres: '', dir: '', items: [], st: '', sent: 0 }).get(k)).items.push(x); }
  return out.concat([...one.values()]);
}
// Тема группы. Темы бывают двух видов: одного исполнителя («Эпидемия») и сборные («Тяжёлое и боевое»).
//  1. есть тема этого исполнителя — туда;  2. сборная, где у него уже лежит несколько песен;
//  3. в группе принято заводить темы исполнителям — новая тема (для альбома или трёх песен и больше);
//  4. таких тем нет вовсе — сборная, где лежат похожие.  Иначе — общая тема.
// В тему ДРУГОГО исполнителя — никогда, даже если он похож: «Ангел-Хранитель» так попал в «Эпидемию»
export function topicFor(artist, n = 1, album = false) {
  if (!artist || VA.test(artist) || /^неизвестный исполнитель$/i.test(artist)) return null;
  const own = topicByName(artist);
  if (own) return own;
  const solo = soloTopics(), mix = new Map(C.topics.filter((x) => x !== C.favTopic && x.id !== 1 && !solo.has(x.id)).map((x) => [x.id, x]));
  const vote = (ans, min) => {
    const m = new Map();
    for (const an of ans) { const a = artistByKey(an); if (a) for (const t of a.tracks) if (t.tps) for (const id of t.tps) if (mix.has(id)) m.set(id, (m.get(id) || 0) + 1); }
    const b = [...m].sort((x, y) => y[1] - x[1])[0];
    return b && b[1] >= min ? mix.get(b[0]) : null;
  };
  const a = artistByKey(norm(artist)), home = a ? vote([a.an], solo.size ? 3 : 1) : null;
  if (home) return home;
  if (solo.size) return album || n >= 3 ? { id: 0, title: artist, make: true } : a ? vote([a.an], 1) : null;
  if (!a) return null;
  let near = [];
  try { near = similar(a.an, 8).concat(related(a.an, 8)); } catch (e) {}
  return vote([...new Set(near)], 1);
}
const tagWord = (g) => g.split(/[;,/|]/).map((x) => x.trim().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '')).filter((x) => x && !/^\d+$/.test(x)).slice(0, 4).map((x) => '#' + x).join(' ');
export function caption(g, n) {
  const cl = (s) => s.replace(/\s+[-–—]\s+/g, '-').replace(/#/g, '♯').replace(/\s+/g, ' ').trim();
  const al = g.album.replace(/#/g, '♯').replace(/\s+/g, ' ').trim(), y = g.year && !/\(\d{4}\)/.test(al) ? ' (' + g.year + ')' : '';
  return [cl(g.artist) + ' - ' + al + y, tagWord(g.genres), 'Треков: ' + n].filter(Boolean).join('\n').slice(0, 1000);
}

// ---------- обложка ----------
async function jpeg(src, max, q) {
  const bm = await createImageBitmap(src), k = Math.min(1, max / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
  c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); if (bm.close) bm.close();
  return new Promise((r) => c.toBlob(r, 'image/jpeg', q));
}
async function drawn(g) { // своей нет — рисуем: без фото каталог альбома не увидит
  const c = document.createElement('canvas'), x = c.getContext('2d'), hu = hash(norm(g.artist + g.album)) % 360; c.width = c.height = 800;
  const gr = x.createLinearGradient(0, 0, 800, 800); gr.addColorStop(0, 'hsl(' + hu + ',55%,42%)'); gr.addColorStop(1, 'hsl(' + (hu + 60) % 360 + ',60%,16%)');
  x.fillStyle = gr; x.fillRect(0, 0, 800, 800); x.fillStyle = '#fff'; x.textBaseline = 'top';
  const put = (s, size, y, a) => { x.globalAlpha = a; x.font = '700 ' + size + 'px sans-serif'; let l = ''; for (const w of s.split(' ')) { if (l && x.measureText(l + ' ' + w).width > 680) { x.fillText(l, 60, y, 680); y += size * 1.15; l = w; } else l = l ? l + ' ' + w : w; } x.fillText(l, 60, y, 680); return y + size * 1.3; };
  put(g.artist, 40, put(g.album, 76, 90, 1), 0.75);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
}
async function picOf(x) { const p = (await readTags(x.file, true)).pic; if (x.r) x.file.free(); return p && p.bytes.length > 100 ? new Blob([p.bytes], { type: p.mime || 'image/jpeg' }) : null; }
let images = []; // картинки из папок: [{file, dir}]
async function coverFor(g) {
  for (const x of g.items.slice(0, 3)) { try { const p = await picOf(x); if (p) return await jpeg(p, 1280, 0.9); } catch (e) {} }
  const im = g.dir ? images.filter((i) => i.dir === g.dir || i.dir.startsWith(g.dir + '/')) : [];
  const best = im.find((i) => /cover|folder|front|облож/i.test(i.file.name)) || (im.length === 1 ? im[0] : null);
  if (best) try { return await jpeg(best.file, 1280, 0.9); } catch (e) {}
  return drawn(g);
}

// ---------- работа ----------
const sent = new Set(); // отправленное в этом запуске: каталог узнает о нём только после сверки
const sigOf = (x) => x.file.size + '|' + norm(x.tag.t);
let chain = Promise.resolve();
// files: [{file, dir}] → сколько из них музыка (остальное делается само)
export function addFiles(files) {
  const music = files.filter((x) => AUDIO.test(x.file.name) && !/^\._/.test(x.file.name));
  if (!music.length) return 0;
  if (add.active && add.stop) return -1; // ещё останавливается прошлое
  if (!add.active) begin(false);
  add.inbox = false;
  images.push(...files.filter((x) => IMAGE.test(x.file.name)));
  add.reading += music.length; emit(true);
  start(music);
  return music.length;
}
function begin(inbox) { Object.assign(add, { active: true, reading: 0, readN: 0, groups: [], total: 0, done: 0, failed: 0, dup: 0, bad: 0, frac: 0, cur: '', err: '', stop: false, inbox }); images = []; }
function start(music) { return (chain = chain.then(() => run(music)).catch((e) => { if (add.stop && e.message === 'остановлено') return; log('добавление: ' + (e.message || e)); add.err = e.message || String(e); }).then(() => { if (!add.reading) return finish(); })); }
export function stopAdd() { if (!add.active) return; add.stop = true; emit(true); }
async function finish() {
  if (!add.active) return;
  const n = add.done;
  images = [];
  if (n) { add.cur = 'обновляю каталог'; emit(true); try { await sync(true); } catch (e) {} }
  await catchUp();
  rekey((k) => { const v = C.byKey.get(k); return v && v.key !== k && isInbox(k) ? v.key : k; });
  if (add.reading) return; // пока сверялись, добавили ещё
  add.active = false; add.cur = '';
  log('добавление: отправлено ' + n + ', уже было ' + add.dup + ', не вышло ' + (add.failed + add.bad) + (add.stop ? ' (остановлено)' : ''));
  emit(true);
}
// ---------- тема «Разобрать» ----------
// Пересланный файл: теги читаем из его начала прямо в Telegram, кусками по 128 КБ; в памяти — куски одного файла
const PART = 131072;
class TgFile {
  constructor(r, name) { this.mid = r.id; this.size = r.s; this.name = name; this.parts = new Map(); }
  slice(a, b) { return { arrayBuffer: () => this.read(a, Math.min(b, this.size)) }; }
  async read(a, b) {
    const out = new Uint8Array(Math.max(0, b - a)), ids = [];
    for (let i = Math.floor(a / PART); i * PART < b; i++) ids.push(i);
    let k = 0;
    const w = async () => {
      while (k < ids.length) {
        const i = ids[k++];
        if (!this.parts.has(i)) { while (busy.loading && !add.stop) await sleep(300); this.parts.set(i, await B.groupPart(this.mid, i * PART, PART)); }
        const p = this.parts.get(i), at = i * PART, s = Math.max(a, at), e = Math.min(b, at + p.length);
        if (e > s) out.set(p.subarray(s - at, e - at), s - a);
      }
    };
    await Promise.all([w(), w(), w()]);
    return out.buffer;
  }
  free() { this.parts.clear(); }
}
// чужая ли подпись над песней: «Артист - Альбом» подходит, если артист тот же; без артиста — только «2001 - Альбом»
function capOf(ph, tag) {
  if (!ph || !ph.title) return null;
  const a = norm(ph.artist), b = norm(tag.a);
  if (a ? !VA.test(ph.artist) && !(b && (a.includes(b) || b.includes(a) || a.includes(norm(prim(tag.a))))) : !ph.year) return null;
  return !tag.al || norm(tag.al).includes(norm(ph.title)) || norm(ph.title).includes(norm(tag.al)) ? ph : null;
}
export const inboxState = { paused: false, checking: false };
let lastPeek = 0;
const bad = new Set(); // не вышло в этом запуске — не долбим каждую минуту
// now — нажали «Разобрать»: и после остановки, и то, что не вышло
export async function takeInbox(now = false) {
  if (!ownerNow() || add.active || inboxState.checking || noNet() || (inboxState.paused && !now)) return 0;
  inboxState.checking = true;
  let list = [], tp = null, last = 0;
  try {
    if (now) { inboxState.paused = false; bad.clear(); }
    if (!inboxTopic() && !now) return 0;
    if (!await syncGroup(now)) { if (now) throw new Error('каталог ещё сверяется — нажмите чуть позже'); return 0; }
    if (!(tp = inboxTopic())) return 0;
    const top = store.json('inbox', null), after = top && top.t === tp.id ? top.id : 0;
    const get = () => inboxNew(after).filter((x) => !bad.has(x.r.id));
    // ещё пересылают — ждём, пока поток кончится: альбом лучше разобрать целиком
    for (let k = 0; k < 30; k++) { const n = list.length; list = get(); if (!list.length || list.length === n) break; await sleep(5000); await syncGroup(); }
    if (!list.length || add.active) { if (now) await catchUp(); return 0; }
    log('«Разобрать»: новых песен ' + list.length);
    // тот же файл переслали дважды — второй раз не читаем
    last = Math.max(...list.map((x) => x.r.id));
    const two = new Set(), n0 = list.length;
    list = list.filter(({ r }) => { const k = r.s + '|' + r.t; return !two.has(k) && two.add(k); });
    begin(true); add.dup = n0 - list.length; add.reading = list.length; emit(true);
  } finally { inboxState.checking = false; }
  const music = list.map(({ r, photo }) => ({ r, photo, dir: '', file: new TgFile(r, '') }));
  await start(music);
  const halt = add.stop || !!add.err;
  if (halt) inboxState.paused = true;
  for (const x of music) if (x.err) bad.add(x.r.id);
  // дальше этого поста смотреть не нужно (одно число). Что-то не вышло — в следующий раз пройдём ещё, готовое пропустится
  if (!halt && !music.some((x) => x.err)) store.setJson('inbox', { t: tp.id, id: last });
  return music.length;
}
export async function makeInbox() { await B.createTopic(INBOX); await syncTopics(); if (!inboxTopic()) { await sleep(1500); await syncTopics(); } return inboxTopic(); }
export const inboxLink = () => { const t = inboxTopic(); return t ? B.topicLink(t.id) : ''; };
// новая тема исполнителя; не дали создать — песни идут в общую тему
async function makeTopic(tp) {
  tp.make = false;
  try {
    await B.createTopic(tp.title.slice(0, 100)); await syncTopics();
    let t = topicByName(tp.title); if (!t) { await sleep(1500); await syncTopics(); t = topicByName(tp.title); }
    if (!t) throw new Error('тема не появилась');
    tp.id = t.id; tp.title = t.title; log('добавление: новая тема «' + t.title + '»');
  } catch (e) { log('добавление: тему «' + tp.title + '» не создать — ' + (e.errorMessage || e.message) + ', кладу в общую'); tp.none = true; }
}
// ♥ и плейлисты помнят номер поста. Пост переехал — переписываем на новый, чтобы «Разобрать» можно было чистить
function rekey(f) {
  let n = 0;
  const m = (l) => l.map((k) => { const v = f(k); if (v !== k) n++; return v; }).filter((k, i, a) => a.indexOf(k) === i);
  const L = m(lib.likes), U = m(lib.unlikes), P = lib.playlists.map((p) => m(p.tracks));
  if (!n) return;
  lib.likes = L; lib.unlikes = U; lib.playlists.forEach((p, i) => { p.tracks = P[i]; });
  saveLib(); log('«Разобрать»: ♥ и плейлисты ведут на новое место: ' + n);
}
// Легло не туда (в тему другого исполнителя): убираем из неё СВОИ посты — только те, чей оригинал точно цел в «Разобрать», —
// и раскладываем заново. → сколько песен убрано
export async function relocate() {
  if (add.active || inboxState.checking) return 0;
  const groups = misplaced(); let n = 0;
  inboxState.checking = true;
  try {
    for (const g of groups) {
      const alive = new Set(await B.aliveIn(g.items.map((x) => x.src), inboxTopic().id)), ids = g.items.filter((x) => alive.has(x.src)).map((x) => x.id);
      for (const x of g.items) if (!alive.has(x.src)) markGone('g' + x.src); // оригинала уже нет — эту песню не трогаем
      if (!ids.length) continue;
      const all = ids.length === g.items.length, del = await B.deleteOwn(all ? ids.concat(g.photos) : ids, g.topic.id);
      for (const id of del) markGone('g' + id);
      const back = new Map(g.items.filter((x) => del.includes(x.id)).map((x) => ['g' + x.id, 'g' + x.src]));
      rekey((k) => back.get(k) || k);
      n += ids.filter((id) => del.includes(id)).length;
    }
  } finally { inboxState.checking = false; }
  log('«Разобрать»: убрано не из той темы ' + n);
  if (n) { goneNoted(); store.del('inbox'); await takeInbox(true); }
  return n;
}
async function readFwd(x) {
  const i = await B.groupFile(x.r.id); x.file.name = i.name;
  if (i.voice) return false;
  x.tag = await readTags(x.file, false, '', { t: i.name && x.r.t === i.name.replace(/\.[a-z0-9]+$/i, '') ? '' : x.r.t, a: /^неизвестный исполнитель$/i.test(x.r.a) ? '' : x.r.a });
  x.file.free();
  x.tag.d = x.r.d || x.tag.d;
  const c = capOf(x.photo, x.tag);
  if (c) { x.ph = c; x.tag.al = x.tag.al || c.title; x.tag.aa = x.tag.aa || c.artist; x.tag.y = x.tag.y || c.year; x.tag.g = x.tag.g || c.genres.join(';'); }
  return true;
}
async function run(music) {
  const items = [], seen = new Map();
  // та же песня в этой же пачке (переслали или бросили дважды) — одна
  const again = (x) => { const k = norm(prim(x.tag.a)) + '|' + norm(x.tag.t) + '|' + norm(x.tag.al), l = seen.get(k) || seen.set(k, []).get(k), d = x.tag.d || 0; if (l.some((v) => Math.abs(v - d) <= 2)) return true; l.push(d); return false; };
  // теги пересланного идут по сети — читаем по пять сразу, но в работу берём по порядку
  const ahead = new Map(), read = (i) => { const y = music[i]; if (y && y.r && !ahead.has(y)) { const p = readFwd(y); p.catch(() => {}); ahead.set(y, p); } return ahead.get(y); };
  for (let i = 0; i < music.length; i++) {
    const x = music[i];
    if (add.stop) { add.reading = 0; return; }
    if (x.r) {
      for (let j = i; j < i + 5; j++) read(j);
      try { if (!await read(i)) add.bad++; else if (groupHas(x.tag, x.r.s) || again(x)) add.dup++; else items.push(x); } catch (e) { add.bad++; x.err = e.errorMessage || e.message || String(e); log('«Разобрать»: «' + x.r.t + '» — ' + x.err); }
    } else if (x.file.size > MAX_FILE || !x.file.size) { add.bad++; log('добавление: «' + x.file.name + '» — ' + (x.file.size ? 'больше 400 МБ' : 'пустой файл') + ', пропускаю'); } else {
      x.tag = await readTags(x.file, false, x.dir);
      if (!x.tag.d) x.tag.d = await duration(x.file);
      if (sent.has(sigOf(x)) || groupHas(x.tag, x.file.size) || again(x)) add.dup++; else items.push(x);
    }
    add.reading--; add.readN++; emit();
  }
  if (!items.length) { emit(true); return; }
  const gs = group(items);
  // у исполнителя одна тема на всю пачку: и для альбомов, и для отдельных песен
  const per = new Map();
  for (const g of gs) { const k = norm(g.artist), p = per.get(k) || per.set(k, { n: 0, al: false, a: g.artist }).get(k); p.n += g.items.length; p.al = p.al || !!g.album; }
  for (const p of per.values()) p.topic = topicFor(p.a, p.n, p.al);
  for (const g of gs) g.topic = per.get(norm(g.artist)).topic;
  add.groups.push(...gs); add.total += items.length; emit(true);
  log('добавление: файлов ' + music.length + ' → ' + gs.filter((g) => g.album).length + ' альбомов, ' + gs.filter((g) => !g.album).reduce((n, g) => n + g.items.length, 0) + ' отдельных песен');
  for (const g of gs) {
    if (add.stop) return;
    if (add.inbox && g.items[0].r) { // плеер открыт и на другом устройстве: оно могло уже разложить этот альбом
      if (Date.now() - lastPeek > 15000) { lastPeek = Date.now(); await syncGroup(); }
      const left = g.items.filter((x) => !groupHas(x.tag, x.r.s)), n = g.items.length - left.length;
      if (n) { add.dup += n; add.total -= n; g.items = left; if (!left.length) { g.st = 'ok'; emit(true); continue; } }
    }
    if (g.topic && g.topic.make) await makeTopic(g.topic);
    g.st = 'up'; emit(true);
    let cover = null;
    const ph = g.album && g.items.every((x) => x.ph && x.ph.id === g.items[0].ph.id) ? g.items[0].ph : null;
    if (ph) await tryHard((id) => B.copyPhoto(ph.id, caption(g, g.items.length), g.topic ? g.topic.id : 0, id), 'обложка «' + g.album + '»');
    else if (g.album) { cover = await coverFor(g); await tryHard((id) => B.addPhoto(cover, caption(g, g.items.length), g.topic ? g.topic.id : 0, id), 'обложка «' + g.album + '»'); }
    for (const x of g.items) {
      if (add.stop) break;
      add.cur = x.tag.t; add.frac = 0; emit();
      if (x.r) {
        try { await tryHard((id) => B.copyAudio(x.r.id, g.topic ? g.topic.id : 0, id), '«' + x.tag.t + '»'); g.sent++; add.done++; } catch (e) {
          if (add.stop) break;
          x.err = e.errorMessage || e.message || String(e);
          if (e.fatal) { g.st = 'err'; add.stop = true; throw e; }
          add.failed++; log('«Разобрать»: «' + x.tag.t + '» — ' + x.err);
        }
        emit(); await sleep(300); continue;
      }
      try {
        let th = null;
        try { const p = g.album ? cover : await picOf(x); if (p) th = await jpeg(p, 320, 0.82); } catch (e) {}
        const ext = (/\.([a-z0-9]+)$/i.exec(x.file.name) || [])[1].toLowerCase();
        const meta = { t: x.tag.t || x.file.name, a: x.tag.a || g.artist, d: Math.round(x.tag.d || 0), mime: MIME[ext] || 'audio/mpeg', name: x.file.name, topic: g.topic ? g.topic.id : 0 };
        await tryHard((id) => B.addAudio(x.file, meta, th, (f) => { add.frac = f; emit(); }, () => add.stop, id), '«' + meta.t + '»');
        sent.add(sigOf(x)); g.sent++; add.done++;
      } catch (e) {
        if (add.stop) break;
        if (e.fatal) { g.st = 'err'; add.stop = true; throw e; }
        add.failed++; x.err = e.errorMessage || e.message || String(e); log('добавление: «' + x.file.name + '» — ' + x.err);
      }
      add.frac = 0; emit();
    }
    g.st = g.sent === g.items.length ? 'ok' : 'err'; emit(true);
  }
}
// Повторы: связь пропала — ждём; Telegram просит подождать — ждём сколько сказал; писать в группу нельзя — сразу стоп.
// id — один на все попытки: если первая всё же дошла, второй такой же пост Telegram не создаст
async function tryHard(f, what) {
  const id = BigInt(Date.now()) * BigInt(1000000) + BigInt(Math.floor(Math.random() * 1000000));
  for (let k = 0; ; k++) {
    while (busy.loading && !add.stop) await sleep(400); // песня грузится — не мешаем
    while (noNet() && !add.stop) await netWait(30000);
    if (add.stop) throw new Error('остановлено');
    try { return await f(id); } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      if (/RANDOM_ID_DUPLICATE/.test(m)) return null;
      if (/WRITE_FORBIDDEN|SEND_\w+_FORBIDDEN|ADMIN_REQUIRED|USER_BANNED|CHANNEL_PRIVATE|нет группы/.test(m)) { const x = new Error('аккаунту плеера нельзя писать в группу «Моя музыка» (' + m + ')'); x.fatal = true; throw x; }
      const w = /FLOOD\w*WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (add.stop || e.name === 'NotFoundError' || e.name === 'NotReadableError' || k >= (w ? 20 : 4)) throw e;
      log('добавление: ' + what + ' — ' + m + ', повторю');
      await sleep(w ? (+w[1] + 1) * 1000 : 2000 * (k + 1));
    }
  }
}
