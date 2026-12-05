// Разведка №3: чат обсуждений clubfanlossless — что админы выкладывают в ответ на просьбы
// (архивы, аудио, пересылки), сколько этого нет в каталогах, что лежит внутри архивов.
// Только чтение. В публичный лог — только числа (и названия каналов-источников пересылок).
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { parseKey, audioRow, decode, norm } from './index.mjs';

const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
const T0 = Date.now();
const SCAN_MS = 40 * 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(m);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0) + '%';
const MB = (b) => Math.round(b / 1048576);
const sh = (c) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).toString(); } catch (e) { return 'ERR ' + ((e.stderr || '') + (e.stdout || '')).toString(); } };

const key = parseKey(process.env.TG_INDEXER);
const ss = new StringSession(key.session);
ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
const client = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 300, deviceModel: 'Vinyl · индексатор', systemVersion: 'GitHub Actions', appVersion: '1.0' });
client.setLogLevel('error');
await client.connect();

// ---------- каталоги clubfanlossless и musicbox161 ----------
let svc = null;
for await (const d of client.iterDialogs({})) if (d.isChannel && d.title === 'Vinyl · каталог') { svc = d.entity; break; }
const files = {};
for (const m of await client.getMessages(svc, { limit: 100 })) {
  if (!m || !m.media || !m.message) continue;
  let meta; try { meta = JSON.parse(m.message); } catch (e) { continue; }
  if (meta.kind && !files[meta.kind]) files[meta.kind] = m;
}
const A_ = (s) => norm(s).replace(/^the /, '');
const albumKey = (a, t) => A_(a) + '|' + norm((t || '').replace(/[([][^)\]]*[)\]]/g, ' '));
const parseName = (s) => { const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec((s || '').trim()); return m ? [m[1], m[2]] : null; };
const cat = { c: { al: new Set(), art: new Set(), at: new Set() }, m: { al: new Set(), art: new Set(), at: new Set() } };
for (const [src, pre] of [['c', ''], ['m', 'm:']]) {
  let nA = 0, nP = 0;
  for (const k of ['base', 'delta']) {
    if (!files[pre + k]) continue;
    const idx = decode(await client.downloadMedia(files[pre + k], {}));
    for (const r of idx.A) { cat[src].art.add(A_(r[1])); cat[src].at.add(A_(r[1]) + '|' + norm(r[2])); nA++; }
    for (const p of idx.P) { const x = parseName(p[1].split('\n')[0].replace(/#[\p{L}\p{N}_]+/gu, '')); if (x) { cat[src].al.add(albumKey(x[0], x[1])); nP++; } }
  }
  say('каталог ' + src + ': треков ' + nA + ', альбомов с подписью «А - Б» ' + nP);
}
const inCat = (a, t) => (cat.c.al.has(albumKey(a, t)) ? 'c' : cat.m.al.has(albumKey(a, t)) ? 'm' : cat.c.art.has(A_(a)) || cat.m.art.has(A_(a)) ? 'art' : 'new');

// ---------- чат ----------
const chanE = await client.getEntity('clubfanlossless');
const full = await client.invoke(new Api.channels.GetFullChannel({ channel: chanE }));
const linkedId = full.fullChat.linkedChatId ? String(full.fullChat.linkedChatId) : '';
const chat = (full.chats || []).find((c) => String(c.id) === linkedId);
say('чат обсуждений: ' + (chat ? 'найден' : 'НЕТ') + (chat ? ', участников ' + (chat.participantsCount || '?') + ', твинк ' + (chat.left ? 'НЕ в чате' : 'в чате') + ', публичный: ' + (chat.username ? 'да' : 'нет') : ''));
if (!chat) process.exit(0);
const chanId = String(chanE.id);
let admins = new Set();
try {
  const r = await client.invoke(new Api.channels.GetParticipants({ channel: chat, filter: new Api.ChannelParticipantsAdmins(), offset: 0, limit: 100, hash: BigInt(0) }));
  admins = new Set((r.participants || []).map((p) => String(p.userId)));
} catch (e) { say('админы: ' + (e.errorMessage || e.message)); }
say('админов: ' + admins.size);

const S = { msgs: 0, text: 0, photo: 0, svc: 0, autoFwd: 0, fwdCh: new Map(), audio: { n: 0, admin: 0, fwd: 0, direct: 0, inC: 0, inM: 0, uniq: 0, newArt: 0 }, arch: [], otherDoc: new Map(), years: {}, first: 0, last: 0 };
const chTitle = new Map();
let off = 0, pages = 0;
const audioUniqBySrc = new Map();
for (;;) {
  if (Date.now() - T0 > SCAN_MS) { say('история: остановился по времени'); break; }
  let r;
  try { r = await client.invoke(new Api.messages.GetHistory({ peer: chat, offsetId: off, offsetDate: 0, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0) })); }
  catch (e) { const m = e.errorMessage || e.message; const fw = /FLOOD_WAIT_(\d+)/.exec(m); if (fw) { await sleep((+fw[1] + 1) * 1000); continue; } say('история: ' + m); break; }
  if (!r.messages || !r.messages.length) break;
  for (const c of r.chats || []) if (c.className === 'Channel') chTitle.set(String(c.id), (c.title || '') + (c.username ? ' (@' + c.username + ')' : ''));
  off = Math.min(...r.messages.map((m) => m.id));
  pages++;
  for (const m of r.messages) {
    if (m.className !== 'Message') { S.svc++; continue; }
    S.msgs++;
    S.last = Math.max(S.last, m.date); S.first = S.first ? Math.min(S.first, m.date) : m.date;
    const fwdCh = m.fwdFrom && m.fwdFrom.fromId && m.fwdFrom.fromId.className === 'PeerChannel' ? String(m.fwdFrom.fromId.channelId) : '';
    if (fwdCh === chanId) { S.autoFwd++; continue; } // копии постов самого канала — они уже в каталоге
    if (fwdCh) S.fwdCh.set(fwdCh, (S.fwdCh.get(fwdCh) || 0) + 1);
    const from = m.fromId && m.fromId.userId ? String(m.fromId.userId) : '';
    if (!m.media) { S.text++; continue; }
    if (m.media.className === 'MessageMediaPhoto') { S.photo++; continue; }
    if (m.media.className !== 'MessageMediaDocument' || !m.media.document) continue;
    const doc = m.media.document;
    const fn = ((doc.attributes || []).find((a) => a.className === 'DocumentAttributeFilename') || {}).fileName || '';
    const ext = (/\.([a-z0-9]+)$/i.exec(fn) || [, ''])[1].toLowerCase();
    const row = audioRow(m);
    if (row && !['rar', 'zip', '7z'].includes(ext)) {
      const A = S.audio; A.n++; if (admins.has(from)) A.admin++; if (fwdCh) A.fwd++; else A.direct++;
      const at = A_(row[1]) + '|' + norm(row[2]);
      if (cat.c.at.has(at)) A.inC++; else if (cat.m.at.has(at)) A.inM++; else { A.uniq++; if (!cat.c.art.has(A_(row[1])) && !cat.m.art.has(A_(row[1]))) A.newArt++; const k = fwdCh || (admins.has(from) ? 'admin' : 'user'); audioUniqBySrc.set(k, (audioUniqBySrc.get(k) || 0) + 1); }
      continue;
    }
    if (['rar', 'zip', '7z'].includes(ext)) {
      const y = new Date(m.date * 1000).getUTCFullYear(); S.years[y] = (S.years[y] || 0) + 1;
      S.arch.push({ m, fn, ext, size: Number(doc.size || 0), admin: admins.has(from), reply: !!(m.replyTo && m.replyTo.replyToMsgId), part: /\.part\d+\.rar$|\.r\d\d$|\.z\d\d$|\.\d{3}$/i.test(fn) });
      continue;
    }
    S.otherDoc.set(ext || '?', (S.otherDoc.get(ext || '?') || 0) + 1);
  }
  if (pages % 200 === 0) say('… страниц ' + pages + ', сообщений ' + S.msgs + ', архивов ' + S.arch.length + ' (' + Math.round((Date.now() - T0) / 60000) + ' мин)');
  await sleep(1000); // аккаунт общий с плеером семьи — не чаще запроса в секунду, как проверка удалённых
}
const d = (t) => new Date(t * 1000).toISOString().slice(0, 10);
say('сообщений ' + S.msgs + ' (служебных ' + S.svc + '), с ' + d(S.first) + ' по ' + d(S.last) + ', страниц ' + pages);
say('копии постов канала: ' + S.autoFwd + ', текст: ' + S.text + ', фото: ' + S.photo);
say('пересылки из других каналов: ' + [...S.fwdCh.values()].reduce((a, b) => a + b, 0) + '; главные источники:');
for (const [id, n] of [...S.fwdCh.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) say('   ' + n + ' — ' + (chTitle.get(id) || 'канал ' + id) + (audioUniqBySrc.get(id) ? ', уникальных треков ' + audioUniqBySrc.get(id) : ''));
const A = S.audio;
say('аудио (кроме копий канала): ' + A.n + ' — от админов ' + A.admin + ', пересланных ' + A.fwd + ', прямых ' + A.direct + '; есть в clubfanlossless ' + A.inC + ', в musicbox ' + A.inM + ', новых ' + A.uniq + ' (у новых исполнителей ' + A.newArt + '); новые прямые: от админов ' + (audioUniqBySrc.get('admin') || 0) + ', от участников ' + (audioUniqBySrc.get('user') || 0));
say('прочие файлы: ' + JSON.stringify(Object.fromEntries([...S.otherDoc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12))));
const ar = S.arch;
say('архивов: ' + ar.length + ' (rar ' + ar.filter((x) => x.ext === 'rar').length + ', zip ' + ar.filter((x) => x.ext === 'zip').length + ', 7z ' + ar.filter((x) => x.ext === '7z').length + '), от админов ' + ar.filter((x) => x.admin).length + ', ответом на сообщение ' + ar.filter((x) => x.reply).length + ', многотомных частей ' + ar.filter((x) => x.part).length);
say('архивы по годам: ' + JSON.stringify(S.years) + '; за последние 30 дней: ' + ar.filter((x) => x.m.date > Date.now() / 1000 - 30 * 86400).length);
const sz = ar.map((x) => x.size).sort((a, b) => a - b);
if (sz.length) say('размер архивов, МБ: медиана ' + MB(sz[sz.length >> 1]) + ', 90% ' + MB(sz[Math.floor(sz.length * 0.9)]) + ', макс ' + MB(sz[sz.length - 1]) + ', всего ' + Math.round(sz.reduce((a, b) => a + b, 0) / 1073741824) + ' ГБ');
let named = 0; const ov = { c: 0, m: 0, art: 0, new: 0 };
for (const x of ar) { if (x.part) continue; const p = parseName(x.fn.replace(/\.(rar|zip|7z)$/i, '')); if (!p) continue; named++; ov[inCat(p[0], p[1])]++; }
say('архивы с именем «Исполнитель - Альбом»: ' + named + '; альбом уже в clubfanlossless ' + ov.c + ', в musicbox ' + ov.m + ', нового альбома известного исполнителя ' + ov.art + ', совсем новый исполнитель ' + ov.new);

// ---------- что внутри архивов: несколько штук на пробу ----------
const pickS = ar.filter((x) => !x.part && x.size < 470 * 1048576 && x.size > 5 * 1048576).sort((a, b) => b.m.id - a.m.id);
const sample = [];
for (const x of pickS) { if (sample.length >= 6) break; if (!sample.some((s) => Math.abs(s.size - x.size) < 20 * 1048576)) sample.push(x); }
say('пробных архивов: ' + sample.length);
fs.mkdirSync('/tmp/a', { recursive: true });
for (const [i, x] of sample.entries()) {
  if (Date.now() - T0 > 75 * 60000) { say('пробы: остановился по времени'); break; }
  const f = '/tmp/a/' + i + '.' + x.ext, dir = '/tmp/a/x' + i;
  const t0 = Date.now();
  let buf;
  try { buf = await client.downloadMedia(x.m, {}); } catch (e) { say('#' + i + ': не скачался (' + (e.errorMessage || e.message) + ')'); continue; }
  fs.writeFileSync(f, buf); buf = null;
  const sec = (Date.now() - t0) / 1000;
  const list = x.ext === 'rar' ? sh('unrar lb -p- "' + f + '"') : sh('7z l -ba -p- "' + f + '"');
  const enc = /password|encrypted|Wrong password|Can not open encrypted/i.test(list);
  fs.mkdirSync(dir, { recursive: true });
  const out = x.ext === 'rar' ? sh('unrar x -p- -o+ -inul "' + f + '" "' + dir + '/"') : sh('7z x -p- -y -o"' + dir + '" "' + f + '"');
  const all = sh('find "' + dir + '" -type f').split('\n').filter(Boolean);
  const exts = {}; for (const p of all) { const e = (/\.([a-z0-9]+)$/i.exec(p) || [, '?'])[1].toLowerCase(); exts[e] = (exts[e] || 0) + 1; }
  const flacs = all.filter((p) => /\.flac$/i.test(p));
  let tagged = 0, pic = 0, big = 0, rates = {};
  for (const p of flacs) {
    const t = sh('metaflac --show-tag=ARTIST --show-tag=TITLE --show-sample-rate --show-bps "' + p + '"');
    if (/ARTIST=/i.test(t) && /TITLE=/i.test(t)) tagged++;
    const ln = t.trim().split('\n'); const sr = ln.filter((l) => /^\d+$/.test(l)); if (sr.length >= 2) { const k = sr[1] + '/' + sr[0]; rates[k] = (rates[k] || 0) + 1; }
    if (/PICTURE/.test(sh('metaflac --list --block-type=PICTURE "' + p + '" | head -3'))) pic++;
    if (fs.statSync(p).size > 400 * 1048576) big++;
  }
  const image = flacs.length === 1 && exts.cue;
  say('#' + i + ': ' + x.ext + ' ' + MB(x.size) + ' МБ, скачан за ' + Math.round(sec) + ' с (' + (MB(x.size) / Math.max(1, sec)).toFixed(1) + ' МБ/с), ответ админа: ' + (x.admin ? 'да' : 'нет') + ', пароль: ' + (enc ? 'ДА' : 'нет') + (/^ERR/.test(out) && !all.length ? ', НЕ распаковался' : '') +
    '; внутри ' + JSON.stringify(exts) + '; FLAC ' + flacs.length + ', с тегами ' + tagged + ', с обложкой ' + pic + ', форматы ' + JSON.stringify(rates) + (image ? ', ОБРАЗ+CUE' : '') + (big ? ', больше 400 МБ: ' + big : ''));
  sh('rm -rf "' + dir + '" "' + f + '"');
}
say('готово за ' + Math.round((Date.now() - T0) / 60000) + ' мин');
await client.disconnect();
process.exit(0);
