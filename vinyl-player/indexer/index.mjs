// Индексатор каналов для плеера. Работает в GitHub Actions (см. .github/workflows/indexer.yml).
//
// Что делает: проходит канал целиком (сотни тысяч постов) и кладёт сжатый каталог файлами
// в закрытый канал твинка «Vinyl · каталог». Телефоны скачивают готовый файл вместо того,
// чтобы часами листать канал сами.
//
// Файлы в «Vinyl · каталог» (подпись каждого — JSON с полем kind):
//   base    — весь канал до поста top (пересобирается раз в месяц или когда добавка разрослась)
//   delta   — посты новее base (обновляется при каждом запуске, килобайты)
//   partial — недоделанный первый проход (если не уложились в лимит времени — продолжим отсюда)
//   sweep   — служебный: докуда дошла проверка удалённых постов (телефоны его не читают)
//
// Канал удаляет посты и выкладывает их заново. Поэтому каждый запуск проверяет часть каталога:
// существуют ли ещё эти посты. Удалённые попадают в заголовок delta (поле G) — телефоны выкидывают
// их из каталога; при пересборке base они просто не попадают в файл.
//
// Каналов несколько (SOURCES): у каждого свои файлы. У clubfanlossless виды без приставки (base, delta, …) —
// так их читают и старые версии плеера; у остальных — с приставкой («m:base», «h:base», …), старые плееры их не видят.
//
// h — чат обсуждений clubfanlossless («Музыка высокого качества»): админы и участники выкладывают там альбомы по просьбам.
// Берём только то, что iPhone играет без потерь (FLAC, WAV, AIFF) и не короче минуты; копии постов самого канала
// (их там большинство) пропускаем — они уже в каталоге c. Обложек-постов в чате нет: треки идут без альбомов.
//
// Ключ — секрет TG_INDEXER: строка из плеера (⚙ → «Ключ для индексатора»).
// В лог пишутся только числа — названия треков в публичные логи не попадают.

import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { CustomFile } from 'telegram/client/uploads.js';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { runBackup } from './backup.mjs';
// копия каналов после каждого прохода — отложена владельцем (сначала архивы). Включить — true (и она начнётся после метки arch:done)
const BACKUP_AFTER_INDEX = false;

// src — буква источника в плеере (ключи треков 'c123', 'm123'), pre — приставка вида файла.
// Маленький канал идёт первым: большой может съесть весь лимит времени.
// maxMin — сколько минут за запуск можно отдать источнику (первый проход чата долгий — не даём ему съесть время канала).
export const SOURCES = [
  { src: 'm', channel: 'musicbox161', pre: 'm:' },
  { src: 'c', channel: 'clubfanlossless', pre: '' },
  { src: 'h', channel: 'clubfanlossless', chat: true, pre: 'h:', maxMin: 150 },
  // закрытый канал с распакованными архивами из чата (их заливает бот: vinyl-player/archives) — ищется по названию
  { src: 'a', title: 'Vinyl · архивы', pre: 'a:', maxMin: 60 },
];
const srcName = (s) => (s.title ? 'архивы' : s.channel + (s.chat ? ' (чат)' : ''));
let SRC = SOURCES[1]; // канал, который обрабатывается сейчас
let SRC_END = 0;      // до какого времени работаем с текущим источником
const overBudget = () => Date.now() > SRC_END;
const SVC_TITLE = 'Vinyl · каталог';
// Формат 2: gzip из строк. Первая строка — {заголовок}, дальше по строке на запись:
// трек — [id, исполнитель, название, длит., размер, миниатюра, дата, норм. название или 0], фото — [id, подпись]. Телефон читает файл потоком, не держа его целиком в памяти.
// Формат 1 (один большой JSON) читаем для совместимости и переводим в формат 2.
const FORMAT = 2;
const T0 = Date.now();
const BUDGET_MS = (parseInt(process.env.MAX_MINUTES || '320', 10)) * 60000; // GitHub даёт 6 ч на задачу
const CHECKPOINT_MS = 25 * 60000;
const PAUSE_MS = 300;
const DELTA_MAX = 15000;              // столько треков в добавке — пора пересобрать base
const BASE_MAX_AGE = 30 * 86400;      // и раз в месяц — тоже
const GONE_MAX = 20000;               // столько удалённых в добавке — тоже пересобрать base
// Проверка удалённых идёт от того же аккаунта, что слушают родные, — поэтому медленно (2 запроса в секунду
// давали FLOOD плееру): ~1 запрос в секунду, до 30 мин за запуск; при первом же FLOOD проверка останавливается до следующего раза.
// И только ночью (по UTC 21–04, у семьи 23–06/07), когда никто не слушает: днём — только новые посты.
const SWEEP_MS = (parseInt(process.env.SWEEP_MINUTES || '30', 10)) * 60000;
const nightNow = () => { const h = new Date().getUTCHours(); return h >= 21 || h < 4; };
const SWEEP_RECENT = 5000;            // самые свежие записи проверяем каждый раз: перезаливают чаще всего их
const SWEEP_PAUSE_MS = 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);
const notice = (m) => { m = srcName(SRC) + ': ' + m; console.log('::notice::' + m); summary(m); };
function summary(m) { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, m + '\n\n'); }

// ---------- рабочий аккаунт ----------
// Второй Telegram-аккаунт (ключ TG_WORK, см. work.mjs): архивы, каталог и копия идут с него, чтобы их тяжёлые
// загрузки не съедали лимит скорости Telegram у плеера семьи (твинк, TG_INDEXER). Нет TG_WORK — всё через твинк.
// С рабочего аккаунта служебные каналы НЕ создаются: плеер ищет их у твинка, и новый канал он бы не увидел.
export const WORK = !!(process.env.TG_WORK || '').trim();
export const workKey = () => parseKey(WORK ? process.env.TG_WORK : process.env.TG_INDEXER);
export const workDevice = () => (WORK ? 'Vinyl · работа' : 'Vinyl · индексатор');
export const NO_CHANNEL = (t) => 'рабочий аккаунт не состоит в «' + t + '» — запустите привязку: node work.mjs';

// ---------- ключ: тот же формат, что у ссылок плеера ----------
export function parseKey(code) {
  const c = (code || '').trim().replace(/^.*startapp=/, '').replace(/[^A-Za-z0-9_-].*$/, '');
  const b = Buffer.from(c.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (b.length < 280) throw new Error('ключ не распознан — скопируйте его в плеере заново');
  return { apiId: b.readUInt32BE(1), apiHash: b.slice(5, 21).toString('hex'), session: '1' + b.slice(21).toString('base64') };
}

// ---------- записи (как на телефоне, но компактнее) ----------
// трек:  [id, исполнитель, название, длительность, размер, есть_миниатюра, дата]
// фото:  [id, подпись] — от подписи оставляем только то, что нужно для альбома:
//        первую строку, хэштеги (жанры) и «Треков: N»
// Первая строка бывает одними хэштегами («#Rock #PunkRock»), а «Артист - Альбом (год)» — ниже:
// берём первую строку вида «… - …», иначе первую, где есть что-то кроме хэштегов
const noTags = (l) => l.replace(/#[\p{L}\p{N}_]+/gu, '').trim();
export const tagsOnly = (l) => !/[\p{L}\p{N}]/u.test(noTags(l || ''));
export function compactCap(cap) {
  const lines = cap.split('\n').map((s) => s.trim()).filter(Boolean);
  let out = lines[0] || '';
  if (tagsOnly(out)) out = lines.find((l) => /\s[-–—]\s/.test(noTags(l))) || lines.find((l) => !tagsOnly(l) && !/^(Треков|Tracks)\s*:/i.test(l)) || out;
  const tags = [...cap.matchAll(/#[\p{L}\p{N}_]+/gu)].map((m) => m[0]).filter((t) => !out.includes(t));
  if (tags.length) out += '\n' + [...new Set(tags)].join(' ');
  const c = /(?:Треков|Tracks)\s*:\s*(\d+)|(\d+)\s+(?:треков|трека|tracks)\b/i.exec(cap);
  if (c) out += '\nТреков: ' + (c[1] || c[2]);
  return out;
}
export function audioRow(m) {
  const doc = m.media && m.media.document;
  if (!doc) return null;
  const at = doc.attributes || [];
  const aud = at.find((a) => a.className === 'DocumentAttributeAudio');
  const fn = at.find((a) => a.className === 'DocumentAttributeFilename');
  if (!aud && !/audio|flac/i.test(doc.mimeType || '')) return null;
  let t = (aud && aud.title) || '';
  let a = (aud && aud.performer) || '';
  if (!t && fn) {
    const base = fn.fileName.replace(/\.[a-z0-9]+$/i, '');
    const mm = /^(.+?)\s+-\s+(.+)$/.exec(base);
    if (mm && !a) { a = mm[1]; t = mm[2]; } else t = base;
  }
  const th = !!(doc.thumbs && doc.thumbs.some((x) => x.className === 'PhotoSize' || x.className === 'PhotoSizeProgressive'));
  return [m.id, a || 'Неизвестный исполнитель', t || 'Без названия', (aud && aud.duration) || 0, Number(doc.size || 0), th ? 1 : 0, m.date || 0];
}
export function photoRow(m) { return m.message ? [m.id, compactCap(m.message)] : null; }

// ---------- чат: что берём ----------
// только то, что Safari на iPhone играет сам: FLAC, WAV, AIFF (APE, WavPack, DSD он не умеет; m4a бывает и AAC — не берём)
const LOSSLESS_EXT = /\.(flac|wav|aiff?)$/i;
const LOSSLESS_MIME = /^audio\/(x-)?(flac|wav|wave|vnd\.wave|aiff)$/i;
export const CHAT_MIN_SEC = 60;
export const skipped = { copy: 0, lossy: 0, short: 0, nodur: 0 }; // счётчики для лога (только числа)
export function isLossless(doc) {
  const fn = ((doc.attributes || []).find((a) => a.className === 'DocumentAttributeFilename') || {}).fileName || '';
  return fn ? LOSSLESS_EXT.test(fn) : LOSSLESS_MIME.test(doc.mimeType || '');
}
// запись трека из сообщения чата или null. linkedId — id канала: его копии в чате пропускаем
export function chatAudioRow(m, linkedId) {
  const f = m.fwdFrom && m.fwdFrom.fromId;
  if (f && f.className === 'PeerChannel' && String(f.channelId) === String(linkedId)) { skipped.copy++; return null; }
  const row = audioRow(m);
  if (!row) return null;
  if (!isLossless(m.media.document)) { skipped.lossy++; return null; }
  if (!row[3]) { skipped.nodur++; return null; } // без длительности: Telegram не разобрал файл — плеер покажет 0:00
  if (row[3] < CHAT_MIN_SEC) { skipped.short++; return null; }
  return row;
}

export function emptyIndex() { return { v: FORMAT, src: SRC.title ? 'archives' : SRC.channel + (SRC.chat ? '#chat' : ''), top: 0, bottom: 0, done: false, total: 0, built: 0, A: [], P: [], G: [] }; }
// убрать удалённые посты из записей
export function dropGone(idx, gone) {
  if (!gone.size) return idx;
  return { ...idx, A: idx.A.filter((r) => !gone.has(r[0])), P: idx.P.filter((r) => !gone.has(r[0])) };
}
// Проверка, какие посты каталога удалены. ids — от новых к старым. check(пачка) → Set удалённых.
// Сначала самые свежие, потом дальше по кругу с места, где остановились (cursor: следующий id < cursor; 0 — с начала).
export async function sweep(ids, cursor, check, { budgetMs = SWEEP_MS, recent = SWEEP_RECENT, batch = 100, pause = SWEEP_PAUSE_MS, now = () => Date.now() } = {}) {
  const t0 = now(), gone = new Set();
  let checked = 0, wrapped = false, stopped = false;
  const run = async (list) => {
    for (let i = 0; i < list.length; i += batch) {
      if (now() - t0 > budgetMs) return false;
      const part = list.slice(i, i + batch);
      const res = await check(part);
      if (!res) { stopped = true; return false; } // Telegram просит притормозить — уступаем плееру
      for (const id of res) gone.add(id);
      checked += part.length;
      if (pause) await sleep(pause);
    }
    return true;
  };
  const head = ids.slice(0, recent);
  await run(head);
  if (stopped) return { gone, checked, cursor, wrapped: false, stopped };
  let rest = ids.slice(recent);
  let start = cursor ? rest.findIndex((id) => id < cursor) : 0;
  if (start < 0) start = 0;
  rest = rest.slice(start);
  let next = cursor;
  for (let i = 0; i < rest.length; i += batch) {
    if (stopped || now() - t0 > budgetMs) break;
    const part = rest.slice(i, i + batch);
    if (!(await run(part))) break;
    next = part[part.length - 1];
    if (i + batch >= rest.length) { next = 0; wrapped = true; }
  }
  if (!rest.length && !stopped) { next = 0; wrapped = true; }
  return { gone, checked, cursor: next, wrapped, stopped };
}
// склеить: новые записи поверх старых, без повторов, от новых к старым
export function merge(base, add) {
  const out = { ...base, A: [], P: [] };
  for (const k of ['A', 'P']) {
    const seen = new Set();
    for (const r of [...add[k], ...base[k]]) if (!seen.has(r[0])) { seen.add(r[0]); out[k].push(r); }
    out[k].sort((x, y) => y[0] - x[0]);
  }
  out.top = Math.max(base.top || 0, add.top || 0);
  out.G = [...new Set([...(base.G || []), ...(add.G || [])])];
  return out;
}

// ---------- Telegram ----------
const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
let client, chan, svc, linkedId = '';

async function connect(key) {
  const ss = new StringSession(key.session);
  // ключ сделан в браузере (адреса вида venus.web.telegram.org) — здесь подключаемся напрямую по IP
  ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
  client = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 900, deviceModel: workDevice(), systemVersion: 'GitHub Actions', appVersion: '1.0' });
  client.setLogLevel('error');
  await client.connect();
  if (!(await client.checkAuthorization())) throw new Error('ключ не работает (вход отключён?) — сделайте новый в плеере');
  say('подключился');
}

async function findOrCreateSvc() {
  for await (const d of client.iterDialogs({})) {
    if (d.isChannel && d.title === SVC_TITLE) return d.entity;
  }
  if (WORK) throw new Error(NO_CHANNEL(SVC_TITLE));
  const r = await client.invoke(new Api.channels.CreateChannel({ title: SVC_TITLE, about: 'Служебный: каталог канала для плеера. Не удалять.', broadcast: true }));
  say('создал закрытый канал «' + SVC_TITLE + '»');
  return r.chats[0];
}

// последние файлы каждого вида в служебном канале: { 'base': [...], 'm:base': [...], … }
async function listAll() {
  const out = {};
  for (const m of await client.getMessages(svc, { limit: 100 })) {
    if (!m || !m.media || !m.message) continue;
    let meta; try { meta = JSON.parse(m.message); } catch (e) { continue; }
    if (!meta.kind || (meta.v !== 1 && meta.v !== 2)) continue;
    (out[meta.kind] = out[meta.kind] || []).push({ msg: m, meta });
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => b.msg.id - a.msg.id);
  return out;
}
// файлы одного канала, по видам без приставки: { base, delta, partial, sweep }
export function filesOf(all, pre) {
  const out = {};
  for (const k of Object.keys(all)) {
    if (pre ? !k.startsWith(pre) : k.includes(':')) continue;
    out[k.slice(pre.length)] = all[k];
  }
  return out;
}
// нормализованное название — точно как norm() в плеере (util.js); 0 — «то же, что в нижнем регистре»
export const norm = (s) => (s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const withTn = (r) => { if (r.length !== 7) return r; const tn = norm(r[2]); return [...r, tn === r[2].toLowerCase() ? 0 : tn]; };
export function encode(idx) {
  const head = { v: FORMAT, src: idx.src, top: idx.top, bottom: idx.bottom, done: idx.done, total: idx.total, built: idx.built, nA: idx.A.length, nP: idx.P.length };
  if (idx.G && idx.G.length) head.G = idx.G;
  if (idx.cursor != null) head.cursor = idx.cursor;
  if (idx.capFix != null) head.capFix = idx.capFix;
  const parts = [JSON.stringify(head)];
  for (const r of idx.A) parts.push(JSON.stringify(withTn(r)));
  for (const r of idx.P) parts.push(JSON.stringify(r));
  return zlib.gzipSync(Buffer.from(parts.join('\n')), { level: 9 });
}
export function decode(buf) {
  const text = zlib.gunzipSync(buf).toString('utf8');
  if (text[0] === '{' && !text.startsWith('{"v":2')) { const o = JSON.parse(text); return { ...emptyIndex(), ...o, v: FORMAT }; } // формат 1
  const lines = text.split('\n');
  const head = JSON.parse(lines[0]);
  const idx = { ...emptyIndex(), ...head, v: FORMAT, A: [], P: [] };
  for (let i = 1; i < lines.length; i++) { if (!lines[i]) continue; const r = JSON.parse(lines[i]); (r.length === 2 ? idx.P : idx.A).push(r); }
  return idx;
}
async function load(f) {
  return decode(await client.downloadMedia(f.msg, {}));
}
async function put(kind, idx) {
  const buf = encode(idx);
  const meta = { kind: SRC.pre + kind, v: FORMAT, top: idx.top, bottom: idx.bottom, done: idx.done, total: idx.total, nA: idx.A.length, nP: idx.P.length, built: idx.built, bytes: buf.length };
  if (idx.G && idx.G.length) meta.nG = idx.G.length;
  if (idx.cursor != null) meta.cursor = idx.cursor;
  if (idx.capFix != null) meta.capFix = idx.capFix;
  if (SRC.pre) meta.src = SRC.src;
  const m = await client.sendFile(svc, { file: new CustomFile(SRC.pre.replace(':', '-') + kind + '.json.gz', buf.length, '', buf), caption: JSON.stringify(meta), forceDocument: true, workers: 4 });
  say(SRC.pre + kind + ': ' + idx.A.length + ' треков, ' + idx.P.length + ' фото, ' + (buf.length / 1048576).toFixed(1) + ' МБ');
  return m;
}
async function drop(files) {
  const ids = (files || []).map((f) => f.msg.id);
  if (ids.length) await client.deleteMessages(svc, ids, { revoke: true });
}
// для других скриптов (meta.mjs): подключиться к «Vinyl · каталог» тем же аккаунтом, что и индексатор
export async function openCatalog() {
  await connect(workKey());
  svc = await findOrCreateSvc();
  return {
    listAll, load, drop, client,
    send: (name, buf, caption) => client.sendFile(svc, { file: new CustomFile(name, buf.length, '', buf), caption: JSON.stringify(caption), forceDocument: true, workers: 4 }),
    close: async () => { try { await client.disconnect(); } catch (e) {} },
  };
}

async function page(args) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await client.invoke(new Api.messages.GetHistory({ peer: chan, offsetDate: 0, addOffset: 0, maxId: 0, hash: BigInt(0), limit: 100, offsetId: 0, minId: 0, ...args }));
      const msgs = (r.messages || []).filter((m) => m.className === 'Message');
      const A = [], P = [];
      for (const m of msgs) {
        if (!m.media) continue;
        if (SRC.chat) { if (m.media.className === 'MessageMediaDocument') { const x = chatAudioRow(m, linkedId); if (x) A.push(x); } continue; }
        if (m.media.className === 'MessageMediaPhoto') { const x = photoRow(m); if (x) P.push(x); }
        else if (m.media.className === 'MessageMediaDocument') { const x = audioRow(m); if (x) A.push(x); }
      }
      return { A, P, ids: (r.messages || []).map((m) => m.id), count: r.count != null ? r.count : msgs.length };
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      const fw = /FLOOD_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (fw) { say('Telegram просит подождать ' + fw[1] + ' с'); await sleep((parseInt(fw[1], 10) + 1) * 1000); continue; }
      if (attempt >= 5) throw e;
      say('ошибка (' + m + '), повтор ' + attempt); await sleep(3000 * attempt);
    }
  }
}

// ---------- первый проход: весь канал сверху вниз, с сохранением прогресса ----------
async function fullPass(files) {
  let idx = emptyIndex(), oldPartial = files.partial || [];
  if (oldPartial.length) { idx = await load(oldPartial[0]); say('продолжаю первый проход: уже ' + idx.A.length + ' треков'); }
  let lastSave = Date.now(), pages = 0;
  while (!idx.done) {
    if (overBudget()) break;
    const r = await page({ offsetId: idx.bottom || 0 });
    idx.total = r.count;
    if (!r.ids.length) { idx.done = true; break; }
    if (!idx.top) idx.top = Math.max(...r.ids);
    idx.bottom = Math.min(...r.ids);
    idx.A.push(...r.A); idx.P.push(...r.P);
    if (++pages % 1000 === 0) console.log('::notice::Прогресс: ' + idx.A.length + ' треков, пройдено ' + Math.round((1 - idx.bottom / Math.max(1, idx.top)) * 100) + '% (' + Math.round((Date.now() - T0) / 60000) + ' мин)');
    if (pages % 250 === 0) say('страниц ' + pages + ', треков ' + idx.A.length + ', пройдено ' + Math.round((1 - idx.bottom / Math.max(1, idx.top)) * 100) + '%');
    if (Date.now() - lastSave > CHECKPOINT_MS) {
      const m = await put('partial', idx); await drop(oldPartial); oldPartial = [{ msg: m }]; lastSave = Date.now();
    }
    await sleep(PAUSE_MS);
  }
  if (!idx.done) {
    await put('partial', idx); await drop(oldPartial);
    notice('Первый проход не закончен: ' + idx.A.length + ' треков, продолжу при следующем запуске');
    return;
  }
  idx.built = Math.floor(Date.now() / 1000);
  await put('base', idx); await drop(oldPartial); await drop(files.base);
  notice('Каталог готов: ' + idx.A.length + ' треков, ' + idx.P.length + ' обложек/описаний (' + Math.round((Date.now() - T0) / 60000) + ' мин)');
}

// ---------- обычный запуск: новое + проверка удалённых ----------
// какие из ids удалены из канала (Telegram отдаёт на их месте пустое сообщение)
async function checkGone(ids) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await client.invoke(new Api.channels.GetMessages({ channel: chan, id: ids.map((id) => new Api.InputMessageID({ id })) }));
      const gone = new Set();
      for (const m of r.messages || []) if (m.className === 'MessageEmpty') gone.add(m.id);
      return gone;
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      const fw = /FLOOD_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (fw || /FLOOD/.test(m)) { say('проверка: Telegram просит притормозить (' + m + ') — продолжу в следующий запуск'); return null; }
      if (attempt >= 3) { say('проверка: ошибка (' + m + ') — продолжу в следующий запуск'); return null; }
      say('ошибка проверки (' + m + '), повтор ' + attempt); await sleep(3000 * attempt);
    }
  }
}
// Подписи альбомов, сохранённые раньше одними хэштегами: перечитываем эти посты один раз (CAP_FIX — версия правила).
// rows — записи фото base и delta (меняются на месте). Возвращает число исправленных или null (Telegram просит подождать)
const CAP_FIX = 1;
export async function fixCaps(rows, fetch, { batch = 100, pause = SWEEP_PAUSE_MS } = {}) {
  const bad = rows.filter((r) => tagsOnly(r[1].split('\n')[0]));
  const byId = new Map(bad.map((r) => [r[0], r]));
  const ids = [...byId.keys()];
  let fixed = 0;
  for (let i = 0; i < ids.length; i += batch) {
    const msgs = await fetch(ids.slice(i, i + batch));
    if (!msgs) return null;
    for (const m of msgs) {
      const r = byId.get(m.id);
      if (!r || !m.message) continue;
      const c = compactCap(m.message);
      if (c !== r[1]) { r[1] = c; fixed++; }
    }
    if (pause) await sleep(pause);
  }
  say('подписи: перечитано ' + ids.length + ', исправлено ' + fixed);
  return fixed;
}
async function getMsgs(ids) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await client.invoke(new Api.channels.GetMessages({ channel: chan, id: ids.map((id) => new Api.InputMessageID({ id })) }));
      return (r.messages || []).filter((m) => m.className === 'Message');
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      if (/FLOOD/.test(m) || e.seconds) { say('подписи: Telegram просит притормозить — продолжу в следующий запуск'); return null; }
      if (attempt >= 3) { say('подписи: ошибка — продолжу в следующий запуск'); return null; }
      await sleep(3000 * attempt);
    }
  }
}
async function update(files) {
  const baseF = files.base[0];
  const top0 = Math.max(baseF.meta.top, files.delta ? files.delta[0].meta.top : 0);
  const add = emptyIndex(); add.top = top0;
  let off = 0;
  for (;;) {
    const r = await page({ offsetId: off, minId: top0 });
    if (!r.ids.length) break;
    add.A.push(...r.A); add.P.push(...r.P);
    add.top = Math.max(add.top, ...r.ids);
    off = Math.min(...r.ids);
    await sleep(PAUSE_MS);
  }
  let delta = files.delta ? await load(files.delta[0]) : { ...emptyIndex(), top: baseF.meta.top, done: true };
  delta.G = delta.G || [];
  let changed = false;
  if (add.A.length || add.P.length) { delta = merge(delta, add); changed = true; }
  const base = await load(baseF);
  const stF0 = files.sweep && files.sweep[0];
  let capFix = stF0 ? stF0.meta.capFix || 0 : 0, capChanged = false, capFixed = false;
  if (capFix < CAP_FIX && !SRC.chat) {
    const n = await fixCaps([...base.P, ...delta.P], getMsgs);
    if (n !== null) { capFix = CAP_FIX; capChanged = true; if (n) changed = capFixed = true; }
  }

  // проверка удалённых: свежие посты каждый раз, остальное — по кругу
  const known = new Set(delta.G);
  const ids = [...new Set([...delta.A, ...delta.P, ...base.A, ...base.P].map((r) => r[0]))].filter((id) => !known.has(id)).sort((a, b) => b - a);
  const stF = files.sweep && files.sweep[0];
  const cursor0 = stF ? (stF.meta.cursor || 0) : 0;
  const sw = nightNow() || process.env.SWEEP_ANYTIME === '1'
    ? await sweep(ids, cursor0, checkGone)
    : { gone: new Set(), checked: 0, cursor: cursor0, wrapped: false, stopped: false };
  if (!sw.checked && !sw.stopped) say('проверка удалённых — ночью, сейчас пропускаю');
  say('проверено постов: ' + sw.checked + ' из ' + ids.length + ', удалены: ' + sw.gone.size + (sw.wrapped ? ' (круг пройден)' : '') + (sw.stopped ? ' (остановлено: FLOOD)' : ''));
  if (sw.checked >= 1000 && sw.gone.size > sw.checked * 0.3) {
    console.log('::warning::Подозрительно много удалённых (' + sw.gone.size + ' из ' + sw.checked + ') — не применяю, проверю в следующий раз');
    sw.gone.clear();
  }
  if (sw.gone.size) {
    delta = dropGone(delta, sw.gone);
    delta.G = [...new Set([...delta.G, ...sw.gone])];
    changed = true;
  }
  // место проверки сохраняем отдельным маленьким файлом — телефоны его не скачивают
  if (sw.checked || capChanged) {
    const st = { ...emptyIndex(), done: true, cursor: sw.checked ? sw.cursor : cursor0, built: Math.floor(Date.now() / 1000), capFix };
    await put('sweep', st);
    await drop(files.sweep);
  }

  if (!changed) { notice('Новых постов нет, удалённых не найдено (проверено ' + sw.checked + ')'); return; }
  delta.done = true; delta.built = Math.floor(Date.now() / 1000);
  const old = Date.now() / 1000 - (baseF.meta.built || 0) > BASE_MAX_AGE;
  // исправленные подписи есть и в base — телефоны берут фото из base первыми, поэтому пересобираем его
  if (delta.A.length > DELTA_MAX || delta.G.length > GONE_MAX || old || capFixed) {
    const gone = new Set(delta.G);
    const nb = dropGone(merge(base, { ...delta, G: [] }), gone);
    nb.G = [];
    nb.built = Math.floor(Date.now() / 1000);
    await put('base', nb); await drop(files.base); await drop(files.delta);
    notice('Каталог пересобран: ' + nb.A.length + ' треков (новых ' + add.A.length + ', удалённых убрано ' + gone.size + ')');
  } else {
    await put('delta', delta); await drop(files.delta);
    notice('Новых треков: ' + add.A.length + ', удалённых найдено: ' + sw.gone.size + ' (в добавке ' + delta.A.length + ' треков, ' + delta.G.length + ' удалённых)');
  }
}

// чат обсуждений канала: Telegram сам знает, какой чат привязан к каналу
async function linkedChat(channel) {
  const ch = await client.getInputEntity(channel);
  const full = await client.invoke(new Api.channels.GetFullChannel({ channel: ch }));
  const id = full.fullChat.linkedChatId ? String(full.fullChat.linkedChatId) : '';
  const c = (full.chats || []).find((x) => String(x.id) === id);
  if (!c) throw new Error('у канала нет чата обсуждений');
  if (c.left) throw new Error('аккаунт плеера не состоит в чате — вступите в него с твинка');
  linkedId = String(ch.channelId);
  return new Api.InputPeerChannel({ channelId: c.id, accessHash: c.accessHash });
}

async function runSource(all) {
  if (SRC.title) {
    chan = null;
    for await (const d of client.iterDialogs({})) if (d.isChannel && d.title === SRC.title) { chan = d.inputEntity; break; }
    if (!chan) { say('канала архивов пока нет — пропускаю'); return; }
  } else chan = SRC.chat ? await linkedChat(SRC.channel) : await client.getInputEntity(SRC.channel);
  skipped.copy = skipped.lossy = skipped.short = skipped.nodur = 0;
  const files = filesOf(all, SRC.pre);
  // файлы старого формата — перекладываем в новый
  for (const k of ['base', 'delta']) {
    const f = files[k] && files[k][0];
    if (f && f.meta.v !== FORMAT) { const idx = await load(f); const m = await put(k, idx); await drop(files[k]); files[k] = [{ msg: m, meta: { ...f.meta, v: FORMAT } }]; say(k + ': переведён в новый формат'); }
  }
  if (files.base && files.base.length) await update(files);
  else await fullPass(files);
  if (SRC.chat) say('чат: пропущено копий канала ' + skipped.copy + ', не lossless ' + skipped.lossy + ', короче минуты ' + skipped.short + ', без длительности ' + skipped.nodur);
}

async function main() {
  if (!process.env.TG_INDEXER && !WORK) { console.log('::warning::Нет секрета TG_INDEXER — добавьте его (Settings → Secrets and variables → Actions). Ключ — в плеере: ⚙ → «Ключ для индексатора»'); return; }
  await connect(workKey());
  say(WORK ? 'аккаунт: рабочий (второй)' : 'аккаунт: твинк');
  svc = await findOrCreateSvc();
  // каналы независимы: ошибка в одном не мешает другому
  let failed = 0;
  for (const s of SOURCES) {
    SRC = s;
    SRC_END = Math.min(T0 + BUDGET_MS, Date.now() + (s.maxMin ? s.maxMin * 60000 : BUDGET_MS));
    if (Date.now() - T0 > BUDGET_MS) { notice('не успел — в следующий запуск'); continue; }
    say('— ' + srcName(s));
    try { await runSource(await listAll()); }
    catch (e) { failed++; console.log('::error::' + srcName(s) + ': ' + (e.errorMessage || e.message)); }
  }
  // копия каналов: новые посты и следующая часть старых — в оставшееся время, но не больше BK_MINUTES (запуски идут раз в 3 часа)
  const left = Math.floor((BUDGET_MS - (Date.now() - T0)) / 60000) - 10;
  const bkMin = Math.min(parseInt(process.env.BK_MINUTES || '160', 10), left);
  if (bkMin > 5 && BACKUP_AFTER_INDEX && process.env.BK_AFTER !== '0') {
    say('— копия');
    try { await runBackup(client, { minutes: bkMin, limit: 0 }); }
    catch (e) { console.log('::warning::копия: ' + (e.errorMessage || e.message)); }
  }
  if (failed) throw new Error('не обработано каналов: ' + failed);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  main().then(async () => { try { await client?.disconnect(); } catch (e) {} process.exit(0); })
    .catch((e) => { console.log('::error::' + (e.errorMessage || e.message)); process.exit(1); });
}
