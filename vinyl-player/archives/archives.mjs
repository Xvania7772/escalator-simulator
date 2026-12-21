// Архивы из чата обсуждений clubfanlossless → треки в закрытом канале «Vinyl · архивы».
// Читает чат и скачивает архивы второй аккаунт (TG_WORK, см. work.mjs), а если его нет — твинк (TG_INDEXER). Заливает отдельный бот (ARCH_BOT):
// если Telegram его ограничит, плеер семьи не пострадает.
// Канал создаёт твинк — все входы плеера (это один аккаунт) видят его сами.
// Формат постов как у канала: фото-обложка с подписью «Исполнитель - Альбом (год)» и жанрами, за ним треки.
// Уже залитые архивы узнаём по строке «src:<id сообщения в чате>» в подписи обложки.
// В публичный лог — только числа.
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { CustomFile } from 'telegram/client/uploads.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { WORK as ON_WORK, workKey, workDevice, NO_CHANNEL } from './index.mjs';
import { runBackup } from './backup.mjs';

const LIMIT = parseInt(process.env.ARCH_LIMIT || '30', 10);       // архивов за запуск
const BUDGET = parseInt(process.env.ARCH_MINUTES || '200', 10) * 60000;
const MAX_MB = parseInt(process.env.ARCH_MAX_MB || '40000', 10);  // архив (все части вместе) больше — пропускаем: на диске ~86 ГБ, нужно ~2× на распаковку
const PIPE = process.env.ARCH_PIPELINE !== '0';   // качать следующий, пока заливается текущий (на ПК включено, если следующий помещается на диск)
// кусков по 1 МБ в полёте при скачивании — на одно соединение. 12 вместо 6 не дало ничего (20.12: ~4,7 МБ/с и так и так):
// Telegram ограничивает соединение (замер 20.12: одно 5,7 МБ/с, два 11,4). Поэтому качают ARCH_DL_CONN−1 отдельных
// соединений того же бота (общая очередь кусков), а основное — только заливка: когда скачивание шло и по нему,
// заливка упала с 8–15 до ~4 МБ/с. Замер при старте сравнивает основное и отдельные; прибавки нет — качает основное.
// ARCH_DL_CONN=1 — как было (всё по одному соединению)
const DL_PAR = Math.max(1, parseInt(process.env.ARCH_DL_PAR || '6', 10));
const CHUNK_TO = Math.max(5000, parseInt(process.env.ARCH_CHUNK_TO || '60000', 10)); // таймаут одного куска (мс)
const DL_CONN = Math.max(1, Math.min(5, parseInt(process.env.ARCH_DL_CONN || '3', 10)));
const KEEP = parseFloat(process.env.ARCH_KEEP_GB || '0') * 1073741824; // столько места на диске не трогать
const PAUSE_FILE = process.env.ARCH_PAUSE_FILE || ''; // появился файл — дозаливаем текущий архив и выходим
const TITLE = 'Vinyl · архивы';
const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
const WORK = process.env.ARCH_DIR || (process.env.GITHUB_ACTIONS ? '/mnt/arch' : path.resolve('work')); // на ПК — папка work рядом
const T0 = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);
const MB = (b) => Math.round(b / 1048576);
const summary = (m) => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, m + '\n\n'); };
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 << 20, timeout: 1200000, ...opt }).toString();
// Программы: на Linux — из PATH; на Windows 7-Zip обычно не в PATH — ищем в Program Files (или ARCH_7Z).
// Нет unrar — RAR распаковывает 7-Zip; нет zip — разбитый zip отдаём 7-Zip как есть.
const has = (cmd) => { try { execFileSync(cmd, [], { stdio: 'ignore', timeout: 15000 }); return true; } catch (e) { return e.code !== 'ENOENT'; } }; // ненулевой код — программа есть
const SEVEN = process.env.ARCH_7Z || ['7z', '7zz', 'C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe'].find((c) => (c.includes('\\') ? fs.existsSync(c) : has(c))) || '7z';
const UNRAR = !process.env.ARCH_NO_UNRAR && has('unrar');
const ZIP = has('zip');
const tryRun = (cmd, args) => { try { return run(cmd, args); } catch (e) { return null; } };
// как tryRun, но при ошибке возвращает и её текст (нужно узнать «нет следующего тома»)
const tryRunErr = (cmd, args) => { try { return { ok: true, out: run(cmd, args) }; } catch (e) { return { ok: false, code: e.status != null ? e.status : e.code, out: String(e.stdout || '') + String(e.stderr || '') }; } };

// счётчики для лога (только числа)
const N = { arch: 0, archMB: 0, dlSec: 0, upMB: 0, upSec: 0, albums: 0, tracks: 0, conv: 0, cue: 0, mp3: 0, flood: 0, floodSec: 0, fail: {} };
const failed = (why) => { N.fail[why] = (N.fail[why] || 0) + 1; };

// ---------- подключение ----------
const key = workKey();
const ss = new StringSession(key.session);
ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
const tw = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 120, deviceModel: workDevice(), systemVersion: 'GitHub Actions', appVersion: '1.0' });
tw.setLogLevel('none'); // «Unhandled error while receiving data» при обрывах доп. соединений — шум, ошибки ловим сами
await tw.connect();
const bot = new TelegramClient(new StringSession(''), key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 0 });
bot.setLogLevel('none');
await bot.start({ botAuthToken: process.env.ARCH_BOT });
const botMe = await bot.getMe();
say('бот вошёл');
// доп. соединения того же бота (свои сессии; ключ тот же) — только для скачивания
let botsX = [];
for (let k = 1; k < DL_CONN; k++) {
  const c = new TelegramClient(new StringSession(''), key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 0 });
  c.setLogLevel('none');
  try { await Promise.race([c.start({ botAuthToken: process.env.ARCH_BOT }), sleep(60000).then(() => { throw new Error('TIMEOUT'); })]); botsX.push(c); }
  catch (e) { say('доп. соединение бота не открылось (' + String(e.errorMessage || e.message || '').replace(/[^A-Za-z_ :0-9]/g, '').slice(0, 40) + ') — качаю одним'); try { await c.disconnect(); } catch (e2) {} break; }
}
const dlBots = () => (botsX.length ? botsX : [bot]);
// Доп. соединение, которое зависло (3 таймаута подряд), не переподключаем на месте: 20.12 так вышла петля —
// gramjs сам переподключался параллельно с нами («sender already has some hanging states»), connect() не
// завершался, а в лог сыпалось MaxListenersExceededWarning. Теперь оно выбывает из скачивания сразу (куски
// докачивают остальные), а перед следующим архивом закрывается насовсем (destroy) и заменяется новым.
async function healBots() {
  if (!botsX.some((c) => c.broken)) return;
  const keep = [];
  let fresh = 0;
  for (const c of botsX) {
    if (!c.broken) { keep.push(c); continue; }
    try { await withTO(c.destroy(), 10000, 'закрытие'); } catch (e) {}
    const n = new TelegramClient(new StringSession(''), key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 0 });
    n.setLogLevel('none');
    try { await withTO(n.start({ botAuthToken: process.env.ARCH_BOT }), 60000, 'вход'); keep.push(n); fresh++; }
    catch (e) { try { await withTO(n.destroy(), 10000, 'закрытие'); } catch (e2) {} }
  }
  botsX = keep;
  N.healed = (N.healed || 0) + fresh;
  say('зависшие соединения бота заменены: новых ' + fresh + ', работает ' + botsX.length + (botsX.length ? '' : ' — качаю основным'));
}

// ---------- канал ----------
let chan = null;
for await (const d of tw.iterDialogs({})) if (d.isChannel && d.title === TITLE) { chan = d.entity; break; }
if (!chan && ON_WORK) throw new Error(NO_CHANNEL(TITLE));
say(ON_WORK ? 'аккаунт: рабочий (второй)' : 'аккаунт: твинк');
if (!chan) {
  const r = await tw.invoke(new Api.channels.CreateChannel({ broadcast: true, title: TITLE, about: 'Распакованные архивы для плеера' }));
  chan = r.chats[0];
  say('канал создан');
}
// права бота раздаёт твинк (владелец канала); рабочий аккаунт админов не назначает — бот уже админ (это делает привязка)
if (!ON_WORK) try {
  await tw.invoke(new Api.channels.EditAdmin({ channel: chan, userId: await tw.getInputEntity(botMe.username), rank: '',
    adminRights: new Api.ChatAdminRights({ postMessages: true, editMessages: true, deleteMessages: true }) }));
} catch (e) { const m = e.errorMessage || e.message; if (!/NOT_MODIFIED/.test(m)) say('права бота: ' + m); }
// бот видит канал по id (боту можно без ключа доступа)
const bChan = (await bot.invoke(new Api.channels.GetChannels({ id: [new Api.InputChannel({ channelId: chan.id, accessHash: BigInt(0) })] }))).chats[0];
say('бот видит канал: ' + (bChan ? 'да' : 'нет'));

// что уже залито
// Альбом, залитый не до конца (запуск оборвали посреди заливки), удаляем целиком и заливаем заново:
// после обложки с «src:» идут треки; их должно быть столько, сколько написано в «Треков: N».
const done = new Set();
// Пропуск навсегда (только на ПК, файл ARCH_SKIP_FILE): тома наборов, которые нельзя распаковать поодиночке, и архивы без
// аудио. Без этого их заново качали при каждом запуске (~20 мин на большой том). Только номера сообщений, не больше 20 тыс.
const SKIP_FILE = process.env.ARCH_SKIP_FILE || '';
const skip = new Set();
try { if (SKIP_FILE) for (const l of fs.readFileSync(SKIP_FILE, 'utf8').split(/\r?\n/)) if (/^\d+/.test(l)) skip.add(+l.split(/\s/)[0]); } catch (e) {}
function skipForever(id, why) {
  if (!SKIP_FILE || skip.has(id)) return;
  skip.add(id);
  try { if (skip.size <= 20000) fs.appendFileSync(SKIP_FILE, id + ' ' + why + '\n'); } catch (e) {}
}
let posts = 0, loose = [];
const staleFwd = [];
const bySrc = new Map(); // src → { ok, ids }
for await (const m of tw.iterMessages(chan, {})) { // от новых к старым
  posts++;
  const s = /(?:^|\n)src:(\d+)/.exec(m.message || '');
  if (!s) {
    const fn = m.media && m.media.document ? ((m.media.document.attributes || []).find((a) => a.className === 'DocumentAttributeFilename') || {}).fileName || '' : '';
    if (/\.(rar|zip|7z|r\d\d|z\d\d|\d{3})$/i.test(fn)) { staleFwd.push(m.id); continue; } // архив, пересланный боту и не удалённый (запуск оборвали)
    if (m.media && m.media.document) loose.push(m.id);
    continue;
  }
  const want = +((/Треков:\s*(\d+)/.exec(m.message) || [])[1] || 0);
  const e = bySrc.get(+s[1]) || { ok: true, ids: [] };
  if (want && loose.length < want) e.ok = false;
  e.ids.push(m.id, ...loose);
  bySrc.set(+s[1], e);
  loose = [];
}
const broken = [];
for (const [src, e] of bySrc) { if (e.ok) done.add(src); else broken.push(...e.ids); }
for (let i = 0; i < broken.length; i += 100) await tw.deleteMessages(chan, broken.slice(i, i + 100), { revoke: true });
if (staleFwd.length) await bot.deleteMessages(bChan, staleFwd, { revoke: true }).catch(() => {});
say('в канале постов ' + posts + ', архивов уже залито ' + done.size + ', недолитых удалено постов ' + broken.length);

// ---------- чат: свежие архивы от админов ----------
const chanE = await tw.getEntity('clubfanlossless');
const full = await tw.invoke(new Api.channels.GetFullChannel({ channel: chanE }));
const chat = (full.chats || []).find((c) => String(c.id) === String(full.fullChat.linkedChatId));
let admins = new Set();
try {
  const r = await tw.invoke(new Api.channels.GetParticipants({ channel: chat, filter: new Api.ChannelParticipantsAdmins(), offset: 0, limit: 100, hash: BigInt(0) }));
  admins = new Set((r.participants || []).map((p) => String(p.userId)));
} catch (e) { say('админы: ' + (e.errorMessage || e.message)); }
const fileName = (doc) => ((doc.attributes || []).find((a) => a.className === 'DocumentAttributeFilename') || {}).fileName || '';
const todo = [];
let pages = 0, skBig = 0;
// Многотомные архивы: «x.part1.rar, x.part2.rar…», «x.rar + x.r00, x.r01…», «x.zip + x.z01…», «x.7z.001, x.7z.002…».
// Части собираются поиском по имени, качаются в одну папку под одним именем «set» с теми же окончаниями — так их видят unrar/7z.
// src (что пишется в подписи) — id самой ранней части.
export function partOf(fn) {
  let m;
  if ((m = /^(.*)\.part0*(\d+)\.rar$/i.exec(fn))) return { base: m[1], kind: 'rar', idx: +m[2] };
  if ((m = /^(.*)\.r(\d\d)$/i.exec(fn))) return { base: m[1], kind: 'rarold', idx: +m[2] + 1 };
  if ((m = /^(.*)\.z(\d\d)$/i.exec(fn))) return { base: m[1], kind: 'zip', idx: +m[2] };
  if ((m = /^(.*\.(?:7z|zip|rar))\.(\d{3})$/i.exec(fn))) return { base: m[1], kind: 'num', idx: +m[2] };
  return null;
}
// главный файл старых наборов: x.rar — первый том (0), x.zip — последний (999)
const mainOf = (fn, base, kind) => (kind === 'rarold' && fn.toLowerCase() === (base + '.rar').toLowerCase() ? 0 : kind === 'zip' && fn.toLowerCase() === (base + '.zip').toLowerCase() ? 999 : -1);
const senderOf = (m) => (m.fromId && m.fromId.userId ? String(m.fromId.userId) : '');
// все части набора: поиск по имени в чате, только от того же отправителя
async function partsOf(set) {
  const out = new Map();
  for (let off = 0, n = 0; n < 5; n++) {
    let r;
    try { r = await tw.invoke(new Api.messages.Search({ peer: chat, q: set.base.replace(/[._\-]+/g, ' ').slice(0, 64), filter: new Api.InputMessagesFilterDocument(), minDate: 0, maxDate: 0, offsetId: off, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0) })); }
    catch (e) { const fw = /FLOOD_WAIT_(\d+)/.exec(e.errorMessage || e.message || ''); if (fw) { await sleep((+fw[1] + 1) * 1000); n--; continue; } break; }
    const ms = r.messages || [];
    for (const m of ms) {
      const doc = m.media && m.media.document;
      if (!doc || senderOf(m) !== set.from) continue;
      const fn = fileName(doc), p = partOf(fn);
      let idx = p && p.kind === set.kind && p.base.toLowerCase() === set.base.toLowerCase() ? p.idx : mainOf(fn, set.base, set.kind);
      if (idx < 0 || out.has(idx)) continue;
      out.set(idx, { m, doc, name: 'set' + fn.slice(set.base.length) });
    }
    if (ms.length < 100) break;
    off = Math.min(...ms.map((m) => m.id));
    await sleep(1000);
  }
  const idx = [...out.keys()].sort((a, b) => a - b);
  const first = { rar: 1, rarold: 0, zip: 1, num: 1 }[set.kind];
  const last = set.kind === 'zip' ? idx.filter((i) => i !== 999).pop() : idx[idx.length - 1];
  let whole = idx.length > 0 && idx[0] === first && (set.kind !== 'zip' || out.has(999));
  for (let i = first; whole && i <= last; i++) if (!out.has(i)) whole = false;
  const list = idx.map((i) => out.get(i));
  // с чего распаковывать: первый том; у zip — x.zip
  const entry = set.kind === 'zip' ? out.get(999) : out.get(idx[0]);
  return { whole, list, entry, src: list.length ? Math.min(...list.map((x) => x.m.id)) : 0, size: list.reduce((s, x) => s + Number(x.doc.size), 0) };
}
const seenSets = new Set();
let nSets = 0;
async function scan() {
  let off = 0;
  while (todo.length < LIMIT && pages < 3000) {
    let r;
    try { r = await tw.invoke(new Api.messages.Search({ peer: chat, q: '', filter: new Api.InputMessagesFilterDocument(), minDate: 0, maxDate: 0, offsetId: off, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0) })); }
    catch (e) { const m = e.errorMessage || e.message; const fw = /FLOOD_WAIT_(\d+)/.exec(m); if (fw) { N.flood++; N.floodSec += +fw[1]; await sleep((+fw[1] + 1) * 1000); continue; } say('поиск: ' + m); return; }
    if (!r.messages || !r.messages.length) return;
    off = Math.min(...r.messages.map((m) => m.id));
    pages++;
    for (const m of r.messages) {
      const doc = m.media && m.media.document;
      if (!doc || todo.length >= LIMIT) continue;
      const from = senderOf(m);
      if (!admins.has(from)) continue;
      const fn = fileName(doc), p = partOf(fn);
      if (p) {
        const key = from + '|' + p.kind + '|' + p.base.toLowerCase();
        if (seenSets.has(key)) continue;
        seenSets.add(key);
        const set = await partsOf({ ...p, from });
        if (!set.list.length || done.has(set.src)) continue;
        nSets++;
        if (!set.whole) { failed('не все части'); continue; }
        if (set.size > MAX_MB * 1048576) { skBig++; continue; }
        todo.push({ src: set.src, set, size: set.size, ext: p.kind === 'rar' || p.kind === 'rarold' ? 'rar' : /\.rar$/i.test(set.base) ? 'rar' : '7z' });
        continue;
      }
      const ext = (/\.(rar|zip|7z)$/i.exec(fn) || [, ''])[1].toLowerCase();
      if (!ext || done.has(m.id) || skip.has(m.id)) continue;
      if (Number(doc.size) > MAX_MB * 1048576) { skBig++; continue; }
      todo.push({ src: m.id, m, doc, size: Number(doc.size), ext });
    }
    await sleep(1000); // аккаунт общий с плеером семьи
  }
}
// весь чат сверху (страниц немного: только документы); уже залитое пропускается по src
await scan();
say('к заливке ' + todo.length + ' архивов, из них многотомных ' + todo.filter((x) => x.set).length + ' (просмотрено страниц ' + pages + ', наборов частей ' + nSets + '; пропущено: больше ' + MAX_MB + ' МБ ' + skBig + ')');
// все архивы залиты — метка arch:done в «Vinyl · каталог»: после неё индексатор начинает пересылку в копию (раньше — нет, чтобы не мешать)
if (!todo.length) {
  let svc = null;
  for await (const d of tw.iterDialogs({})) if (d.isChannel && d.title === 'Vinyl · каталог') { svc = d.entity; break; }
  const has = svc && (await tw.getMessages(svc, { limit: 100 })).some((m) => /"kind":"arch:done"/.test(m.message || ''));
  if (svc && !has) {
    const buf = Buffer.from('done');
    await tw.sendFile(svc, { file: new CustomFile('arch-done.txt', buf.length, '', buf), caption: JSON.stringify({ kind: 'arch:done', v: 1, at: Math.floor(Date.now() / 1000) }), forceDocument: true, silent: true });
    say('архивы закончились — метка для копии поставлена'); summary('Архивы закончились: дальше индексатор пересылает копию');
  }
}

// ---------- скачивание: 1 МБ кусками в несколько потоков, прямо на диск ----------
// Связь с дата-центром может умереть молча — запрос висит вечно (так запуск простоял 45 мин). Поэтому у всего — таймаут,
// а после нескольких таймаутов подряд — переподключение.
const withTO = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT ' + what)), ms))]);
// своё переподключение у каждого клиента: твинк качает, бот заливает — одновременно
const reconnecting = new Map();
let toRow = 0;
const toRowOf = new Map(); // таймауты подряд у каждого соединения
async function reconnect(cl, why) {
  if (!reconnecting.has(cl)) reconnecting.set(cl, (async () => {
    N.reconn = (N.reconn || 0) + 1; say('переподключаюсь (' + why + ')');
    try { await withTO(cl.disconnect(), 10000, 'отключение'); } catch (e) {}
    try { await withTO(cl.connect(), 30000, 'подключение'); } catch (e) { say('переподключение не удалось'); }
  })().finally(() => { reconnecting.delete(cl); }));
  return reconnecting.get(cl);
}
// cl — клиент или несколько (соединения бота): все берут куски из одной очереди. Клиент, у которого кусок не вышел
// 8 раз подряд, выбывает, его кусок докачивают остальные; выбыли все — ошибка (дальше качает аккаунт)
async function download(doc, file, cl = tw) {
  const cls = Array.isArray(cl) ? cl : [cl];
  const size = Number(doc.size), CH = 1048576, parts = Math.ceil(size / CH);
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  const fd = fs.openSync(file, 'w');
  let next = 0, lastErr = null;
  const retry = [], dead = new Set();
  const worker = async (c) => {
    for (;;) {
      if (dead.has(c)) return;
      const i = retry.length ? retry.pop() : next < parts ? next++ : -1;
      if (i < 0) return;
      for (let a = 1; ; a++) {
        try {
          if (reconnecting.has(c)) await reconnecting.get(c);
          const r = await withTO(c.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(i * CH), limit: CH, precise: false, cdnSupported: false }), doc.dcId), CHUNK_TO, 'кусок');
          fs.writeSync(fd, r.bytes, 0, r.bytes.length, i * CH);
          toRow = 0; toRowOf.set(c, 0);
          break;
        } catch (e) {
          const m = e.errorMessage || e.message || '';
          if (dead.has(c)) { retry.push(i); return; } // соединение уже выбыло, пока этот кусок висел
          if (/^TIMEOUT/.test(m)) {
            N.timeouts = (N.timeouts || 0) + 1;
            const k = (toRowOf.get(c) || 0) + 1; toRowOf.set(c, k);
            // одно из нескольких соединений бота зависло — выбывает сразу, без переподключения (см. healBots)
            if (cls.length > 1 && k >= 3) {
              if (!dead.has(c)) { dead.add(c); c.broken = true; N.connDrop = (N.connDrop || 0) + 1; say('соединение бота зависло — его куски докачают остальные'); }
              toRowOf.set(c, 0); retry.push(i); return;
            }
            if (cls.length === 1 && ++toRow >= 3) { toRow = 0; await reconnect(c, 'скачивание висит'); }
          }
          const fw = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
          if (fw) { N.flood++; N.floodSec += +fw[1]; }
          if (a >= 8) { lastErr = e; retry.push(i); if (cls.length > 1) { dead.add(c); c.broken = true; N.connDrop = (N.connDrop || 0) + 1; } return; }
          await sleep(fw ? (+fw[1] + 1) * 1000 : 1000 * a);
        }
      }
    }
  };
  try {
    for (;;) {
      const live = cls.filter((c) => !dead.has(c));
      if (!live.length) throw lastErr || new Error('скачивание не удалось');
      await Promise.all(live.flatMap((c) => Array.from({ length: Math.min(DL_PAR, parts) }, () => worker(c))));
      if (!retry.length && next >= parts) return;
      if (cls.length === 1) throw lastErr || new Error('скачивание не удалось');
    }
  } finally { fs.closeSync(fd); }
}

// ---------- разбор распакованного ----------
const AUDIO = /\.(flac|wav|aiff?|ape|wv|m4a|mp3|dsf|dff)$/i;
const probe = (f) => { const j = tryRun('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', f]); return j ? JSON.parse(j) : null; };
const tagOf = (p, ...names) => {
  const t = Object.assign({}, (p.streams && p.streams[0] && p.streams[0].tags) || {}, (p.format && p.format.tags) || {});
  for (const n of names) for (const k of Object.keys(t)) if (k.toLowerCase() === n) return String(t[k]).trim();
  return '';
};
const num = (s) => parseInt(String(s || '').split('/')[0], 10) || 0;
function walk(d) { const out = []; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) out.push(...walk(p)); else out.push(p); } return out; }
function readText(f) {
  const b = fs.readFileSync(f);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, ''); } catch (e) { return new TextDecoder('windows-1251').decode(b); }
}
// CUE: образ альбома одним файлом → треки
function parseCue(txt) {
  const r = { performer: '', title: '', date: '', genre: '', file: '', tracks: [] };
  let cur = null;
  for (const raw of txt.split(/\r?\n/)) {
    const l = raw.trim();
    const q = (s) => s.replace(/^"(.*)"$/, '$1');
    let m;
    if ((m = /^FILE\s+(.+?)\s+\w+$/.exec(l))) r.file = r.file || q(m[1]);
    else if ((m = /^TRACK\s+(\d+)\s+AUDIO/i.exec(l))) { cur = { n: +m[1], title: '', performer: '', start: null }; r.tracks.push(cur); }
    else if ((m = /^TITLE\s+(.+)$/.exec(l))) { if (cur) cur.title = q(m[1]); else r.title = q(m[1]); }
    else if ((m = /^PERFORMER\s+(.+)$/.exec(l))) { if (cur) cur.performer = q(m[1]); else r.performer = q(m[1]); }
    else if ((m = /^REM DATE\s+(.+)$/.exec(l))) r.date = q(m[1]);
    else if ((m = /^REM GENRE\s+(.+)$/.exec(l))) r.genre = q(m[1]);
    else if ((m = /^INDEX 01\s+(\d+):(\d+):(\d+)$/.exec(l)) && cur) cur.start = +m[1] * 60 + +m[2] + +m[3] / 75;
  }
  r.tracks = r.tracks.filter((t) => t.start !== null);
  return r;
}
const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'track';

// архив → альбомы [{artist, album, year, genres, cover, tracks:[{file, artist, title, dur, disc, n}]}]
function albumsOf(dir) {
  const files = walk(dir);
  const out = new Map();
  const add = (k, info, t) => { if (!out.has(k)) out.set(k, { ...info, tracks: [] }); out.get(k).tracks.push(t); };
  const usedImages = new Set();
  // образы с CUE
  for (const cf of files.filter((f) => /\.cue$/i.test(f))) {
    const cue = parseCue(readText(cf));
    const d = path.dirname(cf);
    let img = cue.file && files.find((f) => path.dirname(f) === d && path.basename(f).toLowerCase() === cue.file.toLowerCase());
    if (!img) img = files.find((f) => path.dirname(f) === d && AUDIO.test(f) && path.basename(f, path.extname(f)) === path.basename(cf, '.cue'));
    if (!img || cue.tracks.length < 2) continue;
    const p = probe(img);
    if (!p) continue;
    const total = parseFloat(p.format.duration) || 0;
    if (total && cue.tracks[cue.tracks.length - 1].start > total) continue;
    usedImages.add(img);
    N.cue++;
    for (const [i, t] of cue.tracks.entries()) {
      const end = i + 1 < cue.tracks.length ? cue.tracks[i + 1].start : total;
      const of = path.join(d, '__cue_' + String(t.n).padStart(2, '0') + ' ' + safe(t.title || 'Track ' + t.n) + '.flac');
      run('ffmpeg', ['-v', 'error', '-y', '-i', img, '-ss', String(t.start), ...(end ? ['-to', String(end)] : []), '-map', '0:a', '-c:a', 'flac', of]);
      add(d, { artist: cue.performer, album: cue.title, year: (cue.date.match(/\d{4}/) || [''])[0], genres: cue.genre ? [cue.genre] : [], dir: d },
        { file: of, artist: t.performer || cue.performer, title: t.title || 'Track ' + t.n, dur: Math.max(1, Math.round(end - t.start)), disc: 1, n: t.n });
    }
  }
  // отдельные треки
  for (const f of files.filter((x) => AUDIO.test(x) && !usedImages.has(x) && !/__cue_/.test(x))) {
    let file = f;
    const ext = path.extname(f).toLowerCase();
    if (ext === '.dsf' || ext === '.dff') { failed('DSD'); continue; }
    let p = probe(f);
    if (!p) { failed('не читается'); continue; }
    const codec = (p.streams.find((s) => s.codec_type === 'audio') || {}).codec_name || '';
    if (ext === '.mp3') N.mp3++;
    else if (codec !== 'flac') {
      // WAV, AIFF, APE, WavPack, ALAC → FLAC (без потерь); теги переносятся
      const to = f.replace(/\.[^.]+$/, '') + '.conv.flac';
      if (/^(aac|mp3|vorbis|opus)$/.test(codec)) { failed('m4a с потерями'); continue; }
      run('ffmpeg', ['-v', 'error', '-y', '-i', f, '-map', '0:a', '-map_metadata', '0', '-c:a', 'flac', to]);
      file = to; N.conv++;
    }
    const d = path.dirname(f);
    const artist = tagOf(p, 'album_artist', 'albumartist', 'album artist') || tagOf(p, 'artist');
    const album = tagOf(p, 'album');
    // диски одного альбома в папках CD1/CD2 — один альбом
    const k = album ? (artist + '|' + album).toLowerCase() : d;
    add(k, { artist, album, year: (tagOf(p, 'date', 'year').match(/\d{4}/) || [''])[0], genres: tagOf(p, 'genre').split(/[;,/]/).map((s) => s.trim()).filter(Boolean), dir: /^(cd|disc|disk)\s*\d+$/i.test(path.basename(d)) ? path.dirname(d) : d },
      { file, artist: tagOf(p, 'artist') || artist, title: tagOf(p, 'title') || path.basename(f).replace(/\.[^.]+$/, '').replace(/^\d+\s*[-.]\s*/, ''), dur: Math.round(parseFloat(p.format.duration) || 0), disc: num(tagOf(p, 'disc', 'discnumber')) || 1, n: num(tagOf(p, 'track', 'tracknumber')) || num((/^(\d{1,3})\D/.exec(path.basename(f)) || [])[1]) });
  }
  const albums = [...out.values()];
  for (const a of albums) {
    a.tracks.sort((x, y) => x.disc - y.disc || x.n - y.n || x.file.localeCompare(y.file));
    // имя альбома из папки, если в тегах пусто: «Исполнитель - Альбом (год)»
    if (!a.album || !a.artist) {
      const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(path.basename(a.dir));
      if (m) { a.artist = a.artist || m[1].trim(); a.album = a.album || m[2].replace(/\s*[([]\d{4}[)\]]\s*$/, '').trim(); }
      else a.album = a.album || path.basename(a.dir);
    }
    if (!a.year) a.year = (/[([]((?:19|20)\d\d)[)\]]/.exec(path.basename(a.dir)) || [, ''])[1];
    if (!a.artist) a.artist = a.tracks[0].artist || 'Неизвестный исполнитель';
    for (const t of a.tracks) t.artist = t.artist || a.artist;
    a.cover = coverOf(a, files);
  }
  return albums;
}
function coverOf(a, files) {
  const imgs = files.filter((f) => /\.(jpe?g|png)$/i.test(f) && (path.dirname(f) === a.dir || path.dirname(f).startsWith(a.dir + path.sep)));
  const pick = imgs.find((f) => /(^|[^a-z])(cover|folder|front)[^/]*$/i.test(path.basename(f))) || imgs.sort((x, y) => fs.statSync(y).size - fs.statSync(x).size)[0];
  const out = path.join(a.dir, '__cover.jpg'), th = path.join(a.dir, '__thumb.jpg');
  const src = pick || a.tracks[0].file;
  let ok = tryRun('ffmpeg', ['-v', 'error', '-y', '-i', src, '-an', '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2", '-q:v', '3', out]) !== null && fs.existsSync(out) && fs.statSync(out).size > 1000;
  // обложки нет совсем — однотонная заглушка: без фото-поста индексатор не соберёт альбом
  if (!ok) { N.noCover = (N.noCover || 0) + 1; ok = tryRun('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x2a2a35:s=600x600', '-frames:v', '1', out]) !== null; }
  if (!ok) return null;
  tryRun('ffmpeg', ['-v', 'error', '-y', '-i', out, '-vf', 'scale=320:320:force_original_aspect_ratio=decrease', '-q:v', '5', th]);
  return { photo: out, thumb: fs.existsSync(th) ? th : null };
}

// ---------- заливка ботом ----------
async function send(fn, ms = 600000) {
  for (let a = 1; ; a++) {
    try { return await withTO(fn(), ms, 'заливка'); } catch (e) {
      const m = e.errorMessage || e.message || '';
      if (/^TIMEOUT/.test(m)) { N.timeouts = (N.timeouts || 0) + 1; await reconnect(bot, 'заливка висит'); }
      const fw = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (fw && a <= 6) { N.flood++; N.floodSec += +fw[1]; await sleep((+fw[1] + 1) * 1000); continue; }
      if (a <= 3 && !fw) { await sleep(3000 * a); continue; }
      throw e;
    }
  }
}
const tagify = (g) => '#' + g.replace(/[^\p{L}\p{N}]+/gu, '');
// Заливка: gramjs шлёт по 8 кусков и ждёт, пока дойдут все, а треки шли по одному — ~2 МБ/с при канале 700 Мбит/с.
// Теперь куски идут непрерывно (UP_INFLIGHT в полёте на файл), и сразу UP_PAR треков; публикуются по порядку
// (альбом = обложка и треки за ней). ARCH_UP_PAR=0 — по-старому
const UP_PAR = parseInt(process.env.ARCH_UP_PAR || '3', 10);
const UP_INFLIGHT = parseInt(process.env.ARCH_UP_INFLIGHT || '12', 10);
const PART = 512 * 1024;
async function upFile(cl, file, name) {
  const size = fs.statSync(file).size, parts = Math.max(1, Math.ceil(size / PART)), big = size > 10 * 1048576;
  const fileId = crypto.randomBytes(8).readBigInt64LE();
  const fd = fs.openSync(file, 'r');
  let next = 0;
  const w = async () => {
    for (;;) {
      const j = next++;
      if (j >= parts) return;
      const len = Math.min(PART, size - j * PART), bytes = Buffer.alloc(len);
      fs.readSync(fd, bytes, 0, len, j * PART);
      for (let a = 1; ; a++) {
        try {
          await withTO(cl.invoke(big ? new Api.upload.SaveBigFilePart({ fileId, filePart: j, fileTotalParts: parts, bytes }) : new Api.upload.SaveFilePart({ fileId, filePart: j, bytes })), 60000, 'кусок');
          break;
        } catch (e) {
          const fw = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(e.errorMessage || e.message || '') || (e.seconds ? [0, e.seconds] : null);
          if (fw) { N.flood++; N.floodSec += +fw[1]; await sleep((+fw[1] + 1) * 1000); continue; }
          if (a >= 5) throw e;
          await sleep(2000 * a);
        }
      }
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(UP_INFLIGHT, parts) }, w)); } finally { fs.closeSync(fd); }
  return big ? new Api.InputFileBig({ id: fileId, parts, name }) : new Api.InputFile({ id: fileId, parts, name, md5Checksum: '' });
}
async function upload(al, srcId) {
  const head = al.artist + ' - ' + al.album + (al.year ? ' (' + al.year + ')' : '');
  const genres = [...new Set(al.genres.map(tagify).filter((t) => t.length > 2))].slice(0, 6).join(' ');
  const tracks = al.tracks.filter((t) => { if (fs.statSync(t.file).size <= 2000 * 1048576) return true; failed('трек больше 2 ГБ'); return false; });
  if (!tracks.length) return;
  const cap = head + (genres ? '\n' + genres : '') + '\nТреков: ' + tracks.length + '\nsrc:' + srcId;
  const t0 = Date.now();
  let bytes = 0;
  // треки начинают заливаться сразу, ещё до обложки; файл, который не залился заранее, зальётся по-старому при отправке
  const pre = new Map();
  const startUp = (k) => { if (UP_PAR > 0 && k < tracks.length) pre.set(k, upFile(bot, tracks[k].file, path.basename(tracks[k].file)).catch(() => { N.upErr = (N.upErr || 0) + 1; return null; })); };
  for (let k = 0; k < UP_PAR; k++) startUp(k);
  // обложка с подписью (без обложки — текстовый пост: индексатор узнает альбом и по нему)
  if (al.cover) await send(() => bot.sendFile(bChan, { file: al.cover.photo, caption: cap, parseMode: false, silent: true }));
  else await send(() => bot.sendMessage(bChan, { message: cap, parseMode: false, silent: true }));
  for (const [k, t] of tracks.entries()) {
    const size = fs.statSync(t.file).size;
    const ext = path.extname(t.file).replace('.conv', '');
    const fname = safe((t.n ? String(t.n).padStart(2, '0') + '. ' : '') + t.artist + ' - ' + t.title) + (/\.flac$/i.test(t.file) ? '.flac' : ext);
    const h = pre.has(k) ? await pre.get(k) : null;
    pre.delete(k);
    startUp(k + UP_PAR); // следующий трек — в очередь заливки, пока этот публикуется
    await send(() => bot.sendFile(bChan, {
      file: h || t.file, workers: 8, forceDocument: false, parseMode: false, caption: '', silent: true,
      thumb: al.cover && al.cover.thumb ? al.cover.thumb : undefined,
      attributes: [new Api.DocumentAttributeAudio({ duration: t.dur, title: t.title, performer: t.artist }), new Api.DocumentAttributeFilename({ fileName: fname })],
    }), h ? 180000 : 120000 + Math.round(size / 500)); // ≥ 0,5 МБ/с, иначе считаем зависшей
    bytes += size; N.tracks++;
  }
  N.upMB += bytes / 1048576; N.upSec += (Date.now() - t0) / 1000; N.albums++;
}

// ---------- копия каналов — параллельно (пока выключено: сначала архивы; включить — ARCH_BACKUP: '1' в archives.yml): пересылка почти всё время ждёт (пачка раз в 3 мин), скачиванию не мешает ----------
const bkP = process.env.ARCH_BACKUP !== '1' ? Promise.resolve() : runBackup(tw, { minutes: Math.max(5, Math.floor((BUDGET - (Date.now() - T0)) / 60000)), limit: 0 })
  .catch((e) => console.log('::warning::копия: ' + String(e.errorMessage || e.message).replace(/[^A-Za-zА-Яа-я_0-9 ]/g, '')));

// ---------- основной цикл ----------
// Конвейер: пока бот заливает архив, твинк уже качает следующий (разные аккаунты — друг другу не мешают).
// Распаковка и разбор (синхронные) идут, только когда ничего не качается и не заливается.
fs.mkdirSync(WORK, { recursive: true });
const freeB = () => { const st = fs.statfsSync(WORK); return st.bavail * st.bsize; };
say('7-Zip: ' + (SEVEN === '7z' ? '7z' : 'найден') + ', unrar: ' + (UNRAR ? 'есть' : 'нет (RAR через 7-Zip)') + ', zip: ' + (ZIP ? 'есть' : 'нет'));
say('свободно на диске: ' + Math.round(freeB() / 1073741824) + ' ГБ');
const pdir = path.join(WORK, 'p'), dir = path.join(WORK, 'x');
const items = todo.filter((x) => !done.has(x.src));
// Том набора узнаём по заголовку, не скачивая весь архив: первые 64 КБ (у zip — ещё и последний кусок).
async function chunk(doc, offset, limit) {
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  const r = await withTO(tw.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(offset), limit, precise: false, cdnSupported: false }), doc.dcId), 60000, 'заголовок');
  return Buffer.from(r.bytes);
}
export function volumeByHead(b, size, tail) {
  const vint = (o) => { let v = 0, k = 0; for (;;) { const c = b[o.i++]; v += (c & 0x7f) * 2 ** k; k += 7; if (!(c & 0x80) || k > 63) return v; } };
  if (b.length >= 13 && b.slice(0, 7).equals(Buffer.from('526172211a0700', 'hex'))) return b[9] === 0x73 && !!(b.readUInt16LE(10) & 1); // RAR 1.5–4: флаг «том»
  if (b.length >= 32 && b.slice(0, 8).equals(Buffer.from('526172211a070100', 'hex'))) { // RAR5
    const o = { i: 12 };
    vint(o); if (vint(o) !== 1) return false;
    const fl = vint(o); if (fl & 1) vint(o); if (fl & 2) vint(o);
    return !!(vint(o) & 1);
  }
  if (b.length >= 32 && b.slice(0, 6).equals(Buffer.from('377abcaf271c', 'hex'))) { // 7z, разрезанный на куски: оглавление дальше конца файла
    const end = 32 + Number(b.readBigUInt64LE(12)) + Number(b.readBigUInt64LE(20));
    return end > size;
  }
  if (b.length >= 4 && b.readUInt32LE(0) === 0x08074b50) return true; // zip: первый кусок разбитого (x.z01)
  if (tail) { const e = tail.lastIndexOf(Buffer.from('504b0506', 'hex')); if (e >= 0 && e + 6 <= tail.length) { const disk = tail.readUInt16LE(e + 4); return disk !== 0 && disk !== 0xffff; } }
  return false;
}
async function isVolume(x) {
  const size = Number(x.doc.size);
  const head = await chunk(x.doc, 0, 65536);
  const tail = x.ext === 'zip' && size > 22 ? await chunk(x.doc, Math.floor((size - 1) / 1048576) * 1048576, 1048576) : null;
  return volumeByHead(head, size, tail);
}
const partsList = (x) => (x.set ? x.set.list : [{ m: x.m, doc: x.doc, name: 'set.' + x.ext }]);

// ---------- скачивание ботом ----------
// Telegram режет скорость аккаунтам без Premium (бывало 23 МБ/с, бывает 1,4). Бот Premium купить не может — возможно, его
// не режут. Бот не видит чат, поэтому аккаунт пересылает архив в «Vinyl · архивы» (на сервере, мгновенно), бот качает
// оттуда, пересланное удаляется. В начале каждого запуска — замер: аккаунт и бот по ~20 с на одном архиве; качает быстрый.
let VIA_BOT = false;
async function forwardForBot(m) {
  const r = await withTO(tw.invoke(new Api.messages.ForwardMessages({ fromPeer: chat, id: [m.id], randomId: [BigInt(Math.floor(Math.random() * 2 ** 52))], toPeer: chan, silent: true, dropAuthor: true })), 60000, 'пересылка');
  const u = (r.updates || []).find((x) => x.className === 'UpdateNewChannelMessage' && x.message && x.message.media);
  if (!u) throw new Error('пересылка: нет сообщения');
  const id = u.message.id;
  const got = await withTO(bot.invoke(new Api.channels.GetMessages({ channel: new Api.InputChannel({ channelId: bChan.id, accessHash: bChan.accessHash || BigInt(0) }), id: [new Api.InputMessageID({ id })] })), 60000, 'сообщение боту');
  const doc = got.messages && got.messages[0] && got.messages[0].media && got.messages[0].media.document;
  if (!doc) { await dropFwd(id); throw new Error('бот не видит файл'); }
  return { id, doc };
}
const dropFwd = (id) => withTO(bot.deleteMessages(bChan, [id], { revoke: true }), 60000, 'удаление').catch(() => withTO(tw.deleteMessages(chan, [id], { revoke: true }), 60000, 'удаление').catch(() => {}));
async function downloadPart(p, file) {
  if (VIA_BOT && p.m) {
    let f = null;
    try { f = await forwardForBot(p.m); }
    catch (e) { const m = e.errorMessage || e.message || ''; say('бот: ' + m.replace(/[^A-Za-zА-Яа-яё_ :0-9]/g, '').slice(0, 60) + ' — качаю аккаунтом'); if (/FORWARDS_RESTRICTED|NOFORWARDS/i.test(m)) VIA_BOT = false; }
    if (f) {
      await healBots();
      try { return await download(f.doc, file, dlBots()); }
      catch (e) { say('бот: скачивание не удалось — качаю аккаунтом'); }
      finally { await dropFwd(f.id); }
    }
  }
  return download(p.doc, file, tw);
}
// сколько МБ/с даёт клиент на этом файле за sec секунд (DL_PAR потоков по 1 МБ, как при обычном скачивании)
async function speedOf(cl, doc, sec) {
  const cls = Array.isArray(cl) ? cl : [cl];
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  const parts = Math.floor(Number(doc.size) / 1048576), end = Date.now() + sec * 1000, t0 = Date.now();
  let next = 0, got = 0;
  const w = async (c) => {
    while (Date.now() < end && next < parts) {
      const i = next++;
      try { const r = await withTO(c.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(i * 1048576), limit: 1048576, precise: false, cdnSupported: false }), doc.dcId), 30000, 'замер'); got += r.bytes.length; }
      catch (e) { const fw = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(e.errorMessage || e.message || ''); if (fw) { N.flood++; N.floodSec += +fw[1]; } await sleep(1000); }
    }
  };
  await Promise.all(cls.flatMap((c) => Array.from({ length: DL_PAR }, () => w(c))));
  return got / 1048576 / Math.max(1, (Date.now() - t0) / 1000);
}
async function speedTest(x) {
  if (process.env.ARCH_SPEEDTEST === '0' || !x || x.set || x.size < 100 * 1048576) return;
  try {
    await refresh(x);
    // CDN: файлы больших публичных каналов Telegram раздаёт ещё и с CDN — отдаст ли он туда архивы чата?
    let cdn = '?';
    try { const r = await withTO(tw.invoke(new Api.upload.GetFile({ location: new Api.InputDocumentFileLocation({ id: x.doc.id, accessHash: x.doc.accessHash, fileReference: x.doc.fileReference, thumbSize: '' }), offset: BigInt(0), limit: 1048576, precise: false, cdnSupported: true }), x.doc.dcId), 30000, 'cdn'); cdn = r.className === 'upload.FileCdnRedirect' ? 'да' : 'нет'; } catch (e) {}
    const acc = await speedOf(tw, x.doc, 20);
    let viaBot = 0, multi = 0, why = '';
    try {
      const f = await forwardForBot(x.m);
      try {
        viaBot = await speedOf(bot, f.doc, 20);
        // отдельные соединения для скачивания: прибавки меньше 25% к основному — закрываем (упор не в соединение, а в бота)
        if (botsX.length && viaBot) { multi = await speedOf(dlBots(), f.doc, 20); if (multi < viaBot * 1.25) { const x2 = botsX; botsX = []; for (const c of x2) c.disconnect().catch(() => {}); } }
      } finally { await dropFwd(f.id); }
    }
    catch (e) { why = ' (' + String(e.errorMessage || e.message || '').replace(/[^A-Za-zА-Яа-яё_ :0-9]/g, '').slice(0, 60) + ')'; }
    VIA_BOT = Math.max(viaBot, multi) > acc * 1.3;
    say('замер скорости: аккаунт ' + acc.toFixed(1) + ' МБ/с, бот ' + (viaBot ? viaBot.toFixed(1) + ' МБ/с' : 'не вышло' + why) +
      (multi ? ', бот в ' + (DL_CONN - 1) + ' отдельных соединениях ' + multi.toFixed(1) + ' МБ/с (' + (botsX.length ? 'качаю ими, основное — заливке' : 'прибавки нет — качаю основным') + ')' : '') +
      ' → качаю ' + (VIA_BOT ? 'ботом' : 'аккаунтом') + '; CDN для архивов чата: ' + cdn);
  } catch (e) { say('замер скорости не удался — качаю аккаунтом'); }
}
function fetchArch(x) {
  fs.rmSync(pdir, { recursive: true, force: true });
  fs.mkdirSync(pdir, { recursive: true });
  const t0 = Date.now();
  return (async () => {
    await refresh(x);
    if (!x.set && (await isVolume(x).catch(() => false))) return 'vol';
    for (const p of partsList(x)) await downloadPart(p, path.join(pdir, p.name));
    return (Date.now() - t0) / 1000;
  })().catch(() => null);
}
// Ссылка на файл (fileReference) из поиска живёт ~2 ч: дальше каждое скачивание падает (так запуск потерял 204 архива).
// Поэтому перед скачиванием перечитываем сообщения архива — ссылка свежая.
async function refresh(x) {
  const parts = x.set ? x.set.list : [x];
  for (let a = 1; ; a++) {
    try {
      const ms = await withTO(tw.getMessages(chat, { ids: parts.map((p) => p.m.id) }), 60000, 'сообщения');
      for (const [k, p] of parts.entries()) { const d = ms[k] && ms[k].media && ms[k].media.document; if (d) { p.doc = d; p.m = ms[k]; } }
      return;
    } catch (e) {
      const fw = /FLOOD_WAIT_(\d+)/.exec(e.errorMessage || e.message || '');
      if (a >= 4) return; // не вышло — попробуем со старой ссылкой
      await sleep(fw ? (+fw[1] + 1) * 1000 : 3000 * a);
    }
  }
}
const timeLeft = () => Date.now() - T0 < BUDGET;
let pre = null, nPre = 0; // { j, p } — скачивание следующего, идёт во время заливки
await speedTest(items.find((x) => !x.set && x.size >= 100 * 1048576 && x.size * 2.3 < freeB() - KEEP));
for (let j = 0; j < items.length; j++) {
  if (!timeLeft()) { say('остановился по времени'); break; }
  if (PAUSE_FILE && fs.existsSync(PAUSE_FILE)) { say('пауза'); break; }
  const x = items[j], i = j;
  let dl;
  if (pre && pre.j === j) { dl = await pre.p; nPre++; }
  else {
    fs.rmSync(dir, { recursive: true, force: true });
    if (x.size * 2.3 > freeB() - KEEP) { failed('нет места на диске'); say('#' + i + ': не помещается на диск (' + MB(x.size) + ' МБ)'); continue; }
    dl = await fetchArch(x);
  }
  pre = null;
  const size = x.size;
  if (dl === null) { failed('не скачался'); say('#' + i + ': не скачался'); continue; }
  if (dl === 'vol') { failed('том набора'); skipForever(x.src, 'том'); say('#' + i + ': это часть многотомного — пропускаю, не скачивая'); continue; }
  N.arch++; N.archMB += size / 1048576; N.dlSec += dl;
  if (x.set) N.sets = (N.sets || 0) + 1;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let t0 = Date.now();
  const files = partsList(x);
  let f = path.join(pdir, x.set ? x.set.entry.name : files[0].name);
  // разбитый zip (x.zip + x.z01…) — сначала склеиваем
  if (x.set && x.set.kind === 'zip' && ZIP) { const jz = path.join(pdir, 'joined.zip'); if (tryRun('zip', ['-q', '-s', '0', f, '--out', jz]) !== null) f = jz; }
  // «x.7z.001, .002…» — это просто разрезанный файл: склеиваем по порядку
  if (x.set && x.set.kind === 'num') {
    const jn = path.join(pdir, 'joined.' + (/\.(\w+)$/.exec(x.set.base) || [, '7z'])[1].toLowerCase());
    for (const p of x.set.list) { fs.appendFileSync(jn, fs.readFileSync(path.join(pdir, p.name))); fs.rmSync(path.join(pdir, p.name)); }
    f = jn;
  }
  const r = x.ext === 'rar' && UNRAR ? tryRunErr('unrar', ['x', '-p-', '-o+', '-idq', f, dir + path.sep]) : tryRunErr(SEVEN, ['x', '-p-', '-y', '-o' + dir, f]);
  fs.rmSync(pdir, { recursive: true, force: true });
  let albums = null;
  // одиночный файл оказался томом набора («нет следующего тома») — его зальёт набор, частично не берём
  if (!r.ok && !x.set && /volume|том|Unexpected end|Can ?not open/i.test(r.out)) { failed('том набора'); skipForever(x.src, 'том'); say('#' + i + ': это часть многотомного — пропускаю (больше не возьму)'); }
  else if (!r.ok && !walk(dir).length) {
    failed('не распаковался (пароль?)');
    // на своём ПК показываем, что сказал 7-Zip; в публичных логах GitHub — только номер
    const why = process.env.GITHUB_ACTIONS ? '' : ' — ' + (String(r.out).split(/\r?\n/).map((l) => l.trim()).filter((l) => /error|wrong|password|cannot|can not|unsupported|ошибк|парол/i.test(l)).slice(-2).join(' | ').slice(0, 200) || 'код ' + r.code);
    say('#' + i + ': не распаковался' + why);
  }
  else {
    try { albums = albumsOf(dir); } catch (e) { failed('разбор'); say('#' + i + ': разбор не удался'); }
    if (albums && !albums.length) { failed('нет аудио'); skipForever(x.src, 'нет аудио'); say('#' + i + ': нет аудио (больше не возьму)'); albums = null; }
  }
  const unp = (Date.now() - t0) / 1000;
  // следующий архив — качать уже сейчас, если поместится рядом с распакованным
  const nx = items[j + 1];
  if (PIPE && nx && timeLeft() && nx.size * 2.3 < freeB() - KEEP - 2 * 1073741824) pre = { j: j + 1, p: fetchArch(nx) };
  if (!albums) { fs.rmSync(dir, { recursive: true, force: true }); continue; }
  t0 = Date.now();
  const up0 = N.upMB;
  try { for (const al of albums) await upload(al, x.src); done.add(x.src); }
  catch (e) { failed('заливка'); say('#' + i + ': заливка не удалась (' + String(e.errorMessage || e.message).replace(/[^A-Z_0-9 ]/g, '').slice(0, 40) + ')'); }
  const up = (Date.now() - t0) / 1000;
  say('#' + i + ': ' + (x.set ? 'частей ' + x.set.list.length + ', ' : '') + MB(size) + ' МБ, скачан за ' + Math.round(dl) + ' с (' + (size / 1048576 / Math.max(1, dl)).toFixed(1) + ' МБ/с), распакован и разобран за ' + Math.round(unp) + ' с, альбомов ' + albums.length + ', треков ' + albums.reduce((s, a) => s + a.tracks.length, 0) +
    ', залито ' + Math.round(N.upMB - up0) + ' МБ за ' + Math.round(up) + ' с (' + ((N.upMB - up0) / Math.max(1, up)).toFixed(1) + ' МБ/с)' +
    ' · за проход ' + (j + 1) + ' из ' + items.length + ', в среднем ' + ((Date.now() - T0) / 60000 / (j + 1)).toFixed(1) + ' мин на архив, итого ' + (N.archMB / Math.max(1, (Date.now() - T0) / 1000)).toFixed(1) + ' МБ/с');
  fs.rmSync(dir, { recursive: true, force: true });
}
const min = Math.round((Date.now() - T0) / 60000);
const line = 'архивов ' + N.arch + ' (' + Math.round(N.archMB / 1024) + ' ГБ), скачивание в среднем ' + (N.archMB / Math.max(1, N.dlSec)).toFixed(1) + ' МБ/с; альбомов ' + N.albums + ', треков ' + N.tracks +
  ', залито ' + Math.round(N.upMB / 1024) + ' ГБ, заливка в среднем ' + (N.upMB / Math.max(1, N.upSec)).toFixed(1) + ' МБ/с; образов с CUE ' + N.cue + ', перекодировано в FLAC ' + N.conv + ', MP3 ' + N.mp3 +
  ', без обложки ' + (N.noCover || 0) + '; многотомных ' + (N.sets || 0) + ', скачано заранее ' + nPre + '; FLOOD ' + N.flood + ' раз (' + N.floodSec + ' с); таймаутов ' + (N.timeouts || 0) + ', переподключений ' + (N.reconn || 0) + (N.connDrop ? ', соединений бота выбыло ' + N.connDrop + ' (заменено ' + (N.healed || 0) + ')' : '') + '; не вышло: ' + JSON.stringify(N.fail) + '; ' + min + ' мин, итого ' + (N.archMB / Math.max(1, (Date.now() - T0) / 1000)).toFixed(1) + ' МБ/с';
say(line); summary(line);
await bkP;
await bot.disconnect(); await tw.disconnect();
process.exit(0);
