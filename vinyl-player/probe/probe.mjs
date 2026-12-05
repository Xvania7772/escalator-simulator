// Разведка канала-кандидата для плеера (запускается .github/workflows/probe.yml, копируется в папку индексатора).
// Пишет в публичный лог ТОЛЬКО числа: сколько постов какого типа, размеры, качество FLAC — без названий.
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { parseKey } from './index.mjs';

const CH = process.env.PROBE_CHANNEL || 'musicbox161';
const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(m);
const q = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mb = (b) => (b / 1048576).toFixed(1) + ' МБ';

const key = parseKey(process.env.TG_INDEXER);
const ss = new StringSession(key.session);
ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
const client = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 300, deviceModel: 'Vinyl · индексатор', systemVersion: 'GitHub Actions', appVersion: '1.0' });
client.setLogLevel('error');
await client.connect();
if (!(await client.checkAuthorization())) throw new Error('ключ не работает');

const chan = await client.getEntity(CH);
const full = await client.invoke(new Api.channels.GetFullChannel({ channel: chan }));
say('канал: подписчиков ' + full.fullChat.participantsCount + ', запрет пересылки/сохранения (noforwards): ' + !!chan.noforwards + ', ограничен: ' + !!chan.restricted + ', твинк подписан: ' + !chan.left);

const kinds = {}, exts = {}, mimes = {}, years = {};
const size = {}, durs = [], kbps = [];
let perf = 0, title = 0, both = 0, thumbs = 0, grouped = 0, caps = 0, capHi = 0, capTags = 0, total = 0, maxId = 0, minId = 1e9;
const audioIds = [];
let offsetId = 0;
for (;;) {
  const ms = await client.getMessages(chan, { limit: 100, offsetId });
  if (!ms.length) break;
  for (const m of ms) {
    if (!m || m.className !== 'Message') continue;
    total++; maxId = Math.max(maxId, m.id); minId = Math.min(minId, m.id);
    const y = new Date(m.date * 1000).getUTCFullYear(); years[y] = (years[y] || 0) + 1;
    if (m.groupedId) grouped++;
    if (m.message) { caps++; if (/24\s*[-/]?\s*bit|24\/\d|\d{2,3}(?:[.,]\d)?\s*khz|hi-?res/i.test(m.message)) capHi++; if (/#[\p{L}\p{N}_]+/u.test(m.message)) capTags++; }
    const d = m.media && m.media.document;
    let k;
    if (d) {
      const at = d.attributes || [];
      const aud = at.find((a) => a.className === 'DocumentAttributeAudio');
      const fn = at.find((a) => a.className === 'DocumentAttributeFilename');
      const ext = fn && /\.([a-z0-9]{1,5})$/i.exec(fn.fileName || '') ? /\.([a-z0-9]{1,5})$/i.exec(fn.fileName)[1].toLowerCase() : '-';
      exts[ext] = (exts[ext] || 0) + 1; mimes[d.mimeType] = (mimes[d.mimeType] || 0) + 1;
      k = aud && !aud.voice ? 'аудио' : /^(zip|rar|7z|tar|gz)$/.test(ext) ? 'архив' : 'документ';
      (size[k] = size[k] || []).push(Number(d.size));
      if (k === 'аудио') {
        if (aud.performer) perf++; if (aud.title) title++; if (aud.performer && aud.title) both++;
        if ((d.thumbs || []).length) thumbs++;
        if (aud.duration) { durs.push(aud.duration); kbps.push(Number(d.size) * 8 / aud.duration / 1000); }
        audioIds.push(m.id);
      }
    } else if (m.media && m.media.className === 'MessageMediaPhoto') k = 'фото';
    else if (m.media) k = m.media.className;
    else k = 'текст';
    kinds[k] = (kinds[k] || 0) + 1;
  }
  offsetId = ms[ms.length - 1].id;
  await sleep(700);
}
say('постов: ' + total + ' (id ' + minId + '…' + maxId + ')');
say('по годам: ' + JSON.stringify(years));
say('типы: ' + JSON.stringify(kinds));
say('расширения: ' + JSON.stringify(exts));
say('mime: ' + JSON.stringify(mimes));
for (const [k, v] of Object.entries(size)) say('размер «' + k + '»: медиана ' + mb(q(v, 0.5)) + ', 90% ' + mb(q(v, 0.9)) + ', макс ' + mb(q(v, 1)) + ', всего ' + (v.reduce((a, b) => a + b, 0) / 1073741824).toFixed(0) + ' ГБ');
const na = kinds['аудио'] || 0;
if (na) {
  say('аудио: с исполнителем ' + perf + ', с названием ' + title + ', с обоими ' + both + ', с обложкой внутри ' + thumbs + ' из ' + na);
  say('длительность: медиана ' + Math.round(q(durs, 0.5)) + ' с; битрейт: медиана ' + Math.round(q(kbps, 0.5)) + ' кбит/с, 10% ' + Math.round(q(kbps, 0.1)) + ', 90% ' + Math.round(q(kbps, 0.9)));
}
say('подписи: ' + caps + ', с упоминанием hi-res/24bit/kHz: ' + capHi + ', с хэштегами: ' + capTags + '; постов в группах (альбомах): ' + grouped);

// проверка скачивания и формата: начало ~40 файлов по всему каналу
const pick = [];
for (let i = 0; i < 40 && audioIds.length; i++) pick.push(audioIds[Math.floor((i / 40) * audioIds.length)]);
const fmt = {}; let okDl = 0; const errs = {};
for (const id of [...new Set(pick)]) {
  try {
    const [m] = await client.getMessages(chan, { ids: [id] });
    const d = m.media.document;
    const loc = new Api.InputDocumentFileLocation({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference, thumbSize: '' });
    const r = await client.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(0), limit: 65536, precise: false }), d.dcId);
    const b = Buffer.from(r.bytes); okDl++;
    let f = '?';
    if (b.slice(0, 4).toString('latin1') === 'fLaC') {
      // STREAMINFO: частота 20 бит, каналы 3, бит 5 — с байта 18
      const sr = (b[18] << 12) | (b[19] << 4) | (b[20] >> 4); const bps = (((b[20] & 1) << 4) | (b[21] >> 4)) + 1;
      f = 'FLAC ' + bps + '/' + (sr / 1000);
    } else if (b.slice(0, 4).toString('latin1') === 'RIFF') f = 'WAV';
    else if (b.slice(0, 3).toString('latin1') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) f = 'MP3/ID3';
    else if (b.slice(4, 8).toString('latin1') === 'ftyp') f = 'M4A';
    else if (b.slice(0, 4).toString('latin1') === 'DSD ') f = 'DSF';
    fmt[f] = (fmt[f] || 0) + 1;
  } catch (e) { const k = (e.errorMessage || e.message || '').slice(0, 40); errs[k] = (errs[k] || 0) + 1; }
  await sleep(800);
}
say('скачивание начала файла: удалось ' + okDl + ' из ' + new Set(pick).size + (Object.keys(errs).length ? ', ошибки ' + JSON.stringify(errs) : ''));
say('формат (бит/кГц): ' + JSON.stringify(fmt));
await client.disconnect();
process.exit(0);
