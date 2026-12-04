// Реальный бэкенд: MTProto через GramJS, вход под твинком
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions';
import { store, log, sleep, withTimeout } from './util.js';

const GROUP_ID = '-1004332714902';
const CHANNEL = 'clubfanlossless';
let client = null;
const peers = {};

// Код приглашения = api_id и api_hash одной строкой (чтобы родственникам не вводить их руками)
export function inviteCode() {
  const raw = 'v1:' + store.get('api_id') + ':' + store.get('api_hash');
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function parseInvite(code) {
  try {
    const raw = atob(code.trim().replace(/^inv_/, '').replace(/-/g, '+').replace(/_/g, '/'));
    const m = /^v1:(\d+):([0-9a-f]{32})$/i.exec(raw);
    return m ? { apiId: parseInt(m[1], 10), apiHash: m[2] } : null;
  } catch (e) { return null; }
}

// ui: { ask(title, hint, secret), choose(title, hint, options) -> value, showQr(url, hint), hideQr() }
export async function init(ui, startParam) {
  let apiId = parseInt(store.get('api_id') || '', 10);
  let apiHash = store.get('api_hash') || '';
  const fromLink = startParam && parseInvite(startParam);
  if ((!apiId || !apiHash) && fromLink) { apiId = fromLink.apiId; apiHash = fromLink.apiHash; log('код приглашения из ссылки'); }
  while (!apiId || !apiHash) {
    const v = await ui.ask('Вход', 'Вставьте код приглашения (его можно скопировать в ⚙ у того, кто уже вошёл) — или api_id с my.telegram.org');
    const inv = parseInvite(v);
    if (inv) { apiId = inv.apiId; apiHash = inv.apiHash; break; }
    if (/^\d+$/.test(v)) { apiId = parseInt(v, 10); apiHash = await ui.ask('api_hash', 'Длинная строка с my.telegram.org', true); }
  }
  store.set('api_id', String(apiId));
  store.set('api_hash', apiHash);
  client = new TelegramClient(new StringSession(store.get('tg_session') || ''), apiId, apiHash, {
    connectionRetries: 10, useWSS: true, floodSleepThreshold: 3, autoReconnect: true,
  });
  client.setLogLevel('error');
  log('подключаюсь к Telegram…');
  let method = null;
  await client.start({
    phoneNumber: async () => {
      if (!method) method = await ui.choose('Вход в общий аккаунт', 'Музыка берётся через общий аккаунт (твинк). Войти один раз на этом телефоне:', [
        ['qr', 'По QR-коду — отсканировать с телефона, где открыт твинк'],
        ['phone', 'По номеру — код придёт в Telegram твинка'],
      ]);
      if (method === 'qr') { const e = new Error('qr'); e.errorMessage = 'RESTART_AUTH_WITH_QR'; throw e; }
      return ui.ask('Номер телефона', 'Номер твинка в формате +7…');
    },
    qrCode: async ({ token }) => {
      const b64 = btoa(String.fromCharCode(...token)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      ui.showQr('tg://login?token=' + b64,
        'На телефоне с твинком: Telegram → Настройки → Устройства → «Подключить устройство» и наведите камеру на этот код. Код обновляется каждые 30 секунд.');
    },
    phoneCode: () => ui.ask('Код', 'Код пришёл в Telegram твинка'),
    password: () => { ui.hideQr(); return ui.ask('Пароль', 'Пароль двухэтапной защиты твинка', true); },
    onError: (e) => { log('вход: ' + (e.errorMessage || e.message)); return false; },
  });
  ui.hideQr();
  store.set('tg_session', client.session.save());
  const me = await client.getMe();
  log('вошли как ' + (me.firstName || '') + ' (id ' + me.id + ')');
}

// Кто создатель группы «Моя музыка» — его «Любимое» из темы группы считается лайками только для него
export async function groupCreatorId() {
  if (!peers.g) return null;
  try {
    const r = await client.invoke(new Api.channels.GetParticipants({
      channel: peers.g, filter: new Api.ChannelParticipantsAdmins(), offset: 0, limit: 50, hash: BigInt(0),
    }));
    const c = (r.participants || []).find((x) => x.className === 'ChannelParticipantCreator');
    return c ? String(c.userId) : null;
  } catch (e) { log('создатель группы: ' + (e.errorMessage || e.message)); return null; }
}

export async function resolve() {
  try { peers.c = await client.getEntity(CHANNEL); } catch (e) { log('канал не найден: ' + e.message); }
  try {
    for (const d of await client.getDialogs({ limit: 300 })) {
      if (String(d.id) === GROUP_ID) { peers.g = d.entity; break; }
    }
  } catch (e) { log('диалоги: ' + e.message); }
  log('канал: ' + (peers.c ? 'есть' : 'НЕТ') + ', группа: ' + (peers.g ? 'есть' : 'НЕТ'));
  return { g: !!peers.g, c: !!peers.c };
}

export function connected() { return !!(client && client.connected); }

export async function topics() {
  if (!peers.g) return [];
  try {
    const r = await client.invoke(new Api.channels.GetForumTopics({
      channel: peers.g, offsetDate: 0, offsetId: 0, offsetTopic: 0, limit: 100,
    }));
    return (r.topics || []).filter((t) => t.title).map((t) => ({ id: t.id, title: t.title }));
  } catch (e) { log('темы: ' + (e.errorMessage || e.message)); return []; }
}

function topicOf(m) {
  const r = m.replyTo;
  if (!r) return 0;
  return r.replyToTopId || (r.forumTopic ? r.replyToMsgId : 0) || 0;
}

function audioRec(m) {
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
  return {
    id: m.id, a: a || 'Неизвестный исполнитель', t: t || 'Без названия',
    d: (aud && aud.duration) || 0, s: Number(doc.size || 0), tp: topicOf(m),
    th: !!(doc.thumbs && doc.thumbs.some((x) => x.className === 'PhotoSize' || x.className === 'PhotoSizeProgressive')),
    dt: m.date || 0,
  };
}
function photoRec(m) {
  if (!m.message) return null;
  return { id: m.id, cap: m.message, tp: topicOf(m) };
}

// Одна страница поиска. kind: 'audio' | 'photo'. Возвращает {recs, ids, count}
export async function searchPage(src, kind, { q = '', offsetId = 0, minId = 0, limit = 100 } = {}) {
  const peer = peers[src];
  if (!peer) return { recs: [], ids: [], count: 0 };
  const res = await client.invoke(new Api.messages.Search({
    peer, q,
    filter: kind === 'audio' ? new Api.InputMessagesFilterMusic() : new Api.InputMessagesFilterPhotos(),
    minDate: 0, maxDate: 0, offsetId, addOffset: 0, limit, maxId: 0, minId, hash: BigInt(0),
  }));
  const msgs = res.messages || [];
  const conv = kind === 'audio' ? audioRec : photoRec;
  return {
    recs: msgs.map(conv).filter(Boolean),
    ids: msgs.map((m) => m.id),
    count: res.count != null ? res.count : msgs.length,
  };
}

// Страница истории: все сообщения подряд (обложки и треки вместе), от новых к старым
export async function historyPage(src, { offsetId = 0, minId = 0, limit = 100 } = {}) {
  const peer = peers[src];
  if (!peer) return { audio: [], photo: [], ids: [], count: 0 };
  const res = await client.invoke(new Api.messages.GetHistory({
    peer, offsetId, offsetDate: 0, addOffset: 0, limit, maxId: 0, minId, hash: BigInt(0),
  }));
  const msgs = (res.messages || []).filter((m) => m.className === 'Message');
  const audio = [], photo = [];
  for (const m of msgs) {
    if (!m.media) continue;
    if (m.media.className === 'MessageMediaPhoto') { const r = photoRec(m); if (r) photo.push(r); }
    else if (m.media.className === 'MessageMediaDocument') { const r = audioRec(m); if (r) audio.push(r); }
  }
  return { audio, photo, ids: (res.messages || []).map((m) => m.id), count: res.count != null ? res.count : msgs.length };
}

// Сообщения запрашиваются пачками: много обложек на экране = один запрос, а не десятки
const pend = { g: new Map(), c: new Map() };
let flushT = null;
function getMsg(src, id) {
  return new Promise((res, rej) => {
    const m = pend[src];
    (m.get(id) || m.set(id, []).get(id)).push({ res, rej });
    if (!flushT) flushT = setTimeout(flush, 25);
  });
}
async function flush() {
  flushT = null;
  for (const src of ['g', 'c']) {
    const m = pend[src];
    while (m.size) {
      const ids = [...m.keys()].slice(0, 100);
      const ws = ids.map((i) => [i, m.get(i)]);
      ids.forEach((i) => m.delete(i));
      try {
        const r = await withTimeout(client.getMessages(peers[src], { ids }), 15000, 'сообщения');
        const by = new Map();
        for (const x of r || []) if (x && x.id) by.set(x.id, x);
        for (const [i, arr] of ws) {
          const x = by.get(i);
          arr.forEach((w) => (x && x.media ? w.res(x) : w.rej(new Error('сообщение ' + i + ' не найдено'))));
        }
      } catch (e) { ws.forEach(([, arr]) => arr.forEach((w) => w.rej(e))); }
    }
  }
}

const CHUNK = 512 * 1024;
async function getPart(loc, dcId, offset, limit) {
  let attempt = 0;
  for (;;) {
    try {
      const r = await withTimeout(client.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(offset), limit, precise: false, cdnSupported: false }), dcId), 20000, 'кусок файла');
      if (!r.bytes) throw new Error('CDN-редирект не поддерживается');
      return r.bytes;
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      if (++attempt > 6) throw e;
      const fw = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      const wait = fw ? (parseInt(fw[1], 10) + 1) * 1000 : 600 * attempt;
      log('повтор куска @' + offset + ': ' + m);
      await sleep(wait);
    }
  }
}

export async function download(src, id, onProgress, ctl, threads = 8) {
  const t0 = performance.now();
  let m;
  for (let a = 1; ; a++) {
    try { m = await getMsg(src, id); break; }
    catch (e) { if (a >= 3 || ctl.cancelled) throw e; log('трек: ' + (e.errorMessage || e.message) + ', повтор'); await sleep(1000 * a); }
  }
  const tm = performance.now() - t0;
  if (tm > 2000) log('трек: сообщение получено за ' + (tm / 1000).toFixed(1) + ' с');
  const doc = m.media.document;
  const size = Number(doc.size);
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  const out = new Uint8Array(size);
  const parts = Math.ceil(size / CHUNK);
  let next = 0, bytes = 0, contig = 0, prefixSent = false;
  const got = new Uint8Array(parts);
  async function worker() {
    while (!ctl.cancelled) {
      const i = next++;
      if (i >= parts) return;
      const b = await getPart(loc, doc.dcId, i * CHUNK, CHUNK);
      if (ctl.cancelled) return;
      out.set(b, i * CHUNK);
      got[i] = 1;
      while (contig < parts && got[contig]) contig++;
      bytes += b.length;
      onProgress(bytes, size);
      // начало файла скачано подряд — можно начинать играть, не дожидаясь конца
      if (ctl.onPrefix && !prefixSent && contig < parts && contig * CHUNK >= (ctl.prefixBytes || 2097152)) {
        prefixSent = true;
        ctl.onPrefix(out.slice(0, contig * CHUNK), doc.mimeType || 'audio/flac');
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(32, threads)) }, worker));
  if (ctl.cancelled) throw new Error('отменено');
  return { bytes: out, mime: doc.mimeType || 'audio/flac' };
}

function pickSize(sizes) {
  const ok = (sizes || []).filter((s) => s.className === 'PhotoSize' || s.className === 'PhotoSizeProgressive');
  for (const t of ['m', 'x', 'y', 's']) { const s = ok.find((z) => z.type === t); if (s) return s; }
  return ok[ok.length - 1];
}

// Обложка: kind 'photo' (пост-обложка альбома) или 'doc' (миниатюра внутри аудиофайла)
export async function cover(src, id, kind) {
  const m = await getMsg(src, id);
  let loc, dc, sz;
  if (kind === 'photo') {
    const p = m.media.photo;
    if (!p) return null;
    sz = pickSize(p.sizes);
    if (!sz) return null;
    loc = new Api.InputPhotoFileLocation({ id: p.id, accessHash: p.accessHash, fileReference: p.fileReference, thumbSize: sz.type });
    dc = p.dcId;
  } else {
    const d = m.media.document;
    if (!d) return null;
    sz = pickSize(d.thumbs);
    if (!sz) return null;
    loc = new Api.InputDocumentFileLocation({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference, thumbSize: sz.type });
    dc = d.dcId;
  }
  const b = await getPart(loc, dc, 0, 512 * 1024);
  return new Blob([b], { type: 'image/jpeg' });
}

export function logout() {
  store.del('tg_session'); store.del('api_id'); store.del('api_hash');
}
