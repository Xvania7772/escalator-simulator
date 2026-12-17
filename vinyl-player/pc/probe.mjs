// Разведка канала-кандидата: стоит ли подключать его к плееру. Ничего не меняет и не скачивает треки —
// только читает список постов (как индексатор) и сверяет с каталогом плеера из «Vinyl · каталог».
//   node probe.mjs <канал>      например: node probe.mjs FLAC_musicforthesoul   (или probe.cmd <канал>)
// Идёт с твинка (TG_INDEXER): второй аккаунт в это время может качать архивы, а один ключ в двух
// программах сразу Telegram иногда сбрасывает. Чтение списка постов скорость семьи почти не отнимает.
// В окно и в logs/probe-<канал>.txt — только числа и топ исполнителей/хэштегов; ключи и номера не выводятся.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
process.chdir(DIR);
const keysPath = path.join(DIR, 'keys.txt');
if (fs.existsSync(keysPath)) {
  for (const line of fs.readFileSync(keysPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const CH = (process.argv[2] || '').replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '').replace(/\/.*$/, '');
if (!CH) { console.log('Укажите канал: node probe.mjs FLAC_musicforthesoul'); process.exit(1); }
if (!/\S{100,}/.test(process.env.TG_INDEXER || '')) { console.log('В keys.txt нет TG_INDEXER'); process.exit(1); }
delete process.env.TG_WORK; // index.mjs читает его при загрузке — разведка идёт с твинка

const { TelegramClient, Api } = await import('telegram');
const { StringSession } = await import('telegram/sessions/index.js');
const { parseKey, audioRow, decode, norm, isLossless } = await import('./index.mjs');

const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(path.join(DIR, 'logs'), { recursive: true });
const outFile = path.join(DIR, 'logs', 'probe-' + CH + '.txt');
fs.writeFileSync(outFile, '');
const say = (m) => { console.log(m); fs.appendFileSync(outFile, m + '\n'); };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0) + '%';
const med = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => k + ' ' + v).join(', ');
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);

const key = parseKey(process.env.TG_INDEXER);
const ss = new StringSession(key.session);
ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
const client = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 300, deviceModel: 'Vinyl · индексатор', systemVersion: 'ПК', appVersion: '1.0' });
client.setLogLevel('error');
await client.connect();
if (!(await client.checkAuthorization())) { console.log('ключ TG_INDEXER не работает'); process.exit(1); }
say('Разведка канала ' + CH + ' (' + new Date().toLocaleString('ru-RU') + ')');

// ---- каталог плеера: все источники из «Vinyl · каталог» ----
let svc = null;
for await (const d of client.iterDialogs({})) if (d.isChannel && d.title === 'Vinyl · каталог') { svc = d.entity; break; }
if (!svc) { say('не нашёл «Vinyl · каталог» у твинка'); process.exit(1); }
const latest = {};
for (const m of await client.getMessages(svc, { limit: 100 })) {
  if (!m || !m.media || !m.message) continue;
  let meta; try { meta = JSON.parse(m.message); } catch (e) { continue; }
  if (!meta.kind || /partial|sweep/.test(meta.kind)) continue;
  if (!latest[meta.kind] || latest[meta.kind].id < m.id) latest[meta.kind] = m;
}
const A_ = (s) => norm(s).replace(/^the /, '');
const cat = [];
for (const k of Object.keys(latest)) {
  if (!/(^|:)(base|delta)$/.test(k)) continue;
  const idx = decode(await client.downloadMedia(latest[k], {}));
  const G = new Set(idx.G || []);
  for (const r of idx.A) if (!G.has(r[0])) cat.push(r);
}
const cAT = new Set(), cTD = new Map(), cArt = new Set();
for (const r of cat) {
  const a = A_(r[1]), t = norm(r[2]);
  cAT.add(a + '|' + t); cArt.add(a);
  if (!cTD.has(t)) cTD.set(t, []);
  cTD.get(t).push(r[3]);
}
say('каталог плеера (каналы и архивы, без твоей группы): треков ' + cat.length + ', исполнителей ' + cArt.size);

// ---- канал целиком ----
let chan;
try { chan = await client.getInputEntity(CH); } catch (e) { say('канал не открывается: ' + (e.errorMessage || e.message)); process.exit(1); }
try {
  const full = await client.invoke(new Api.channels.GetFullChannel({ channel: chan }));
  const c = full.chats && full.chats[0];
  say('канал: подписчиков ' + (full.fullChat.participantsCount || '?') + ', запрет пересылки/сохранения ' + (c && c.noforwards ? 'ДА' : 'нет') + ', чат обсуждений ' + (full.fullChat.linkedChatId ? 'есть' : 'нет'));
} catch (e) { say('сведения о канале: ' + (e.errorMessage || e.message)); }
const msgs = [];
let off = 0;
for (;;) {
  const r = await client.invoke(new Api.messages.GetHistory({ peer: chan, offsetId: off, offsetDate: 0, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0) }));
  if (!r.messages || !r.messages.length) break;
  msgs.push(...r.messages.filter((m) => m.className === 'Message'));
  off = Math.min(...r.messages.map((m) => m.id));
  if (msgs.length % 2000 < 100) process.stdout.write('  прочитано постов: ' + msgs.length + '\r');
  await sleep(700);
}
msgs.sort((a, b) => a.id - b.id);
const rows = [];
for (const m of msgs) if (m.media && m.media.className === 'MessageMediaDocument') { const x = audioRow(m); if (x) rows.push({ r: x, m }); }
if (!msgs.length) { say('постов нет (или канал закрыт)'); process.exit(0); }
say('постов ' + msgs.length + ' (с ' + day(msgs[0].date) + ' по ' + day(msgs[msgs.length - 1].date) + '), треков ' + rows.length);
const now = Date.now() / 1000;
say('треков за последние 30 дней ' + rows.filter(({ m }) => now - m.date < 30 * 86400).length + ', за 90 дней ' + rows.filter(({ m }) => now - m.date < 90 * 86400).length + ', за год ' + rows.filter(({ m }) => now - m.date < 365 * 86400).length);

// ---- формат и качество ----
const fmt = new Map(), kbps = {};
for (const { r, m } of rows) {
  const doc = m.media.document;
  const fn = ((doc.attributes || []).find((a) => a.className === 'DocumentAttributeFilename') || {}).fileName || '';
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(fn) || [, (doc.mimeType || '?').replace(/^audio\/(x-)?/, '')])[1].toLowerCase();
  fmt.set(ext, (fmt.get(ext) || 0) + 1);
  if (r[3] > 30) (kbps[ext] = kbps[ext] || []).push(Math.round((r[4] * 8) / r[3] / 1000));
}
const lossless = rows.filter(({ m }) => isLossless(m.media.document)).length;
say('форматы: ' + top(fmt, 8) + '; без потерь (FLAC/WAV/AIFF) ' + lossless + ' (' + pct(lossless, rows.length) + ')');
say('средний битрейт (медиана, кбит/с): ' + Object.keys(kbps).map((e) => e + ' ' + med(kbps[e])).join(', '));
if (kbps.flac) {
  const low = kbps.flac.filter((k) => k < 600).length;
  say('FLAC с битрейтом ниже 600 кбит/с (бывает у тихой музыки и у апконвертов из MP3 — проверка грубая): ' + low + ' (' + pct(low, kbps.flac.length) + ')');
}
say('без длительности ' + rows.filter(({ r }) => !r[3]).length + ', короче минуты ' + rows.filter(({ r }) => r[3] && r[3] < 60).length + ', больше 150 МБ ' + rows.filter(({ r }) => r[4] > 150 * 1048576).length + ', без обложки в файле ' + rows.filter(({ r }) => !r[5]).length + ', без исполнителя ' + rows.filter(({ r }) => r[1] === 'Неизвестный исполнитель').length);
say('пересланных из других каналов: ' + rows.filter(({ m }) => m.fwdFrom).length);

// ---- совпадения с каталогом ----
let exact = 0, loose = 0, newArt = 0;
const chArt = new Map(), chAT = new Map(), uniqArt = new Map();
const uniq = [];
for (const it of rows) {
  const { r } = it;
  const a = A_(r[1]), t = norm(r[2]);
  chArt.set(a, (chArt.get(a) || 0) + 1);
  chAT.set(a + '|' + t, (chAT.get(a + '|' + t) || 0) + 1);
  if (cAT.has(a + '|' + t)) { exact++; continue; }
  const ds = cTD.get(t);
  if (ds && ds.some((d) => Math.abs(d - r[3]) <= 3)) { loose++; continue; }
  uniq.push(it);
  uniqArt.set(r[1], (uniqArt.get(r[1]) || 0) + 1);
  if (!cArt.has(a)) newArt++;
}
const dupIn = [...chAT.values()].reduce((s, n) => s + (n > 1 ? n - 1 : 0), 0);
say('уже есть в каталоге: исполнитель+название ' + exact + ' (' + pct(exact, rows.length) + '), ещё название+длительность ±3 с ' + loose + ' (' + pct(loose, rows.length) + ')');
say('НОВЫХ для плеера: ' + uniq.length + ' (' + pct(uniq.length, rows.length) + '), из них без потерь ' + uniq.filter(({ m }) => isLossless(m.media.document)).length + ', у исполнителей, которых в каталоге нет вовсе, ' + newArt);
say('исполнителей в канале ' + chArt.size + ', из них нет в каталоге ' + [...chArt.keys()].filter((a) => !cArt.has(a)).length + '; повторов внутри канала ' + dupIn);
say('топ исполнителей среди новых: ' + top(uniqArt, 15));

// ---- жанры и альбомы ----
const tags = new Map();
for (const m of msgs) for (const t of new Set((m.message || '').match(/#[\p{L}\p{N}_]+/gu) || [])) tags.set(t.toLowerCase(), (tags.get(t.toLowerCase()) || 0) + 1);
say('хэштеги: ' + (tags.size ? top(tags, 15) : 'нет'));
const photos = msgs.filter((m) => m.media && m.media.className === 'MessageMediaPhoto');
const cap1 = photos.map((m) => (m.message || '').split('\n').find((l) => /\s[-–—]\s/.test(l)) || '');
say('фото-постов ' + photos.length + ': с подписью «Исполнитель - Альбом» ' + cap1.filter(Boolean).length + ', с годом ' + cap1.filter((s) => /[([]\s*(19|20)\d\d\s*[)\]]/.test(s)).length + ', с «Треков: N» ' + photos.filter((m) => /(Треков|Tracks)\s*:|\d+\s+(треков|трека|tracks)/i.test(m.message || '')).length);
const kinds = {};
let prev = null, cur = 0;
const runs = [];
for (const m of msgs) {
  const isA = m.media && m.media.className === 'MessageMediaDocument' && audioRow(m);
  if (isA) { kinds[prev || 'ничего'] = (kinds[prev || 'ничего'] || 0) + 1; cur++; continue; }
  if (cur) { runs.push(cur); cur = 0; }
  prev = m.media && m.media.className === 'MessageMediaPhoto' ? (m.message ? 'фото с подписью' : 'фото без подписи') : m.media ? 'другое медиа' : 'текст';
}
if (cur) runs.push(cur);
say('что стоит перед треками: ' + JSON.stringify(kinds) + '; серий треков подряд ' + runs.length + ', медиана длины ' + med(runs));
say('треков в медиагруппах (альбом одним постом) ' + rows.filter(({ m }) => m.groupedId).length + ', с подписью у самого трека ' + rows.filter(({ m }) => m.message).length);
let same = 0, pairs = 0;
for (let i = 1; i < rows.length; i++) if (rows[i].m.id - rows[i - 1].m.id <= 2) { pairs++; if (A_(rows[i].r[1]) === A_(rows[i - 1].r[1])) same++; }
say('соседние треки того же исполнителя (похоже на альбомы): ' + pct(same, pairs));
const MB = rows.reduce((s, { r }) => s + r[4], 0) / 1048576;
say('объём всех треков ' + Math.round(MB / 1024) + ' ГБ; каталог плеера на телефоне станет больше примерно на ' + Math.max(1, Math.round(rows.length / 1000)) + ' МБ (грубо, по замеру musicbox161)');
say('Готово. Итог сохранён в logs\\probe-' + CH + '.txt — пришли скриншот окна или этот файл.');
await client.disconnect();
process.exit(0);
