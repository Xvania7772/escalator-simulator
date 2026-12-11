// Копия каналов на случай, если их удалят: всё из каталога (треки и обложки альбомов) пересылается
// в закрытый канал твинка «Vinyl · копия» — без имени автора (drop_author), файлы не перезаливаются.
// Пересылает второй аккаунт (TG_WORK, см. work.mjs), а если его нет — твинк (TG_INDEXER): бот не состоит в чужих каналах.
//
// Список постов берём из каталога («Vinyl · каталог», файлы индексатора), а соответствие
// «пост источника → пост копии» кладём туда же файлами вида bk:<источник> (только последний, старые удаляем).
// Плеер по нему найдёт трек в копии, если пост в канале пропал.
//
// Осторожно с аккаунтом семьи: пауза между запросами, при долгом FLOOD_WAIT запуск заканчивается,
// при PEER_FLOOD (ограничение за спам) — останавливается сразу. Продолжает со следующего запуска.
// Запускается двумя путями: сам (node backup.mjs, .github/workflows/backup.yml) и из индексатора после каждого прохода
// (runBackup: новые посты и следующая часть старых, пока не перешлётся всё).
// Если Telegram ограничил аккаунт (PEER_FLOOD и т. п.), в каталог кладётся метка bk:stop — дальше никто не пересылает,
// пока её не удалят вручную.
// Начинает только после метки arch:done (её ставит скрипт архивов, когда залито всё) — чтобы не мешать архивам.
// В публичный лог — только числа.
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { CustomFile } from 'telegram/client/uploads.js';
import { generateRandomLong } from 'telegram/Helpers.js';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { decode, filesOf, SOURCES, WORK, workKey, workDevice, NO_CHANNEL } from './index.mjs';

let LIMIT = parseInt(process.env.BK_LIMIT || '0', 10) || Infinity;     // сообщений за запуск (0 — без предела)
let BUDGET = parseInt(process.env.BK_MINUTES || '300', 10) * 60000;
let PAUSE = parseInt(process.env.BK_PAUSE || '2000', 10);              // мс между запросами
// Пилот: ~2000 сообщений за 6 мин — и Telegram попросил ждать 54 мин. Поэтому после первого долгого ожидания
// идём ровно: пачка из 100 раз в 3 мин (~2000 в час). Ждём и долгие FLOOD_WAIT (до часа), если укладываемся во время запуска.
const MAX_WAIT = 3700, CALM = 180000;
const SAVE_MS = 15 * 60000;
const TITLE = 'Vinyl · копия', SVC_TITLE = 'Vinyl · каталог';
const ORDER = ['m', 'h', 'c'];                                           // маленькие первыми
const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
let T0 = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);
const summary = (m) => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, m + '\n\n'); };
const N = { sent: 0, calls: 0, gone: 0, flood: 0, floodSec: 0, maxWait: 0 };
let stopAll = '';

// ---------- файл соответствия: gzip, строки: {заголовок}, [id источника, дельты ↓], [id копии, дельты], [пропавшие] ----------
const delta = (a) => a.map((x, i) => (i ? x - a[i - 1] : x));
const undelta = (a) => { const o = []; for (let i = 0; i < a.length; i++) o.push(i ? o[i - 1] + a[i] : a[i]); return o; };
export function encodeMap(head, map, gone) {
  const o = [...map.keys()].sort((a, b) => b - a);
  const c = o.map((k) => map.get(k));
  const g = [...gone].sort((a, b) => b - a);
  return zlib.gzipSync(Buffer.from([JSON.stringify({ ...head, n: o.length, nGone: g.length }), JSON.stringify(delta(o)), JSON.stringify(delta(c)), JSON.stringify(delta(g))].join('\n')), { level: 9 });
}
export function decodeMap(buf) {
  const [h, o, c, g] = zlib.gunzipSync(buf).toString('utf8').split('\n');
  const oo = undelta(JSON.parse(o)), cc = undelta(JSON.parse(c));
  return { head: JSON.parse(h), map: new Map(oo.map((k, i) => [k, cc[i]])), gone: new Set(undelta(JSON.parse(g || '[]'))) };
}

// ---------- подключение ----------
let tw, svc, copy;
async function connect() {
  const key = workKey();
  const ss = new StringSession(key.session);
  ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
  tw = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 0, deviceModel: workDevice(), systemVersion: 'GitHub Actions', appVersion: '1.0' });
  tw.setLogLevel('error');
  await tw.connect();
  if (!(await tw.checkAuthorization())) throw new Error('ключ не работает');
}
async function channels(create) {
  svc = copy = null;
  for await (const d of tw.iterDialogs({})) {
    if (!d.isChannel) continue;
    if (d.title === SVC_TITLE) svc = d.entity;
    if (d.title === TITLE) copy = d.entity;
  }
  if (!svc) throw new Error(WORK ? NO_CHANNEL(SVC_TITLE) : 'нет канала каталога');
  if (!copy) {
    if (!create) return false;
    if (WORK) throw new Error(NO_CHANNEL(TITLE));
    const r = await tw.invoke(new Api.channels.CreateChannel({ broadcast: true, title: TITLE, about: 'Копия каналов для плеера. Не удалять.' }));
    copy = r.chats[0];
    say('канал копии создан');
  }
  return true;
}
async function listSvc() {
  const out = {};
  for (const m of await tw.getMessages(svc, { limit: 100 })) {
    if (!m || !m.media || !m.message) continue;
    let meta; try { meta = JSON.parse(m.message); } catch (e) { continue; }
    if (!meta.kind) continue;
    (out[meta.kind] = out[meta.kind] || []).push({ msg: m, meta });
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => b.msg.id - a.msg.id);
  return out;
}
async function peerOf(s) {
  if (!s.chat) return tw.getInputEntity(s.channel);
  const ch = await tw.getInputEntity(s.channel);
  const full = await tw.invoke(new Api.channels.GetFullChannel({ channel: ch }));
  const c = (full.chats || []).find((x) => String(x.id) === String(full.fullChat.linkedChatId));
  return new Api.InputPeerChannel({ channelId: c.id, accessHash: c.accessHash });
}

// ---------- пересылка ----------
const errOf = (e) => e.errorMessage || e.message || String(e);
// пачка → Map(id источника → id копии) | 'gone' (все пропали) | null (стоп)
const left = () => BUDGET - (Date.now() - T0);
async function forward(from, ids) {
  let busy = 0;
  for (;;) {
    const rnd = ids.map(() => generateRandomLong());
    try {
      N.calls++;
      const r = await tw.invoke(new Api.messages.ForwardMessages({ fromPeer: from, id: ids, randomId: rnd, toPeer: copy, dropAuthor: true, silent: true }));
      const byRnd = new Map(rnd.map((x, i) => [x.toString(), ids[i]]));
      const got = new Map();
      for (const u of r.updates || []) if (u.className === 'UpdateMessageID') { const o = byRnd.get(u.randomId.toString()); if (o) got.set(o, u.id); }
      return got;
    } catch (e) {
      const m = errOf(e);
      const fw = /FLOOD_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (fw) {
        const s = +fw[1]; N.flood++; N.maxWait = Math.max(N.maxWait, s);
        if (s > Math.min(MAX_WAIT, left() / 1000 - 30)) { stopAll = 'FLOOD_WAIT ' + s + ' с'; return null; }
        N.floodSec += s; PAUSE = s > 60 ? Math.max(PAUSE, CALM) : Math.min(Math.round(PAUSE * 1.5), CALM);
        say('копия: Telegram просит подождать ' + s + ' с, дальше пауза ' + Math.round(PAUSE / 1000) + ' с');
        await sleep((s + 1) * 1000); continue;
      }
      // временные сбои Telegram: повтор (если пересылка всё же прошла, лишнее уберёт reconcile в следующий запуск)
      if (/WORKER_BUSY|RPC_CALL_FAIL|RPC_MCGET_FAIL|INTERNAL|TIMEOUT|Timeout|timed out|Not connected|disconnect/i.test(m) && ++busy <= 5) {
        N.retry = (N.retry || 0) + 1; await sleep(10000 * busy); continue;
      }
      if (/PEER_FLOOD|USER_RESTRICTED|USER_BANNED/.test(m)) { stopAll = m; return null; }
      if (/FORWARDS_RESTRICTED|NOFORWARDS/.test(m)) throw new Error('пересылка из источника запрещена');
      if (/MESSAGE_ID_INVALID|MESSAGE_IDS_EMPTY/.test(m)) {
        if (ids.length === 1) return 'gone';
        const got = new Map();
        for (let i = 0; i < ids.length; i += 10) {
          const part = ids.slice(i, i + 10);
          const r = await forward(from, part);
          if (r === null) return got.size ? got : null;
          if (r !== 'gone') for (const [k, v] of r) got.set(k, v);
          await sleep(PAUSE);
        }
        return got;
      }
      throw e;
    }
  }
}

async function saveMap(s, map, gone, old) {
  const head = { v: 1, kind: 'bk:' + s.src, src: s.src, built: Math.floor(Date.now() / 1000) };
  const buf = encodeMap(head, map, gone);
  const meta = { ...head, n: map.size, nGone: gone.size, bytes: buf.length };
  const m = await tw.sendFile(svc, { file: new CustomFile('bk-' + s.src + '.json.gz', buf.length, '', buf), caption: JSON.stringify(meta), forceDocument: true, silent: true });
  if (old.length) await tw.deleteMessages(svc, old.map((f) => f.msg.id), { revoke: true });
  return [{ msg: m, meta }];
}

async function runSource(s, all) {
  const files = filesOf(all, s.pre);
  if (!files.base) { say(s.src + ': каталога ещё нет — пропускаю'); return; }
  const ids = new Set();
  const base = decode(await tw.downloadMedia(files.base[0].msg, {}));
  for (const r of [...base.A, ...base.P]) ids.add(r[0]);
  if (files.delta) {
    const d = decode(await tw.downloadMedia(files.delta[0].msg, {}));
    for (const r of [...d.A, ...d.P]) ids.add(r[0]);
    for (const g of d.G || []) ids.delete(g);
  }
  let old = all['bk:' + s.src] || [];
  let map = new Map(), gone = new Set();
  if (old.length) ({ map, gone } = decodeMap(await tw.downloadMedia(old[0].msg, {})));
  const todo = [...ids].filter((id) => !map.has(id) && !gone.has(id)).sort((a, b) => b - a); // свежие первыми
  say(s.src + ': в каталоге ' + ids.size + ', уже в копии ' + map.size + ', к пересылке ' + todo.length);
  if (!todo.length) return;
  const from = await peerOf(s);
  let lastSave = Date.now(), dirty = false, n0 = map.size;
  try {
  // пересылаем по возрастанию внутри пачки — в копии альбом идёт в том же порядке, что в канале (обложка, потом треки)
  for (let i = 0; i < todo.length; i += 100) {
    if (stopAll || N.sent >= LIMIT || Date.now() - T0 > BUDGET) break;
    const part = todo.slice(i, i + 100).sort((a, b) => a - b);
    const got = await forward(from, part);
    if (got === null) break;
    if (got === 'gone') { part.forEach((id) => gone.add(id)); N.gone += part.length; }
    else {
      for (const id of part) { if (got.has(id)) map.set(id, got.get(id)); else { gone.add(id); N.gone++; } }
      N.sent += got.size;
    }
    dirty = true;
    if (N.calls % 50 === 0) say(s.src + ': переслано ' + (map.size - n0) + ', пауза ' + PAUSE + ' мс, FLOOD ' + N.flood);
    if (Date.now() - lastSave > SAVE_MS) { old = await saveMap(s, map, gone, old); lastSave = Date.now(); dirty = false; }
    await sleep(Math.max(0, Math.min(PAUSE, left())));
  }
  } finally { if (dirty) await saveMap(s, map, gone, old); } // и при ошибке: пересланное не должно потеряться
  const line = s.src + ': в копии ' + map.size + ' из ' + ids.size + ' (за запуск +' + (map.size - n0) + ', пропали в источнике ' + gone.size + ')';
  say(line); summary(line);
}

const STOP_KIND = 'bk:stop', CHK_KIND = 'bk:chk';
// Посты копии без соответствия (запуск оборвался между пересылкой и сохранением) — удаляем: их перешлём заново.
// Проверяем только то, что новее метки bk:chk (до неё всё уже сверено).
async function reconcile(all) {
  const chk = (all[CHK_KIND] || [])[0];
  const upto = chk ? chk.meta.upto || 0 : 0;
  const mapped = new Set();
  for (const src of ORDER) { const f = (all['bk:' + src] || [])[0]; if (f) for (const v of decodeMap(await tw.downloadMedia(f.msg, {})).map.values()) mapped.add(v); }
  const extra = [];
  let off = 0;
  for (;;) {
    const r = await tw.invoke(new Api.messages.GetHistory({ peer: copy, offsetId: off, offsetDate: 0, addOffset: 0, limit: 100, maxId: 0, minId: upto, hash: BigInt(0) }));
    const ms = r.messages || [];
    if (!ms.length) break;
    for (const m of ms) if (m.className === 'Message' && !mapped.has(m.id)) extra.push(m.id);
    off = Math.min(...ms.map((m) => m.id));
    await sleep(500);
  }
  for (let i = 0; i < extra.length; i += 100) await tw.invoke(new Api.channels.DeleteMessages({ channel: copy, id: extra.slice(i, i + 100) }));
  say('копия: сверено после метки, лишних удалено ' + extra.length);
}
async function saveChk() {
  const r = await tw.invoke(new Api.messages.GetHistory({ peer: copy, offsetId: 0, offsetDate: 0, addOffset: 0, limit: 1, maxId: 0, minId: 0, hash: BigInt(0) }));
  const top = (r.messages || [])[0] ? r.messages[0].id : 0;
  const old = (await listSvc())[CHK_KIND] || [];
  const buf = Buffer.from(String(top));
  await tw.sendFile(svc, { file: new CustomFile('bk-chk.txt', buf.length, '', buf), caption: JSON.stringify({ kind: CHK_KIND, v: 1, upto: top }), forceDocument: true, silent: true });
  if (old.length) await tw.deleteMessages(svc, old.map((f) => f.msg.id), { revoke: true });
}
// tw — уже подключённый клиент твинка. create — создать канал копии, если его нет (только отдельный запуск).
export async function runBackup(client, { minutes, limit, create = false } = {}) {
  tw = client; T0 = Date.now(); stopAll = '';
  // клиент индексатора сам спит на FLOOD_WAIT до 15 мин — здесь ожидание решаем сами
  const fst = tw.floodSleepThreshold;
  tw.floodSleepThreshold = 0;
  try { await backupAll(create, minutes, limit); } finally { tw.floodSleepThreshold = fst; }
}
async function backupAll(create, minutes, limit) {
  if (minutes != null) BUDGET = minutes * 60000;
  if (limit != null) LIMIT = limit || Infinity;
  Object.assign(N, { sent: 0, calls: 0, gone: 0, flood: 0, floodSec: 0, maxWait: 0, retry: 0 });
  if (!(await channels(create))) { say('копия: канала ещё нет — пропускаю'); return; }
  const all0 = await listSvc();
  if (!all0['arch:done']) { say('копия: ждёт, пока зальются все архивы (метка arch:done)'); return; }
  if (all0[STOP_KIND]) { console.log('::warning::Копия остановлена: Telegram ограничивал аккаунт (метка bk:stop в «Vinyl · каталог»)'); return; }
  try { await reconcile(all0); } catch (e) { say('копия: сверка не удалась (' + errOf(e).replace(/[^A-Z_0-9 ]/g, '') + ') — пропускаю запуск'); return; }
  for (const src of ORDER) {
    if (stopAll || N.sent >= LIMIT || Date.now() - T0 > BUDGET) break;
    const s = SOURCES.find((x) => x.src === src);
    try { await runSource(s, await listSvc()); }
    catch (e) { console.log('::warning::' + src + ': ' + errOf(e)); }
  }
  try { await saveChk(); } catch (e) { say('копия: метка не сохранена'); }
  const min = Math.round((Date.now() - T0) / 60000);
  const line = 'Копия: переслано ' + N.sent + ' за ' + N.calls + ' запросов, ' + min + ' мин (' + Math.round(N.sent / Math.max(1, min)) + '/мин); FLOOD ' + N.flood + ' раз, ждали ' + N.floodSec + ' с, самый долгий ' + N.maxWait + ' с; повторов после сбоев ' + (N.retry || 0) + '; пауза в конце ' + PAUSE + ' мс' + (stopAll ? '; ОСТАНОВЛЕНО: ' + stopAll.replace(/[^A-Z_0-9 с]/g, '') : '');
  say(line); summary(line);
  if (/PEER_FLOOD|RESTRICTED|BANNED/.test(stopAll)) {
    console.log('::warning::Telegram ограничил пересылку — копия остановлена до ручной проверки');
    const buf = Buffer.from('stop');
    await tw.sendFile(svc, { file: new CustomFile('bk-stop.txt', buf.length, '', buf), caption: JSON.stringify({ kind: STOP_KIND, v: 1, at: Math.floor(Date.now() / 1000) }), forceDocument: true, silent: true });
  }
}

async function main() {
  if (!process.env.TG_INDEXER && !WORK) { console.log('::warning::Нет секрета TG_INDEXER'); return; }
  await connect();
  await runBackup(tw, { create: true });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  main().then(async () => { try { await tw?.disconnect(); } catch (e) {} process.exit(0); })
    .catch((e) => { console.log('::error::' + errOf(e)); process.exit(1); });
}
