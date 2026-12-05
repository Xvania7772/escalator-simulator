// Разведка №2: насколько @musicbox161 пересекается с каталогом @clubfanlossless и как в нём устроены альбомы.
// В публичный лог — только числа.
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { parseKey, audioRow, photoRow, decode, norm } from './index.mjs';

const CH = process.env.PROBE_CHANNEL || 'musicbox161';
const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(m);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0) + '%';

const key = parseKey(process.env.TG_INDEXER);
const ss = new StringSession(key.session);
ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
const client = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 300, deviceModel: 'Vinyl · индексатор', systemVersion: 'GitHub Actions', appVersion: '1.0' });
client.setLogLevel('error');
await client.connect();

// ---- каталог clubfanlossless из служебного канала ----
let svc = null;
for await (const d of client.iterDialogs({})) if (d.isChannel && d.title === 'Vinyl · каталог') { svc = d.entity; break; }
const files = {};
for (const m of await client.getMessages(svc, { limit: 50 })) {
  if (!m || !m.media || !m.message) continue;
  let meta; try { meta = JSON.parse(m.message); } catch (e) { continue; }
  if (meta.kind && !files[meta.kind]) files[meta.kind] = m;
}
const cA = [];
for (const k of ['base', 'delta']) if (files[k]) { const idx = decode(await client.downloadMedia(files[k], {})); const G = new Set(idx.G || []); for (const r of idx.A) if (!G.has(r[0])) cA.push(r); }
say('clubfanlossless: треков в каталоге ' + cA.length);
const A_ = (s) => norm(s).replace(/^the /, '');
const cAT = new Set(), cTD = new Map(), cArt = new Set(), cT = new Set();
for (const r of cA) {
  const a = A_(r[1]), t = norm(r[2]);
  cAT.add(a + '|' + t); cArt.add(a); cT.add(t);
  const k = t; if (!cTD.has(k)) cTD.set(k, []); cTD.get(k).push(r[3]);
}

// ---- musicbox161 целиком ----
const chan = await client.getInputEntity(CH);
const msgs = [];
let off = 0;
for (;;) {
  const r = await client.invoke(new Api.messages.GetHistory({ peer: chan, offsetId: off, offsetDate: 0, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0) }));
  const ms = (r.messages || []).filter((m) => m.className === 'Message');
  if (!r.messages || !r.messages.length) break;
  msgs.push(...ms);
  off = Math.min(...r.messages.map((m) => m.id));
  await sleep(700);
}
msgs.sort((a, b) => a.id - b.id);
const rows = [];
for (const m of msgs) if (m.media && m.media.className === 'MessageMediaDocument') { const x = audioRow(m); if (x) rows.push({ r: x, m }); }
say('musicbox161: постов ' + msgs.length + ', треков (как их прочтёт индексатор) ' + rows.length);

let exact = 0, loose = 0, titleOnly = 0, unk = 0;
const mbArt = new Map(), mbAT = new Map();
let newArtTracks = 0;
const uniqRows = [];
for (const { r, m } of rows) {
  const a = A_(r[1]), t = norm(r[2]);
  if (r[1] === 'Неизвестный исполнитель') unk++;
  mbArt.set(a, (mbArt.get(a) || 0) + 1);
  mbAT.set(a + '|' + t, (mbAT.get(a + '|' + t) || 0) + 1);
  if (cAT.has(a + '|' + t)) { exact++; continue; }
  const ds = cTD.get(t);
  if (ds && ds.some((d) => Math.abs(d - r[3]) <= 2)) { loose++; continue; }
  if (cT.has(t)) titleOnly++;
  uniqRows.push({ r, m });
  if (!cArt.has(a)) newArtTracks++;
}
const dupInside = [...mbAT.values()].reduce((s, n) => s + (n > 1 ? n - 1 : 0), 0);
say('совпадает с clubfanlossless: исполнитель+название ' + exact + ' (' + pct(exact, rows.length) + '), ещё название+длительность ±2 с ' + loose + ' (' + pct(loose, rows.length) + ')');
say('уникальных (нет в clubfanlossless): ' + uniqRows.length + ' (' + pct(uniqRows.length, rows.length) + '), из них у исполнителей, которых в clubfanlossless нет вовсе: ' + newArtTracks + '; совпало только название (другая длительность/исполнитель) ' + titleOnly);
say('исполнителей в musicbox161: ' + mbArt.size + ', из них нет в clubfanlossless: ' + [...mbArt.keys()].filter((a) => !cArt.has(a)).length);
say('повторы внутри канала (тот же исполнитель+название): ' + dupInside + '; без исполнителя: ' + unk);
const yrs = {}; for (const { m } of uniqRows) { const y = new Date(m.date * 1000).getUTCFullYear(); yrs[y] = (yrs[y] || 0) + 1; }
say('уникальные по году поста: ' + JSON.stringify(yrs));
const wavU = uniqRows.filter(({ m }) => /wav/i.test(m.media.document.mimeType || '')).length;
say('уникальные WAV: ' + wavU + '; уникальные больше 150 МБ: ' + uniqRows.filter(({ r }) => r[4] > 150 * 1048576).length + ', всех треков больше 150 МБ: ' + rows.filter(({ r }) => r[4] > 150 * 1048576).length);

// ---- как устроены альбомы ----
// перед треками — пост-обложка (фото с подписью «Исполнитель - Альбом (год)»), как в clubfanlossless?
const photos = msgs.filter((m) => m.media && m.media.className === 'MessageMediaPhoto');
const capFirst = photos.map((m) => (m.message || '').split('\n')[0].trim());
const parse = capFirst.filter((s) => /^.+?\s+[-–—]\s+.+$/.test(s)).length;
const withYear = capFirst.filter((s) => /[([]\s*(19|20)\d\d\s*[)\]]/.test(s)).length;
const tags = photos.filter((m) => /#[\p{L}\p{N}_]+/u.test(m.message || '')).length;
const trk = photos.filter((m) => /(Треков|Tracks)\s*:|\d+\s+(треков|трека|tracks)/i.test(m.message || '')).length;
say('фото-постов ' + photos.length + ': с подписью «А - Б» ' + parse + ', с годом ' + withYear + ', с хэштегами ' + tags + ', с числом треков ' + trk);
// каждому треку — ближайший предыдущий не-трек: что это
const kinds = {};
let prev = null, runs = 0, runLen = [], cur = 0;
for (const m of msgs) {
  const isA = m.media && m.media.className === 'MessageMediaDocument' && audioRow(m);
  if (isA) { const k = prev ? prev : 'нет'; kinds[k] = (kinds[k] || 0) + 1; cur++; }
  else {
    if (cur) { runs++; runLen.push(cur); cur = 0; }
    prev = m.media && m.media.className === 'MessageMediaPhoto' ? (m.message ? 'фото с подписью' : 'фото без подписи') : m.media ? 'другое медиа' : 'текст';
  }
}
runLen.sort((a, b) => a - b);
say('что стоит перед треками: ' + JSON.stringify(kinds) + '; серий треков подряд ' + runs + ', медиана длины ' + (runLen[Math.floor(runLen.length / 2)] || 0));
const audCap = rows.filter(({ m }) => m.message).length;
const audCapDash = rows.filter(({ m }) => /^.+?\s+[-–—]\s+.+$/.test((m.message || '').split('\n')[0])).length;
const audTags = rows.filter(({ m }) => /#[\p{L}\p{N}_]+/u.test(m.message || '')).length;
say('подписи у самих треков: ' + audCap + ', из них «А - Б» в первой строке ' + audCapDash + ', с хэштегами ' + audTags);
const grouped = rows.filter(({ m }) => m.groupedId).length;
say('треков в медиагруппах (альбомом одним постом): ' + grouped);
// альбомный тег внутри файла недоступен через API — но у треков подряд обычно один исполнитель?
let same = 0, pairs = 0;
for (let i = 1; i < rows.length; i++) if (rows[i].m.id - rows[i - 1].m.id <= 2) { pairs++; if (A_(rows[i].r[1]) === A_(rows[i - 1].r[1])) same++; }
say('соседние треки того же исполнителя: ' + pct(same, pairs));
await client.disconnect();
process.exit(0);
