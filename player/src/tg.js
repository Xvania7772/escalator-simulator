// Реальный бэкенд: MTProto через GramJS, вход под твинком
import { TelegramClient, Api, errors as TgErr } from 'telegram';
// GramJS превращает и FLOOD_WAIT, и FLOOD_PREMIUM_WAIT в одну ошибку «FLOOD» — а это разные вещи: второе —
// ограничение скорости скачивания у аккаунта без Telegram Premium. Помечаем его, чтобы в логе было видно, какое
try {
  const re = TgErr.rpcErrorRe;
  class PremiumWait extends TgErr.FloodWaitError { constructor(a) { super(a); this.premium = true; } }
  const all = [...re.entries()]; re.clear(); re.set(/FLOOD_PREMIUM_WAIT_(\d+)/, PremiumWait); for (const [k, v] of all) re.set(k, v);
} catch (e) {}
import { floodGate, floodHit, waitTurn, track, yieldToNow, paceSlot, PACE_MIN } from './dlsched.js';
import { StringSession } from 'telegram/sessions';
import { computeCheck } from 'telegram/Password';
import { CTR as TgCTR } from 'telegram/crypto/crypto';
import { IGE as TgIGE } from 'telegram/crypto/IGE';
import { patchCtr, patchIge } from './fastctr.js';
import { attachDc, dropSenders, recentDcs, usedDc } from './dc.js';
import { netWait, netOk, backoff, setLink, noNet } from './net.js';
import { flacLead } from './flachead.js';
import { store, log, sleep, withTimeout, UNAME, isGone, markGone, unGone, tg } from './util.js';
import { allowStore } from './allow.js';
import * as inv from './invite.js';
import { db } from './db.js';

const GROUP_ID = '-1004332714902';
const CHANNEL = 'clubfanlossless';
const CHANNEL_M = 'musicbox161'; // второй канал: его треки приходят только из каталога индексатора
patchCtr(TgCTR); patchIge(TgIGE);
let client = null;
let dcs = null; // ключи дата-центров с файлами (dc.js)
const peers = {};

// musicbox161 (m) и чат обсуждений clubfanlossless (h) нужны, только когда играет их трек или видна обложка.
// Узнаём их при первой надобности и запоминаем (id и ключ доступа — одна строка в localStorage): поиск по имени
// у Telegram строго ограничен, а аккаунт плеера один на всю семью.
const LAZY = {
  m: { name: 'MusicBox', find: () => client.getInputEntity(CHANNEL_M) },
  // чат — тот, что привязан к каналу (у него нет публичного имени)
  h: { name: 'чат канала', find: async () => {
    const full = await client.invoke(new Api.channels.GetFullChannel({ channel: peers.c || await client.getInputEntity(CHANNEL) }));
    const id = full.fullChat.linkedChatId ? String(full.fullChat.linkedChatId) : '';
    const c = (full.chats || []).find((x) => String(x.id) === id);
    if (!c) throw new Error('у канала нет чата обсуждений');
    return new Api.InputPeerChannel({ channelId: c.id, accessHash: c.accessHash });
  } },
  // закрытый канал с распакованными архивами: создан с твинка, ищем среди его диалогов по названию
  a: { name: 'канал архивов', find: async () => {
    for (const d of await withTimeout(client.getDialogs({}), 30000, 'диалоги')) if (d.isChannel && d.title === ARCH_TITLE) return d.inputEntity || await client.getInputEntity(d.entity);
    throw new Error('канал «' + ARCH_TITLE + '» не найден');
  } },
};
const ARCH_TITLE = 'Vinyl · архивы';
// копия каналов (её пересылает vinyl-player/backup): закрытый канал твинка, ищем по названию
const COPY_TITLE = 'Vinyl · копия';
LAZY.b = { name: 'копия каналов', find: async () => {
  for (const d of await withTimeout(client.getDialogs({}), 30000, 'диалоги')) if (d.isChannel && d.title === COPY_TITLE) return d.inputEntity || await client.getInputEntity(d.entity);
  throw new Error('канал «' + COPY_TITLE + '» не найден');
} };
// логи всех плееров семьи: закрытый канал твинка. Нет — создаёт первый плеер, которому есть что отправить
const LOG_TITLE = 'Vinyl · логи';
async function logChannels() {
  const out = [];
  for (const d of await withTimeout(client.getDialogs({}), 30000, 'диалоги')) if (d.isChannel && d.title === LOG_TITLE) out.push(d);
  // создали двое одновременно — пишем в самый старый, читаем из всех
  return out.sort((a, b) => Number(a.id) - Number(b.id));
}
LAZY.l = { name: 'канал логов', find: async () => {
  const have = await logChannels();
  if (have.length) return have[0].inputEntity || await client.getInputEntity(have[0].entity);
  const r = await withTimeout(client.invoke(new Api.channels.CreateChannel({ title: LOG_TITLE, about: 'Логи плееров семьи. Удаляются через 14 дней.', broadcast: true })), 20000, 'канал логов');
  const c = (r.chats || [])[0];
  if (!c) throw new Error('канал логов не создался');
  log('канал логов создан');
  return new Api.InputPeerChannel({ channelId: c.id, accessHash: c.accessHash });
} };
const lazyP = {};
function lazyPeer(src) {
  if (peers[src]) return Promise.resolve(peers[src]);
  if (!lazyP[src]) {
    lazyP[src] = (async () => {
      const saved = /^(\d+):(-?\d+)$/.exec(store.get('peer_' + src) || '');
      if (saved) return new Api.InputPeerChannel({ channelId: BigInt(saved[1]), accessHash: BigInt(saved[2]) });
      const e = await LAZY[src].find();
      if (e.className === 'InputPeerChannel') store.set('peer_' + src, String(e.channelId) + ':' + String(e.accessHash));
      log(LAZY[src].name + ': найден');
      return e;
    })().then((p) => (peers[src] = p), (e) => { lazyP[src] = null; throw e; });
  }
  return lazyP[src];
}
// запомненный ключ не подошёл (другой аккаунт плеера) — узнаем заново
function forgetPeer(src) { store.del('peer_' + src); peers[src] = null; lazyP[src] = null; }

// ---------- семья ----------
// Ссылка для родственника = api_id + api_hash + ОТДЕЛЬНЫЙ вход в твинк (своё устройство в списке сессий твинка).
// Родственник открывает ссылку со своего Telegram — и сразу слушает, без входов и QR.
const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
function packFamily(apiId, apiHash, session, shared = false, kind = 0) {
  const head = Buffer.alloc(21);
  head[0] = kind || (shared ? 3 : 2); head.writeUInt32BE(apiId, 1); Buffer.from(apiHash, 'hex').copy(head, 5);
  return b64u(Buffer.concat([head, Buffer.from(session.slice(1), 'base64')]));
}
export function parseFamily(code) {
  try {
    const c = (code || '').trim().replace(/^.*startapp=/, '').replace(/[^A-Za-z0-9_-].*$/, '');
    if (c.length < 300) return null;
    const b = unb64u(c);
    if (![2, 3, 4, 6].includes(b[0]) || b.length < 280) return null;
    return { apiId: b.readUInt32BE(1), apiHash: b.slice(5, 21).toString('hex'), session: '1' + b.slice(21).toString('base64'), shared: b[0] === 3, key: b[0] === 4, code: c, ...(b[0] === 6 ? { app: (/\.([0-9a-f]{16})\.([01])$/.exec((code || '').trim()) || []).slice(1) } : {}) };
  } catch (e) { return null; }
}
function applyFamily(f) {
  if (f.app) { applyApp(f); return; }
  store.set('fam_via', '1'); // это устройство вошло по ссылке от владельца — значит, оно не владелец
  store.set('fam_pending', f.key ? 'key' : f.shared ? 'shared' : 'own');
  store.set('api_id', String(f.apiId)); store.set('api_hash', f.apiHash); store.set('tg_session', f.session);
  // общий вход из ссылки так и называется; копия входа владельца — именем владельца; личный — по имени человека (см. myDeviceName)
  if (f.key) store.set('tg_dm', KEY_DM); else if (f.shared) store.set('tg_dm', OWNER_DM); else store.del('tg_dm');
}
// Имя этого входа в списке устройств твинка. Telegram берёт его из каждого нового подключения, поэтому плеер
// всегда представляется своим именем. Раньше не представлялся — и все входы превращались в «browser»:
// не понять, кто есть кто, а «Сменить код» не находил общий вход «Vinyl · ссылка».
const OWNER_DM = 'Vinyl · владелец';
function myDeviceName() {
  const s = store.get('tg_dm');
  if (s) return s;
  if (!viaFamily()) return OWNER_DM;
  if (store.get('fam_pending') === 'key') return KEY_DM; // свой вход ещё не создан — работает по общему
  return 'Vinyl · ' + (UNAME || 'семья').slice(0, 30);
}
// Новый вход в твинк: новый клиент просит вход по QR, а acceptor (уже вошедший клиент) сам его подтверждает.
// Если на твинке облачный пароль (2FA), Telegram требует его и для такого входа: askPassword() спрашивает его
// один раз (нигде не сохраняется). Нет пароля — вход не создаётся, а зависшую попытку сразу убираем.
const is2fa = (e) => /SESSION_PASSWORD_NEEDED/.test((e && (e.errorMessage || e.message)) || '');
async function dropPending(acceptor, deviceModel) {
  try {
    const r = await acceptor.invoke(new Api.account.GetAuthorizations());
    for (const a of r.authorizations || []) {
      if (a.passwordPending && a.deviceModel === deviceModel) await acceptor.invoke(new Api.account.ResetAuthorization({ hash: a.hash }));
    }
  } catch (e) {}
}
// Telegram помечает новые входы как «неподтверждённые». Свои входы «Vinyl · …» подтверждаем сразу,
// а «неподтверждённые» НЕ удаляем: раньше чистка в «Семье» убивала свежий ключ индексатора и входы родных.
// Свежий вход (моложе суток) Telegram не пускает управлять другими входами (FRESH_RESET_AUTHORISATION_FORBIDDEN):
// до перезапуска больше не пробуем и не засоряем лог
let freshBlocked = false;
async function confirmLogins(acceptor, deviceModel) {
  if (freshBlocked) return;
  try {
    const r = await acceptor.invoke(new Api.account.GetAuthorizations());
    for (const a of r.authorizations || []) {
      if (!a.unconfirmed || a.passwordPending || !/^Vinyl · /.test(a.deviceModel || '')) continue;
      if (deviceModel && a.deviceModel !== deviceModel) continue;
      try { await acceptor.invoke(new Api.account.ChangeAuthorizationSettings({ hash: a.hash, confirmed: true })); log('вход «' + a.deviceModel + '» подтверждён'); }
      catch (e) {
        const m = e.errorMessage || e.message || '';
        if (/FRESH_RESET/.test(m)) { freshBlocked = true; log('подтвердить входы этот вход сможет через сутки после создания — Telegram так требует'); return; }
        log('подтвердить вход: ' + m);
      }
    }
  } catch (e) {}
}
// onKey(сессия) — ключ нового входа, как только он появился (до подтверждения): если плеер закроют посреди
// создания, при следующем запуске берём этот же вход, а не заводим второй такой же («маруська» дважды)
async function newLoginVia(acceptor, name, askPassword, onKey) {
  const apiId = parseInt(store.get('api_id'), 10), apiHash = store.get('api_hash');
  const dm = 'Vinyl · ' + name;
  const c2 = new TelegramClient(new StringSession(''), apiId, apiHash, {
    connectionRetries: 5, useWSS: true, floodSleepThreshold: 3, autoReconnect: true,
    deviceModel: dm, systemVersion: 'Telegram Mini App', appVersion: '1.0',
  });
  c2.setLogLevel('error');
  try {
    await withTimeout(c2.connect(), 20000, 'подключение');
    if (onKey) onKey(c2.session.save());
    const r = await withTimeout(c2.invoke(new Api.auth.ExportLoginToken({ apiId, apiHash, exceptIds: [] })), 20000, 'токен');
    if (!(r instanceof Api.auth.LoginToken)) throw new Error('ответ ' + r.className);
    await withTimeout(acceptor.invoke(new Api.auth.AcceptLoginToken({ token: r.token })), 20000, 'подтверждение');
    let r2;
    try {
      r2 = await withTimeout(c2.invoke(new Api.auth.ExportLoginToken({ apiId, apiHash, exceptIds: [] })), 20000, 'вход');
      if (r2 instanceof Api.auth.LoginTokenMigrateTo) {
        await c2._switchDC(r2.dcId);
        if (onKey) onKey(c2.session.save());
        r2 = await withTimeout(c2.invoke(new Api.auth.ImportLoginToken({ token: r2.token })), 20000, 'вход (DC)');
      }
    } catch (e) {
      if (!is2fa(e)) throw e;
      const pwd = askPassword ? await askPassword() : null;
      if (!pwd) { const er = new Error('у твинка облачный пароль'); er.code = '2FA'; throw er; }
      const info = await c2.invoke(new Api.account.GetPassword());
      r2 = await withTimeout(c2.invoke(new Api.auth.CheckPassword({ password: await computeCheck(info, pwd) })), 20000, 'пароль');
      if (r2 instanceof Api.auth.Authorization) r2 = new Api.auth.LoginTokenSuccess({ authorization: r2 });
    }
    if (!(r2 instanceof Api.auth.LoginTokenSuccess)) throw new Error('вход не подтверждён: ' + r2.className);
    if (!c2.session.save()) throw new Error('пустая сессия');
    await confirmLogins(acceptor, dm);
    return c2;
  } catch (e) {
    try { await c2.disconnect(); } catch (er) {}
    await dropPending(acceptor, dm); // не оставляем «незавершённую попытку входа»
    if (is2fa(e)) e.code = '2FA';
    throw e;
  }
}
// Ссылка для родственника — отдельный вход «Vinyl · имя», его можно отключить отдельно.
// Если отдельный вход не вышел — ссылка с общим входом этого телефона (её не отключить отдельно)
export async function familyLink(name, askPassword) {
  const apiId = parseInt(store.get('api_id'), 10), apiHash = store.get('api_hash');
  try {
    const c2 = await newLoginVia(client, name, askPassword);
    const s = c2.session.save();
    try { await c2.disconnect(); } catch (e) {}
    log('создан вход для «' + name + '»');
    return { code: packFamily(apiId, apiHash, s), shared: false };
  } catch (e) {
    if (e.code === '2FA' && !e.errorMessage) throw new Error('нужен облачный пароль твинка'); // отменили ввод пароля
    log('отдельный вход не создан (' + (e.errorMessage || e.message) + ') — ссылка с общим входом');
    return { code: packFamily(apiId, apiHash, store.get('tg_session'), true), shared: true };
  }
}
// ---------- семейная ссылка (одна на всех, постоянная) ----------
// Владелец один раз создаёт вход «Vinyl · ссылка» и отправляет его ссылкой хоть всем сразу.
// Телефон родственника при первом открытии сам заводит себе свой вход «Vinyl · <имя в Telegram>»
// и дальше работает по нему, а ссылка остаётся рабочей для следующих. Нужен твинк без облачного пароля.
const KEY_DM = 'Vinyl · ссылка';
export async function familyInvite(askPassword) {
  const apiId = parseInt(store.get('api_id'), 10), apiHash = store.get('api_hash');
  const r = await client.invoke(new Api.account.GetAuthorizations());
  const keys = (r.authorizations || []).filter((a) => a.deviceModel === KEY_DM && !a.passwordPending);
  const have = store.get('fam_key');
  if (have && keys.length) return { code: have, short: await shortInvite(have) };
  // ссылка была сделана с другого телефона (её код тут не известен) или отключена — делаем новую.
  // Старые общие входы не отключаем: на них может слушать человек, у которого свой вход не создался.
  // Закрыть старые ссылки — отдельной кнопкой «Сменить код».
  let c2;
  try { c2 = await newLoginVia(client, 'ссылка', askPassword); }
  catch (e) {
    if (e.code === '2FA') throw new Error('на твинке включён облачный пароль. Отключите его: Telegram твинка → Настройки → Конфиденциальность → Облачный пароль');
    throw e;
  }
  const code = packFamily(apiId, apiHash, c2.session.save(), false, 4);
  try { await c2.disconnect(); } catch (e) {}
  store.set('fam_key', code);
  log('семейная ссылка создана');
  return { code, short: await shortInvite(code) };
}
// Короткий код (и ссылка t.me/<бот>?startapp=<код>): длинный код шифруется и лежит на telegra.ph (см. invite.js).
// Не вышло — остаётся длинная ссылка.
async function shortInvite(code) {
  const tag = code.slice(-16);
  const saved = (store.get('fam_short') || '').split(':');
  if (saved[0] && saved[1] === tag) return saved[0];
  try {
    let tok = store.get('tph_tok');
    if (!tok) { tok = await withTimeout(inv.account(), 15000, 'telegra.ph'); store.set('tph_tok', tok); }
    const r = await withTimeout(inv.publish(code, tok), 30000, 'telegra.ph');
    store.set('fam_short', r.code + ':' + tag + ':' + r.path);
    log('короткий код готов');
    return r.code;
  } catch (e) { log('короткий код: ' + (e.errorMessage || e.message)); }
  return null;
}
// ---------- ключ для индексатора (GitHub Actions) ----------
// Отдельный вход «Vinyl · индексатор»: его можно отключить, не трогая остальных. Старый при этом закрываем.
const IDX_DM = 'Vinyl · индексатор';
export async function indexerKey() {
  const apiId = parseInt(store.get('api_id'), 10), apiHash = store.get('api_hash');
  const r = await client.invoke(new Api.account.GetAuthorizations());
  for (const a of r.authorizations || []) if (a.deviceModel === IDX_DM || a.deviceModel === 'Vinyl · индексатор') { try { await client.invoke(new Api.account.ResetAuthorization({ hash: a.hash })); } catch (e) {} }
  const c2 = await newLoginVia(client, 'индексатор', null);
  const code = packFamily(apiId, apiHash, c2.session.save(), false, 5);
  try { await c2.disconnect(); } catch (e) {}
  log('ключ для индексатора создан');
  return code;
}
export async function indexerStatus() {
  const r = await client.invoke(new Api.account.GetAuthorizations());
  const a = (r.authorizations || []).find((x) => x.deviceModel === IDX_DM);
  return a ? { active: a.dateActive, ip: a.country || '' } : null;
}

// «Сменить ссылку»: старая перестаёт открываться, уже подключённые остаются
export async function familyResetLink() {
  const r = await client.invoke(new Api.account.GetAuthorizations());
  for (const a of r.authorizations || []) if (a.deviceModel === KEY_DM) { try { await client.invoke(new Api.account.ResetAuthorization({ hash: a.hash })); } catch (e) {} }
  const sh = (store.get('fam_short') || '').split(':');
  if (sh[2] && store.get('tph_tok')) await inv.wipe(sh[2], store.get('tph_tok'));
  store.del('fam_key'); store.del('fam_short');
}
// Вход, который начали создавать при прошлом запуске, но не успели запомнить: если Telegram его принял — берём его
async function adoptHalfMade(name) {
  const s = store.get('fam_new');
  if (!s) return false;
  const apiId = parseInt(store.get('api_id'), 10), apiHash = store.get('api_hash');
  const dm = 'Vinyl · ' + name;
  const c2 = new TelegramClient(new StringSession(s), apiId, apiHash, {
    connectionRetries: 5, useWSS: true, floodSleepThreshold: 3, autoReconnect: true,
    deviceModel: dm, systemVersion: 'Telegram Mini App', appVersion: '1.0',
  });
  c2.setLogLevel('error');
  let ok = false;
  try { await withTimeout(c2.connect(), 20000, 'подключение'); ok = await withTimeout(c2.isUserAuthorized(), 20000, 'проверка'); } catch (e) {}
  if (!ok) { try { await c2.disconnect(); } catch (e) {} store.del('fam_new'); return false; }
  await confirmLogins(client, dm);
  const old = client;
  client = c2;
  store.set('tg_session', c2.session.save()); store.set('tg_dm', dm);
  store.del('fam_new'); store.del('fam_pending'); store.del('fam_tries'); store.del('fam_try_at');
  log('вход «' + name + '», начатый в прошлый раз, найден — второй не создаю');
  return old;
}
const keepNew = (s) => { if (s) store.set('fam_new', s); };
async function ownLoginFromKey() {
  const tries = parseInt(store.get('fam_tries') || '0', 10);
  // не выходит (например, на твинке облачный пароль) — слушаем по ссылке, а пробуем снова не чаще раза в день:
  // пароль могут снять, и тогда у человека появится свой вход (и старую ссылку можно будет закрыть, никого не выкинув)
  if (tries >= 5 && Date.now() - (parseInt(store.get('fam_try_at') || '0', 10)) < 86400000) return;
  store.set('fam_tries', String(tries + 1)); store.set('fam_try_at', String(Date.now()));
  try {
    const name = (UNAME || 'семья').slice(0, 30);
    const was = await adoptHalfMade(name);
    if (was) { try { await was.disconnect(); } catch (e) {} return; }
    const mine = await newLoginVia(client, name, null, keepNew);
    const old = client;
    client = mine;
    store.set('tg_session', mine.session.save()); store.set('tg_dm', 'Vinyl · ' + name);
    store.del('fam_new'); store.del('fam_pending'); store.del('fam_tries'); store.del('fam_try_at');
    try { await old.disconnect(); } catch (e) {}
    log('свой вход «' + name + '» создан');
  } catch (e) {
    log('свой вход не создан (' + (e.code === '2FA' ? 'у твинка облачный пароль' : (e.errorMessage || e.message)) + ') — слушаю по общей ссылке');
  }
}

// Первое открытие ссылки: если можно — заводим этому телефону собственный вход, а вход из ссылки закрываем.
// С облачным паролем на твинке так нельзя (пароля у родственника нет) — тогда просто работаем по входу из ссылки:
// он и так отдельный для этого человека, и владелец может его отключить
async function makeLinkOneTime(shared) {
  try {
    // общая ссылка — копия входа владельца: свой вход заводим, а этот не закрываем (на нём работает владелец)
    if (shared) { store.del('fam_pending'); await ownLoginFromKey(); return; }
    let name = UNAME || 'семья';
    try {
      const r = await client.invoke(new Api.account.GetAuthorizations());
      const cur = (r.authorizations || []).find((a) => a.current);
      if (cur && /^Vinyl · /.test(cur.deviceModel)) name = cur.deviceModel.replace(/^Vinyl · /, '').replace(/ \(ссылка\)$/, '');
      if (cur && !/ \(ссылка\)$/.test(cur.deviceModel)) { store.del('fam_pending'); log('вход по ссылке: «' + name + '»'); return; }
    } catch (e) {}
    let mine = null, old = client;
    const was = await adoptHalfMade(name);
    if (was) old = was;
    else {
      mine = await newLoginVia(client, name, null, keepNew);
      client = mine;
      store.set('tg_session', mine.session.save()); store.set('tg_dm', 'Vinyl · ' + name);
      store.del('fam_new'); store.del('fam_pending');
    }
    try { await old.invoke(new Api.auth.LogOut()); log('ссылка погашена — повторно не откроется'); } catch (e) { log('погасить ссылку: ' + (e.errorMessage || e.message)); }
    try { await old.disconnect(); } catch (e) {}
    log('свой вход на этом телефоне создан');
  } catch (e) {
    if (e.code === '2FA') { store.del('fam_pending'); log('у твинка облачный пароль — работаю по входу из ссылки'); return; }
    log('свой вход не создан (' + (e.errorMessage || e.message) + ') — работаю по ссылке, попробую при следующем запуске');
  }
}

// Кто подключён из семьи (сессии твинка с именем «Vinyl · …»)
// ---------- приложение на экран «Домой» ----------
// Telegram без интернета мини-приложения не открывает (адрес страницы он каждый раз спрашивает у своего сервера),
// поэтому для офлайна Vinyl ставится отдельно, как сайт на экран «Домой». У него своя память и свой вход:
// «Vinyl · <имя> · приложение» — его видно в «Семье» и можно отключить. Вход передаётся коротким кодом (invite.js).
// Длинный код: пачка входа + «.<метка человека>.<владелец ли>» — без имени и номера Telegram.
const APP_DM = 'Vinyl · приложение';
const APP_LINK_AGE = 20 * 3600000; // код живёт сутки, потом стирается с telegra.ph
function applyApp(f) {
  const [h, own] = f.app;
  if (!h) return;
  for (const k of ['fam_via', 'fam_link', 'fam_pending', 'fam_new', 'vlib_id', 'vnow_id', 'app_name']) store.del(k);
  store.set('api_id', String(f.apiId)); store.set('api_hash', f.apiHash); store.set('tg_session', f.session);
  store.set('tg_dm', APP_DM); store.set('app_uid', 'a' + h);
  if (own === '1') store.set('owner@a' + h, '1'); else { store.set('fam_via', '1'); store.del('owner@a' + h); }
  log('приложение подключено');
}
export async function appLink(h, own, askPassword) {
  const old = (store.get('app_link') || '').split(':');
  if (old[2] && Date.now() - old[2] < APP_LINK_AGE) return old[0];
  await appLinkWipe();
  let c2;
  try { c2 = await newLoginVia(client, (UNAME || 'семья').slice(0, 24) + ' · приложение', askPassword); }
  catch (e) { if (e.code === '2FA') throw new Error('нужен облачный пароль твинка'); throw e; }
  try {
    const long = packFamily(parseInt(store.get('api_id'), 10), store.get('api_hash'), c2.session.save(), false, 6) + '.' + h + '.' + (own ? 1 : 0);
    let tok = store.get('tph_tok');
    if (!tok) { tok = await withTimeout(inv.account(), 15000, 'telegra.ph'); store.set('tph_tok', tok); }
    const r = await withTimeout(inv.publish(long, tok), 40000, 'telegra.ph');
    store.set('app_link', r.code + ':' + r.path + ':' + Date.now());
    log('код для приложения готов');
    try { await c2.disconnect(); } catch (e) {}
    return r.code;
  } catch (e) {
    try { await c2.invoke(new Api.auth.LogOut()); } catch (er) {} // код не вышел — вход, который только что создали, не нужен
    try { await c2.disconnect(); } catch (er) {}
    throw e;
  }
}
// код старше суток — стираем страницу с шифром
export async function appLinkWipe() {
  const old = (store.get('app_link') || '').split(':');
  if (!old[2] || Date.now() - old[2] < APP_LINK_AGE) return;
  if (old[1] && store.get('tph_tok')) await inv.wipe(old[1], store.get('tph_tok'));
  store.del('app_link');
}

// Лайки и плейлисты для приложения: облако Telegram (CloudStorage) видно только внутри Telegram, поэтому общая копия —
// файл в «Избранном» твинка, одно сообщение на человека, правится на месте (libsync.js)
const VL = '#vlib_';
const self = () => new Api.InputPeerSelf();
const vlOk = (m, h) => m && m.className === 'Message' && (m.message || '').startsWith(VL + h) && m.media && m.media.document;
async function vlFind(h) {
  const [h0, id] = (store.get('vlib_id') || '').split(':');
  if (h0 === h && id) {
    const r = await withTimeout(client.invoke(new Api.messages.GetMessages({ id: [new Api.InputMessageID({ id: +id })] })), 20000, 'лайки');
    if (vlOk(r.messages[0], h)) return r.messages.slice(0, 1);
  }
  const r = await withTimeout(client.invoke(new Api.messages.Search({ peer: self(), q: VL + h, filter: new Api.InputMessagesFilterEmpty(),
    minDate: 0, maxDate: 0, offsetId: 0, addOffset: 0, limit: 10, maxId: 0, minId: 0, hash: BigInt(0) })), 20000, 'лайки');
  return (r.messages || []).filter((m) => vlOk(m, h)).sort((a, b) => (b.editDate || b.date) - (a.editDate || a.date));
}
const vlVer = (m) => String(m.media.document.id);
// {ver, text} — что лежит; {ver, same: true} — то же, что видели (ver); null — ещё ничего нет
export async function libPull(h, ver) {
  const m = (await vlFind(h))[0];
  if (!m) return null;
  store.set('vlib_id', h + ':' + m.id);
  const v = vlVer(m), d = m.media.document;
  if (v === ver) return { ver: v, same: true };
  const parts = [], P2 = 524288, size = Number(d.size);
  for (let off = 0; off < size; off += P2) {
    const r = await withTimeout(client.invoke(new Api.upload.GetFile({ location: new Api.InputDocumentFileLocation({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference, thumbSize: '' }), offset: BigInt(off), limit: P2 }), d.dcId), 30000, 'лайки');
    parts.push(Buffer.from(r.bytes));
  }
  return { ver: v, text: Buffer.concat(parts).toString('utf8') };
}
export async function libPush(h, text, name) {
  const buf = Buffer.from(text, 'utf8'), P2 = 524288, n = Math.max(1, Math.ceil(buf.length / P2)), fileId = rid();
  for (let i = 0; i < n; i++) await withTimeout(client.invoke(new Api.upload.SaveFilePart({ fileId, filePart: i, bytes: buf.slice(i * P2, (i + 1) * P2) })), 30000, 'лайки');
  const media = new Api.InputMediaUploadedDocument({ file: new Api.InputFile({ id: fileId, parts: n, name: 'vinyl.json', md5Checksum: '' }),
    mimeType: 'application/json', attributes: [new Api.DocumentAttributeFilename({ fileName: 'vinyl.json' })], forceFile: true });
  const message = VL + h + '\nЛайки и плейлисты Vinyl' + (name ? ': ' + name : '') + '. Не удаляйте — по этому файлу сверяется приложение.';
  const had = await vlFind(h);
  const msgOf = (r) => ((r.updates || []).find((u) => u.message && u.message.media) || {}).message;
  let m = null;
  if (had[0]) {
    try { m = msgOf(await withTimeout(client.invoke(new Api.messages.EditMessage({ peer: self(), id: had[0].id, message, media })), 30000, 'лайки')); had.shift(); }
    catch (e) { const x = e.errorMessage || ''; if (!/MESSAGE_|EDIT/.test(x)) throw e; log('лайки: сообщение не правится (' + x + ') — пишу новое'); }
  }
  if (!m) m = msgOf(await withTimeout(client.invoke(new Api.messages.SendMedia({ peer: self(), message, media, randomId: rid(), silent: true })), 30000, 'лайки'));
  if (!m) return null;
  store.set('vlib_id', h + ':' + m.id);
  // лишние копии (два устройства записали впервые одновременно)
  if (had.length) client.invoke(new Api.messages.DeleteMessages({ id: had.map((x) => x.id), revoke: true })).catch(() => {});
  return vlVer(m);
}

// «Что играет» для «Продолжить»: одно короткое сообщение `#vnow_<метка>` на человека в «Избранном» твинка, правится на месте.
// Возвращает текст или null
const VN = '#vnow_';
const vnOk = (m, h) => m && m.className === 'Message' && (m.message || '').startsWith(VN + h);
async function vnFind(h) {
  const [h0, id] = (store.get('vnow_id') || '').split(':');
  if (h0 === h && id) {
    const r = await withTimeout(client.invoke(new Api.messages.GetMessages({ id: [new Api.InputMessageID({ id: +id })] })), 15000, 'что играет');
    if (vnOk(r.messages[0], h)) return r.messages[0];
  }
  const r = await withTimeout(client.invoke(new Api.messages.Search({ peer: self(), q: VN + h, filter: new Api.InputMessagesFilterEmpty(),
    minDate: 0, maxDate: 0, offsetId: 0, addOffset: 0, limit: 5, maxId: 0, minId: 0, hash: BigInt(0) })), 15000, 'что играет');
  const m = (r.messages || []).filter((x) => vnOk(x, h)).sort((a, b) => (b.editDate || b.date) - (a.editDate || a.date))[0];
  if (m) store.set('vnow_id', h + ':' + m.id);
  return m || null;
}
export async function nowPull(h) {
  const m = await vnFind(h);
  return m ? m.message.slice((VN + h).length) : null;
}
export async function nowPush(h, text) {
  const message = VN + h + '\n' + text;
  const [h0, id0] = (store.get('vnow_id') || '').split(':');
  let id = h0 === h ? +id0 : 0;
  if (!id) { const m = await vnFind(h); id = m ? m.id : 0; }
  if (id) {
    try { await withTimeout(client.invoke(new Api.messages.EditMessage({ peer: self(), id, message, noWebpage: true })), 15000, 'что играет'); return true; }
    catch (e) { const x = e.errorMessage || ''; if (/NOT_MODIFIED/.test(x)) return true; if (!/MESSAGE_|EDIT/.test(x)) throw e; store.del('vnow_id'); }
  }
  const r = await withTimeout(client.invoke(new Api.messages.SendMessage({ peer: self(), message, randomId: rid(), noWebpage: true, silent: true })), 15000, 'что играет');
  const nid = r.id || ((r.updates || []).find((u) => u.message && u.message.id) || {}).message?.id;
  if (nid) store.set('vnow_id', h + ':' + nid);
  return true;
}

let lastLoginsLine = '';
export async function familyList() {
  const r = await client.invoke(new Api.account.GetAuthorizations());
  // для разбора в логе (только на этом телефоне): какие входы видит Telegram и в каком они состоянии
  const day = (t) => new Date(t * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const line = 'входы твинка: ' + (r.authorizations || []).map((a) => '«' + (a.deviceModel || '?') + '»' + (a.current ? ' это' : '') + (a.unconfirmed ? ' неподтв.' : '') + (a.passwordPending ? ' незаверш.' : '') + ' с ' + day(a.dateCreated)).join(', ');
  if (line !== lastLoginsLine) { lastLoginsLine = line; log(line); }
  const all = (r.authorizations || []).filter((a) => /^Vinyl · /.test(a.deviceModel || ''));
  // незавершённые попытки (застряли на облачном пароле) — это не подключения: убираем.
  // «Неподтверждённые» — это рабочие свежие входы (ключ индексатора, новые родные): их подтверждаем, а не удаляем
  for (const a of all) if (a.passwordPending) { try { await client.invoke(new Api.account.ResetAuthorization({ hash: a.hash })); } catch (e) {} }
  if (all.some((a) => a.unconfirmed && !a.passwordPending)) await confirmLogins(client, null);
  return all.filter((a) => !a.passwordPending && a.deviceModel !== KEY_DM && a.deviceModel !== IDX_DM && a.deviceModel !== OWNER_DM).map((a) => ({
    hash: a.hash, name: a.deviceModel.replace(/^Vinyl · /, ''), active: a.dateActive, created: a.dateCreated, where: [a.country, a.region].filter(Boolean).join(', '), current: !!a.current,
  }));
}
// ---------- список доступа (access.js, allow.js) ----------
let allowS = null;
export function allow() {
  const text = (m) => (m && m.className === 'Message' ? { id: m.id, text: m.message || '' } : null);
  const call = (r) => withTimeout(client.invoke(r), 20000, 'список доступа');
  return allowS = allowS || allowStore({
    search: async (q) => (await call(new Api.messages.Search({ peer: self(), q, filter: new Api.InputMessagesFilterEmpty(),
      minDate: 0, maxDate: 0, offsetId: 0, addOffset: 0, limit: 100, maxId: 0, minId: 0, hash: BigInt(0) }))).messages.map(text).filter(Boolean),
    get: async (id) => text((await call(new Api.messages.GetMessages({ id: [new Api.InputMessageID({ id })] }))).messages[0]),
    send: async (message) => { const r = await call(new Api.messages.SendMessage({ peer: self(), message, randomId: rid(), noWebpage: true, silent: true }));
      return r.id || ((r.updates || []).find((u) => u.message && u.message.id) || {}).message?.id || 0; },
    edit: async (id, message) => { try { await call(new Api.messages.EditMessage({ peer: self(), id, message, noWebpage: true })); } catch (e) { if (!/NOT_MODIFIED/.test(e.errorMessage || '')) throw e; } },
    del: (ids) => call(new Api.messages.DeleteMessages({ id: ids, revoke: true })),
  }, store);
}
// когда Telegram создал вход этого устройства, сек
export async function loginCreated() {
  const r = await withTimeout(client.invoke(new Api.account.GetAuthorizations()), 20000, 'список доступа');
  return ((r.authorizations || []).find((a) => a.current) || {}).dateCreated || 0;
}
// сидит на общем входе из кода: свой ещё не создан
export const onShared = () => store.get('fam_pending') === 'key';
export async function familyRevoke(hash) { await client.invoke(new Api.account.ResetAuthorization({ hash })); }

// Старый формат кода (только api_id/api_hash) — для входа владельца на другом телефоне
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

// введённое руками: короткий код, ссылка с ним или длинная ссылка
async function famFrom(v) {
  if (inv.isShortCode(v)) { try { return parseFamily(await inv.resolve(v)); } catch (e) { log('код: ' + e.message); return null; } }
  return parseFamily(v);
}
// Первое подключение. Раньше без сети (открыли плеер в тоннеле) вход просто зависал навсегда: сеть появлялась,
// а музыка — только после перезапуска. А сбой связи на проверке входа показывал окно «войдите заново».
// Теперь пробуем, пока не выйдет; вернулась сеть — сразу. Вернёт аккаунт или null, если входа нет (нужен вход)
async function connectFirst(mk, ui) {
  for (let a = 0; ; a++) {
    const c = client = mk();
    try {
      if (!a && noNet() && ui.net) ui.net(false);
      if (await netWait(5000) && !a) a = 1; // сообщить, когда подключимся
      if (!(await withTimeout(c.connect(), 20000, 'подключение'))) throw new Error('таймаут: не подключается');
      setLink(true);
      if (!store.get('tg_session')) return null;
      const me = await withTimeout(c.getMe(), 15000, 'проверка входа');
      if (me) { if (a && ui.net) ui.net(true); return me; }
      return null;
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      if (/AUTH_KEY|SESSION_|USER_DEACTIVATED|UNAUTHORIZED/.test(m) || e.code === 401) { log('вход не действует: ' + m); return null; }
      const wait = e.seconds ? Math.min(60, Number(e.seconds)) + 1 : Math.min(15, 2 + 2 * a);
      log('нет связи с Telegram (' + m + ') — повтор через ' + wait + ' с');
      setLink(false);
      if (ui.net) ui.net(false);
      quit(c);
      await backoff(wait * 1000);
    }
  }
}
// клиент больше не нужен: останавливаем и его попытки подключиться
function quit(c) {
  try { c._destroyed = true; if (c._sender) c._sender._retries = 0; dropSenders(c); } catch (e) {}
  Promise.resolve().then(() => c.disconnect()).catch(() => {});
}
// ui: { net(ok), ask(title, hint, secret), choose(title, hint, options) -> value, showQr(url, hint), hideQr() }
export async function init(ui, startParam) {
  // короткий код вместо длинной ссылки: достаём длинный с telegra.ph
  if (!tg && store.get('tg_session')) startParam = null; // код остаётся в адресе значка навсегда — он нужен один раз
  if (startParam && inv.isShortCode(startParam)) {
    try { const l = await withTimeout(inv.resolve(startParam), 20000, 'код'); log(l ? 'код-приглашение прочитан' : 'код-приглашение не подошёл (устарел?)'); startParam = l; }
    catch (e) { log('код-приглашение: ' + (e.errorMessage || e.message)); startParam = null; }
  }
  // ссылка из семьи: применяем, если это новая ссылка (старую не применяем повторно поверх рабочей сессии)
  const fam = startParam && parseFamily(startParam);
  if (fam && fam.app) { if (tg) log('код приложения — для экрана «Домой», здесь не нужен'); else { applyApp(fam); location.reload(); return new Promise(() => {}); } }
  else if (fam && fam.code === store.get('fam_key')) log('это ваша же семейная ссылка — на этом телефоне ничего не меняю');
  else if (fam && store.get('fam_link') !== fam.session.slice(-24)) {
    applyFamily(fam); store.set('fam_link', fam.session.slice(-24)); log('вход по ссылке-приглашению');
  }
  let apiId = parseInt(store.get('api_id') || '', 10);
  let apiHash = store.get('api_hash') || '';
  while (!apiId || !apiHash) {
    const v = await ui.ask(tg ? 'Вход' : 'Код приложения', tg ? 'Введите код от владельца (например K7PQ-2MXZ-4RT). Владелец: api_id с my.telegram.org'
      : 'Откройте плеер в Telegram → ⚙ → «Без интернета» → «Поставить приложение» и введите код оттуда (например K7PQ-2MXZ-4RT)');
    const f = await famFrom(v);
    if (f) { applyFamily(f); location.reload(); return new Promise(() => {}); }
    const pi = parseInvite(v);
    if (pi) { apiId = pi.apiId; apiHash = pi.apiHash; break; }
    if (/^\d+$/.test(v)) { apiId = parseInt(v, 10); apiHash = await ui.ask('api_hash', 'Длинная строка с my.telegram.org', true); }
  }
  store.set('api_id', String(apiId));
  store.set('api_hash', apiHash);
  const dm = myDeviceName();
  const mk = () => {
    const c = new TelegramClient(new StringSession(store.get('tg_session') || ''), apiId, apiHash, {
      connectionRetries: 10, useWSS: true, floodSleepThreshold: 3, autoReconnect: true,
      deviceModel: dm, systemVersion: 'Telegram Mini App', appVersion: '1.0',
    });
    c.setLogLevel('error');
    return c;
  };
  log('вход называется «' + dm + '»');
  log('подключаюсь к Telegram…');
  let me = await connectFirst(mk, ui);
  let method = null;
  if (!me) await client.start({
    phoneNumber: async () => {
      while (!method) {
        method = await ui.choose('Вход', (store.get('fam_pending') ? 'Эта ссылка уже использована или отключена — попросите у владельца код (⚙ → Семья).' : 'Музыка берётся через общий аккаунт. Если вы из семьи — попросите у владельца код (⚙ → Семья).'), [
          ['fam', 'У меня есть код от владельца'],
          ['qr', 'Владелец: по QR-коду с телефона, где открыт твинк'],
          ['phone', 'Владелец: по номеру твинка'],
        ]);
        if (method === 'fam') {
          const f = await famFrom(await ui.ask('Код от владельца', 'Например K7PQ-2MXZ-4RT'));
          if (f) { applyFamily(f); location.reload(); await new Promise(() => {}); }
          method = null;
        }
      }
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
  if (ui.gate) await ui.gate({ shared: onShared() }); // свой вход новый человек получит, только когда владелец пустит
  const pend = store.get('fam_pending');
  if (pend === 'key') await ownLoginFromKey();
  else if (pend) await makeLinkOneTime(pend === 'shared');
  // Вошёл по старой ссылке ещё до того, как входы получили имена (tg_dm). Такая ссылка могла быть копией входа
  // владельца — тогда родственник и владелец сидят на одном входе: не отключить по отдельности, имя скачет.
  // Заводим ему свой вход; старый не закрываем — на нём может работать владелец.
  else if (viaFamily() && !store.get('tg_dm')) await ownLoginFromKey();
  if (!me) me = await client.getMe();
  dcs = attachDc(client, log);
  watchNet = true;
  seedDc();
  warmDcs(recentDcs());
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
    if (c) log('создатель группы: id ' + c.userId);
    return c ? String(c.userId) : null;
  } catch (e) { log('создатель группы: ' + (e.errorMessage || e.message)); return null; }
}

// ---------- готовый каталог канала (его собирает индексатор в GitHub Actions) ----------
const SVC_TITLE = 'Vinyl · каталог';
// файлы в закрытом канале «Vinyl · каталог»: [{id, kind: base|delta|partial, v, top, nA, bytes, built}]
let svcTried = false;
async function findSvc() {
  if (svcTried) return;
  svcTried = true;
  // в первых 300 диалогах не нашёлся — ищем по всем и через поиск Telegram
  try {
    for (const d of await withTimeout(client.getDialogs({}), 30000, 'диалоги')) if (d.isChannel && d.title === SVC_TITLE) { peers.k = d.entity; break; }
  } catch (e) { log('каталог канала: диалоги — ' + (e.errorMessage || e.message)); }
  if (!peers.k) {
    try {
      const r = await client.invoke(new Api.contacts.Search({ q: SVC_TITLE, limit: 20 }));
      peers.k = (r.chats || []).find((c) => c.title === SVC_TITLE && c.className === 'Channel') || null;
      if (!peers.k) log('каталог канала: поиск нашёл ' + (r.chats || []).map((c) => '«' + c.title + '»').join(', '));
    } catch (e) { log('каталог канала: поиск — ' + (e.errorMessage || e.message)); }
  }
  savePeer('k', peers.k);
  log('каталог канала: «' + SVC_TITLE + '» ' + (peers.k ? 'найден' : 'НЕ найден'));
}
// список файлов нужен и каталогу, и копиям (bk:) почти одновременно — один запрос на минуту
let filesP = null, filesT = 0;
export function catalogFiles() {
  if (!filesP || Date.now() - filesT > 60000) { filesT = Date.now(); filesP = catalogFilesNow(); filesP.catch(() => { filesP = null; }); }
  return filesP;
}
async function catalogFilesNow() {
  if (!peers.k) await findSvc();
  if (!peers.k) return null;
  const out = [];
  let list;
  try { list = await withTimeout(client.getMessages(peers.k, { limit: 50 }), 20000, 'каталог'); }
  catch (e) { if (!badPeer(e)) throw e; await reresolve('каталог'); if (!peers.k) await findSvc(); if (!peers.k) return null; list = await withTimeout(client.getMessages(peers.k, { limit: 50 }), 20000, 'каталог'); }
  for (const m of list) {
    if (!m || !m.media || !m.message) continue;
    let meta; try { meta = JSON.parse(m.message); } catch (e) { continue; }
    if (meta && meta.kind) out.push({ ...meta, id: m.id });
  }
  log('каталог канала: файлов ' + out.length + (out.length ? ' (' + out.map((f) => f.kind + ' v' + f.v).join(', ') + ')' : ''));
  return out;
}
// parts — где хранить скачанные куски (catalog.js), чтобы продолжить после обрыва или закрытия
export async function catalogDownload(id, onProgress = () => {}, parts = null) {
  return (await download('k', id, onProgress, { cancelled: false, parts }, 8)).bytes;
}

// Канал, группа и служебный канал запоминаются (id и ключ доступа — строка в localStorage на каждый):
// перебор 300 диалогов при каждом запуске — секунды работы телефона, и он тормозил сборку каталога.
// Ключ не подошёл (Telegram ответил CHANNEL_INVALID и т. п.) — забываем и узнаём заново.
const SAVED = ['c', 'g', 'k'];
function savePeer(src, e) {
  if (!e) return;
  const id = e.className === 'InputPeerChannel' ? e.channelId : e.className === 'Channel' ? e.id : null;
  if (id != null && e.accessHash != null) store.set('peer_' + src, String(id) + ':' + String(e.accessHash));
}
function savedPeer(src) {
  const m = /^(\d+):(-?\d+)$/.exec(store.get('peer_' + src) || '');
  return m ? new Api.InputPeerChannel({ channelId: BigInt(m[1]), accessHash: BigInt(m[2]) }) : null;
}
export const badPeer = (e) => /CHANNEL_INVALID|CHANNEL_PRIVATE|PEER_ID_INVALID/.test((e && (e.errorMessage || e.message)) || '');
let reresolving = null;
// запомненное не подошло — узнаём всё заново (один раз на всех, кто наткнулся)
function reresolve(why) {
  if (!reresolving) {
    log('запомненный канал/группа не подошли (' + why + ') — узнаю заново');
    SAVED.forEach((k) => { store.del('peer_' + k); peers[k] = null; });
    svcTried = false;
    reresolving = resolveFull().finally(() => { reresolving = null; });
  }
  return reresolving;
}
async function resolveFull() {
  try { peers.c = await client.getEntity(CHANNEL); savePeer('c', peers.c); } catch (e) { log('канал не найден: ' + e.message); }
  try {
    for (const d of await client.getDialogs({ limit: 300 })) {
      if (String(d.id) === GROUP_ID) { peers.g = d.entity; savePeer('g', d.entity); }
      else if (d.isChannel && d.title === SVC_TITLE) { peers.k = d.entity; savePeer('k', d.entity); }
    }
  } catch (e) { log('диалоги: ' + e.message); }
  log('канал: ' + (peers.c ? 'есть' : 'НЕТ') + ', группа: ' + (peers.g ? 'есть' : 'НЕТ') + ', каталог: ' + (peers.k ? 'есть' : 'нет в первых диалогах'));
}
export async function resolve() {
  setTimeout(bkWarm, 15000); // список копии — в фоне, когда каталог уже загружен
  const c = savedPeer('c'), g = savedPeer('g');
  if (c && g) {
    peers.c = c; peers.g = g; peers.k = savedPeer('k');
    log('канал и группа — из памяти' + (peers.k ? ', каталог тоже' : ''));
  } else await resolveFull();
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

// запрос к каналу/группе; запомненный ключ не подошёл — узнаём заново и повторяем один раз
async function retryPeer(src, fn) {
  try { return await fn(peers[src]); }
  catch (e) { if (!badPeer(e)) throw e; await reresolve(src); if (!peers[src]) throw e; return fn(peers[src]); }
}

// Одна страница поиска. kind: 'audio' | 'photo'. Возвращает {recs, ids, count}
export async function searchPage(src, kind, { q = '', offsetId = 0, minId = 0, limit = 100 } = {}) {
  const peer = peers[src];
  if (!peer) return { recs: [], ids: [], count: 0 };
  const res = await retryPeer(src, (peer) => client.invoke(new Api.messages.Search({
    peer, q,
    filter: kind === 'audio' ? new Api.InputMessagesFilterMusic() : new Api.InputMessagesFilterPhotos(),
    minDate: 0, maxDate: 0, offsetId, addOffset: 0, limit, maxId: 0, minId, hash: BigInt(0),
  })));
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
  const peer = peers[src] || (LAZY[src] ? await lazyPeer(src).catch(() => null) : null);
  if (!peer) return { audio: [], photo: [], ids: [], count: 0 };
  const res = await retryPeer(src, (peer) => client.invoke(new Api.messages.GetHistory({
    peer, offsetId, offsetDate: 0, addOffset: 0, limit, maxId: 0, minId, hash: BigInt(0),
  })));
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
const pend = { g: new Map(), c: new Map(), m: new Map(), h: new Map(), a: new Map(), b: new Map(), k: new Map() };
let flushT = null;
const goneErr = (id) => { const e = new Error('сообщение ' + id + ' не найдено'); e.gone = true; return e; };
// Недавние сообщения с треками (их же запрашивают обложки на экране): нажали на такой — файл качается сразу,
// без запроса к Telegram (0,2–0,3 с, а при FLOOD — и 7 с). Только в памяти, MSG_MAX штук, не дольше MSG_TTL
const msgMem = new Map(), MSG_MAX = 300, MSG_TTL = 20 * 60000;
const msgKeep = (k, m) => { msgMem.delete(k); msgMem.set(k, { m, t: Date.now() }); if (msgMem.size > MSG_MAX) msgMem.delete(msgMem.keys().next().value); };
function getMsg(src, id) {
  if (src !== 'k' && isGone(src + id)) return Promise.reject(goneErr(id));
  const have = msgMem.get(src + id);
  if (have && Date.now() - have.t < MSG_TTL) return Promise.resolve(have.m);
  return new Promise((res, rej) => {
    const m = pend[src];
    (m.get(id) || m.set(id, []).get(id)).push({ res, rej });
    if (!flushT) flushT = setTimeout(flush, 25);
  });
}
async function flush() {
  flushT = null;
  for (const src of ['g', 'c', 'm', 'h', 'a', 'b', 'k']) {
    const m = pend[src];
    while (m.size) {
      const ids = [...m.keys()].slice(0, 100);
      const ws = ids.map((i) => [i, m.get(i)]);
      ids.forEach((i) => m.delete(i));
      try {
        let r;
        if (!LAZY[src]) {
          try { r = await withTimeout(client.getMessages(peers[src], { ids }), 15000, 'сообщения'); }
          catch (e) { if (!badPeer(e)) throw e; await reresolve('сообщения'); if (src === 'k' && !peers.k) await findSvc(); r = await withTimeout(client.getMessages(peers[src], { ids }), 15000, 'сообщения'); }
        }
        else {
          try { r = await withTimeout(client.getMessages(await lazyPeer(src), { ids }), 15000, 'сообщения'); }
          catch (e) {
            if (!/CHANNEL_INVALID|CHANNEL_PRIVATE|PEER_ID_INVALID/.test(e.errorMessage || e.message || '')) throw e;
            log(LAZY[src].name + ': ' + (e.errorMessage || e.message) + ' — узнаю заново');
            forgetPeer(src);
            r = await withTimeout(client.getMessages(await lazyPeer(src), { ids }), 15000, 'сообщения');
          }
        }
        const by = new Map();
        for (const x of r || []) if (x && x.id) by.set(x.id, x);
        // удалённый пост Telegram отдаёт пустым; если пустая вся большая пачка — это сбой, а не удаление
        const trust = by.size > 0 || ids.length < 20;
        for (const [i, arr] of ws) {
          const x = by.get(i);
          if (!x && trust && src !== 'k') markGone(src + i);
          if (x && x.media && x.media.document && src !== 'k') msgKeep(src + i, x);
          arr.forEach((w) => (x && x.media ? w.res(x) : w.rej(goneErr(i))));
        }
      } catch (e) { if (isTimeout(e)) revive('сообщения'); ws.forEach(([, arr]) => arr.forEach((w) => w.rej(e))); }
    }
  }
}

// ---------- живучесть связи ----------
// iOS замораживает приложение в фоне, и сокеты к Telegram «умирают» молча: запросы просто висят.
// Тогда рвём все соединения и подключаемся заново (один раз на всех, кто ждёт).
let reviving = null, lastRevive = 0;
// при переподключении висящие запросы кусков не ждут свои 15 с, а сразу повторяются на новой связи
let killP, killR;
const newKill = () => { killP = new Promise((_, r) => { killR = r; }); killP.catch(() => {}); };
newKill();
export function revive(why) {
  if (reviving) return reviving;
  if (!client || Date.now() - lastRevive < 8000) return Promise.resolve();
  killR(new Error('таймаут: связь перезапускается'));
  newKill();
  lastOk.clear();
  reviving = (async () => {
    const t0 = performance.now();
    log('связь с Telegram зависла (' + why + ') — переподключаюсь');
    const used = [...lastUse].filter(([, t]) => Date.now() - t < 600000).map(([k]) => k);
    dropSenders(client);
    try { await withTimeout(client.disconnect(), 5000, 'отключение'); } catch (e) {}
    try {
      // connect() не бросает ошибку, а отвечает false, когда попытки кончились
      if (!(await withTimeout(client.connect(), 20000, 'подключение'))) throw new Error('не подключается');
      seedDc(); down = 0; setLink(true); log('переподключился за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с');
      warmDcs(used);
    } catch (e) {
      down++; setLink(false);
      log('переподключение: ' + (e.errorMessage || e.message) + ' — попробую ещё');
      // раньше после неудачи связь поднимал только следующий запрос; теперь — сами, пока плеер открыт
      backoff(Math.min(60, 8 + 6 * down) * 1000).then(() => { if (down && !document.hidden) revive('повтор'); });
    }
  })().finally(() => { reviving = null; lastRevive = Date.now(); });
  return reviving;
}
let down = 0; // сколько раз подряд не вышло переподключиться
let watchNet = false; // вход выполнен — следим за сетью
// сеть вернулась (вышли из тоннеля, переключились с Wi-Fi): проверяем связь сразу, не дожидаясь нажатия
window.addEventListener('online', () => {
  if (!watchNet) return;
  log('сеть появилась');
  setTimeout(() => {
    if (down || !client.connected) { lastRevive = 0; revive('сеть появилась'); return; }
    checkMain(3000, 'после обрыва сети');
  }, 300);
});
const checkMain = (ms, why) => withTimeout(client.invoke(new Api.Ping({ pingId: BigInt(Date.now()) })), ms, 'пинг').catch(() => revive(why));
// Подключиться к дата-центрам с музыкой заранее: иначе это ждёт первая нажатая песня (лог 20–21.12: 4–5 с)
function warmDcs(list) {
  for (const dc of new Set(list)) {
    if (!dc) continue;
    const t0 = performance.now(), had = dcs && dcs.hasKey(dc), c = client;
    lastUse.set(dc, Date.now());
    withTimeout(c.invoke(new Api.Ping({ pingId: BigInt(Date.now()) }), dc), 20000, 'дата-центр')
      .then(() => { lastOk.set(dc, Date.now()); log('связь с файлами (ДЦ ' + dc + ') готова за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с' + (had ? '' : ', ключ новый')); }, (e) => log('ДЦ ' + dc + ' заранее не подключился: ' + (e.errorMessage || e.message)));
  }
}
// вернулись в приложение после паузы — проверяем связь коротким пингом
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  if (down) { lastRevive = 0; revive('вернулись в приложение'); return; }
  if (!client || !watchNet || away < 20000) return; // ещё входим — там свои повторы
  // после долгого фона iOS почти всегда уже убил сокеты: пинг с ожиданием 5 с только оттягивал
  // переподключение (лог: вернулись в 220 с, переподключились в 227 с). Долго не было — сразу заново,
  // иначе короткий пинг: обычный ответ Telegram — доли секунды
  // но если в фоне музыка качалась (ответы были только что) — связь живая, её не рвём
  const quiet = Date.now() - Math.max(0, ...lastOk.values()) > 60000;
  if (away > 120000 && quiet) { revive('после ' + Math.round(away / 60000) + ' мин в фоне'); return; }
  checkMain(2500, 'после возврата в приложение');
});
// Связь может умереть молча и при открытом приложении: тогда нажатие ▶ ждало 15 с таймаута на каждом куске.
// Поэтому: перед загрузкой, если с дата-центром файла давно не было ответа, — короткий пинг (4 с);
// пока плеер открыт — фоновый пинг тех дата-центров, откуда недавно качали
const lastOk = new Map(), lastUse = new Map(), probing = new Set();
// основной дата-центр живой сразу после входа — с этого момента его и проверяем
function seedDc() { try { const d = client.session.dcId; if (d) { lastOk.set(d, Date.now()); lastUse.set(d, Date.now()); } } catch (e) {} }
function probe(dcId, why) {
  const k = dcId || 0, ok = lastOk.get(k);
  if (!client || reviving || !ok || Date.now() - ok < 15000 || probing.has(k)) return; // новый дата-центр не пингуем: первое подключение к нему и так медленное
  probing.add(k);
  withTimeout(client.invoke(new Api.Ping({ pingId: BigInt(Date.now()) }), dcId), 4000, 'пинг')
    .then(() => lastOk.set(k, Date.now()), () => { log('пинг не прошёл (' + why + ')'); return revive(why); })
    .finally(() => probing.delete(k));
}
setInterval(() => {
  if (document.hidden) return;
  for (const [k, t] of lastUse) if (Date.now() - t < 600000) probe(k || undefined, 'фоновая проверка');
}, 12000); // чаще, чем GramJS закрывает файловое соединение без дела (30 с): следующая песня не ждёт нового
const isTimeout = (e) => /таймаут|timeout|TIMEOUT|disconnect|Not connected/i.test((e && (e.errorMessage || e.message)) || String(e));

const CHUNK = 512 * 1024;
const fstat = { n: 0, prem: 0, sec: 0 }; // сколько раз Telegram просил подождать (для проверки скорости)
const HEAD = 2 * 1048576, HEAD_THREADS = 4;
async function getPart(loc, dcId, offset, limit, alive = () => true) {
  let attempt = 0, floods = 0;
  const began = Date.now();
  lastUse.set(dcId || 0, Date.now());
  if (offset === 0) probe(dcId, 'перед загрузкой');
  for (;;) {
    try {
      await floodGate();
      // нет сети — ждём её, а не тратим попытки (но не дольше 5 минут на кусок)
      if (await netWait(8000, alive) && Date.now() - began < 300000) attempt = 0;
      if (reviving) await reviving;
      const r = await Promise.race([withTimeout(client.invoke(new Api.upload.GetFile({ location: loc, offset: BigInt(offset), limit, precise: false, cdnSupported: false }), dcId), 15000, 'кусок файла'), killP]);
      lastOk.set(dcId || 0, Date.now());
      netOk();
      if (!r.bytes) throw new Error('CDN-редирект не поддерживается');
      return r.bytes;
    } catch (e) {
      const m = e.errorMessage || e.message || String(e);
      const fw = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(m) || (e.seconds ? [0, e.seconds] : null);
      if (fw) {
        // ожидание по просьбе Telegram — не ошибка куска: попыток на это больше
        fstat.n++; fstat.sec += parseInt(fw[1], 10); if (e.premium) fstat.prem++;
        if (++floods > 12) throw e;
        if (floodHit(parseInt(fw[1], 10))) log((e.premium ? 'ограничение скорости аккаунта без Premium: ' : '') + 'Telegram просит подождать ' + fw[1] + ' с — все загрузки ждут');
        continue;
      }
      if (++attempt > 6) throw e;
      const wait = 600 * attempt;
      if (attempt <= 2 || offset === 0) log('повтор куска @' + offset + ': ' + m);
      if (!alive() || /FILE_REFERENCE/.test(m)) throw e; // ссылка на файл устарела — повторять бесполезно, нужно сообщение заново
      // вход на дата-центре с файлами устарел — новый ключ (основной вход тут ни при чём)
      if (/AUTH_KEY|SESSION_(REVOKED|EXPIRED)/.test(m) && dcs) { await dcs.forget(dcId); continue; }
      if (isTimeout(e)) {
        const t = Date.now();
        await revive('кусок файла');
        // переподключались только что — второй раз подряд не будем, но и попытки не сжигаем: все шесть
        // уходили за доли секунды, и песня падала с ошибкой
        if (Date.now() - t < 300) await sleep(wait);
        continue;
      }
      await sleep(wait);
    }
  }
}

// ---------- копия каналов («Vinyl · копия»): основной источник для c, m, h ----------
// Всё, что уже переслано в копию, играем из неё — плеер не зависит от того, жив ли канал. Чего в копии ещё нет —
// из канала; пропал пост в копии — тоже из канала, пропал в канале — из копии.
// Соответствие «id в канале → id в копии» — файл bk:<источник> в «Vinyl · каталог» (~1–2 МБ на clubfanlossless).
// Хранится в IndexedDB kv `bk:c|m|h` (одна запись на источник, заменяется новой), в памяти — два Int32Array (~5 МБ).
const BK_SRC = ['c', 'm', 'h'];
const bkMaps = {};
let bkFiles = null;
export function bkParse(text) {
  const [, o, c] = text.split('\n');
  const und = (s) => { const a = JSON.parse(s || '[]'), out = new Int32Array(a.length); let p = 0; for (let i = 0; i < a.length; i++) { p = i ? p + a[i] : a[i]; out[i] = p; } return out; };
  return { o: und(o), c: und(c) };
}
// o — по убыванию
export function bkFind(mp, id) {
  let lo = 0, hi = mp.o.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1, v = mp.o[mid]; if (v === id) return mp.c[mid]; if (v > id) lo = mid + 1; else hi = mid - 1; }
  return 0;
}
function bkMap(src) {
  if (!BK_SRC.includes(src) || typeof DecompressionStream === 'undefined') return Promise.resolve(null);
  const cur = bkMaps[src];
  if (cur && Date.now() - cur.t < 3600000) return cur.p; // раз в час — свежий список (копия дополняется)
  const p = (async () => {
    if (!bkFiles || Date.now() - bkFiles.t > 3000000) bkFiles = { t: Date.now(), p: catalogFiles() };
    const files = await bkFiles.p;
    const f = (files || []).filter((x) => x.kind === 'bk:' + src).sort((a, b) => b.id - a.id)[0];
    if (!f) return cur && cur.mp || null;
    const saved = await db.get('kv', 'bk:' + src);
    let bytes;
    if (saved && saved.id === f.id) bytes = saved.bytes;
    else { bytes = await catalogDownload(f.id); db.put('kv', 'bk:' + src, { id: f.id, bytes }); }
    const mp = bkParse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    bkMaps[src].mp = mp;
    if (!saved || saved.id !== f.id) log('копия ' + src + ': ' + mp.o.length + ' постов');
    return mp;
  })().catch((e) => { log('копия: ' + (e.errorMessage || e.message)); bkFiles = null; return cur && cur.mp || null; });
  bkMaps[src] = { t: Date.now(), p, mp: cur && cur.mp };
  return p;
}
export function bkWarm() { for (const s of BK_SRC) bkMap(s); }
// сначала копия (если пост там есть и список уже загружен — не ждём загрузки списка)
async function copyFirst(src, id) {
  if (!BK_SRC.includes(src)) return null;
  bkMap(src);
  const mp = bkMaps[src] && bkMaps[src].mp;
  const cid = mp ? bkFind(mp, id) : 0;
  if (!cid) return null;
  try { const m = await getMsg('b', cid); unGone(src + id); return m; }
  catch (e) { if (e.gone || badPeer(e)) return null; throw e; }
}
// в канале не нашлось — последняя попытка: копия (дождавшись списка)
async function fromCopy(src, id, err) {
  const mp = await bkMap(src);
  const cid = mp ? bkFind(mp, id) : 0;
  if (!cid) throw err;
  const m = await getMsg('b', cid);
  unGone(src + id);
  log('пост ' + src + ' не найден в канале — взят из копии');
  return m;
}
async function getMsgOrCopy(src, id) {
  const c = await copyFirst(src, id);
  if (c) return c;
  try { return await getMsg(src, id); }
  catch (e) { if (e.gone || badPeer(e)) return fromCopy(src, id, e); throw e; }
}

export async function download(src, id, onProgress, ctl, threads = 8) {
  try { return await downloadOnce(src, id, onProgress, ctl, threads); }
  catch (e) {
    if (ctl.cancelled || !/FILE_REFERENCE/.test(e.errorMessage || e.message || '')) throw e;
    log('ссылка на файл устарела — беру сообщение заново');
    msgMem.clear();
    return downloadOnce(src, id, onProgress, ctl, threads);
  }
}
async function downloadOnce(src, id, onProgress, ctl, threads) {
  const t0 = performance.now();
  let m = await copyFirst(src, id);
  for (let a = 1; !m; a++) {
    try { m = await getMsg(src, id); break; }
    catch (e) {
      if (ctl.cancelled) throw e;
      // пропал пост или весь канал (или канал не отвечает уже трижды) — пробуем копию
      if (e.gone || badPeer(e) || a >= 3) { m = await fromCopy(src, id, e); break; }
      // FLOOD: Telegram сам говорит, сколько ждать (больше floodSleepThreshold). Раньше ждали 1 и 2 с наугад —
      // повтор раньше срока снова получал FLOOD (лог 21.12: два лишних запроса, трек стартовал через 12.9 с)
      const fs = e.seconds ? Math.min(30, Number(e.seconds)) : 0;
      log('трек: ' + (e.errorMessage || e.message) + (fs ? ' ' + fs + ' с' : '') + ', повтор');
      await sleep(fs ? fs * 1000 + 300 : 1000 * a);
    }
  }
  const tm = performance.now() - t0;
  ctl.tMsg = performance.now();
  if (tm > 2000) log('трек: сообщение получено за ' + (tm / 1000).toFixed(1) + ' с');
  const doc = m.media.document;
  const size = Number(doc.size);
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  const out = new Uint8Array(size);
  const parts = Math.ceil(size / CHUNK);
  usedDc(doc.dcId);
  let next = 0, bytes = 0, contig = 0, prefixSent = false;
  const got = new Uint8Array(parts), taken = new Uint8Array(parts), later = [];
  // поток: вшитую обложку качаем последней (flachead.js). lead — сколько скачано подряд, считая её пропущенной
  const fl = ctl.skipPic && ctl.onContig && !ctl.onPrefix ? flacLead(CHUNK, parts) : null;
  const has = (a, z) => { for (let i = Math.floor(a / CHUNK); i * CHUNK < z; i++) if (!got[i]) return false; return true; };
  let lead = 0, skipped = 0;
  const pick = () => {
    for (; next < parts; next++) {
      if (taken[next]) continue;
      if (fl && fl.skip[next]) { later.push(next); continue; }
      taken[next] = 1;
      return next++;
    }
    if (!later.length) return -1;
    const i = later.shift(); taken[i] = 1;
    return i;
  };
  if (ctl.parts) {
    for (const [i, b] of await ctl.parts.load(String(doc.id) + ':' + size + ':' + CHUNK)) {
      if (!(i >= 0 && i < parts) || got[i] || b.length !== Math.min(CHUNK, size - i * CHUNK)) continue;
      out.set(b, i * CHUNK); got[i] = taken[i] = 1; bytes += b.length;
    }
    while (contig < parts && got[contig]) contig++;
    lead = contig;
  }
  const tw = performance.now();
  let tFirst = 0, bFirst = 0, paceLogged = false;
  // экономно: втрое быстрее, чем трек играет (не меньше PACE_MIN). ctl.pace(скачано подряд, размер) — решает плеер
  // замер 11.12: 384 КБ/с три минуты подряд — ни одной просьбы подождать. Быстрее берём только для тяжёлых
  // (hi-res) треков — чуть быстрее, чем они играют, а не в 2,5 раза: иначе сами упрёмся в лимит
  // ctl.boost() — следующий по очереди, а экран заблокирован или песни листают: вчетверо быстрее (22 МБ за ~15 с, это
  // укладывается в порцию ~40 МБ) — на заблокированном экране переключиться можно только на целиком скачанный
  const rate0 = Math.max(PACE_MIN, ctl.dur ? (1.3 * size) / ctl.dur : 0), rate = () => (ctl.boost && ctl.boost() ? Math.max(rate0, 4 * PACE_MIN) : rate0);
  const pacing = () => !ctl.cancelled && !!ctl.pace && ctl.pace(lead * CHUNK, size);
  async function worker() {
    while (!ctl.cancelled) {
      // на паузе (с экрана блокировки переключили на другой трек — весь канал ему): ждём, не отменяя
      while (ctl.paused && !ctl.cancelled) await sleep(250);
      // песню ждут прямо сейчас — остальные загрузки (предзагрузка, трек с прошлого раза) стоят, пока она не скачается
      await waitTurn(ctl);
      const i = pick();
      if (i < 0) return;
      if (pacing()) {
        if (!paceLogged) { paceLogged = true; if (ctl.paceLog) ctl.paceLog(Math.round(rate() / 1024), Math.round(bytes / 1048576)); }
        await paceSlot(CHUNK, rate(), pacing);
      }
      const b = await getPart(loc, doc.dcId, i * CHUNK, CHUNK, () => !ctl.cancelled);
      if (ctl.cancelled) return;
      out.set(b, i * CHUNK);
      got[i] = 1;
      if (ctl.parts) ctl.parts.save(i, b);
      const c0 = contig, l0 = lead;
      while (contig < parts && got[contig]) contig++;
      if (fl) {
        fl.walk(out, has);
        while (lead < parts && (got[lead] || fl.skip[lead])) { if (fl.skip[lead]) skipped++; lead++; }
        if (ctl.audioAt == null && fl.at >= 0) ctl.audioAt = fl.at;
      } else lead = contig;
      bytes += b.length;
      // потоковое воспроизведение: отдаём плееру всё, что скачано подряд от начала
      if (ctl.onContig && (lead > l0 || (contig > c0 && contig >= parts))) ctl.onContig(out, Math.min(size, lead * CHUNK), contig >= parts, doc.mimeType || '');
      if (!tFirst) { tFirst = ctl.tFirst = performance.now(); bFirst = bytes; }
      if (!ctl.tHead && (lead >= parts || (lead - skipped) * CHUNK >= HEAD)) { ctl.tHead = performance.now(); ramp(); }
      onProgress(bytes, size);
      // начало файла скачано подряд — можно начинать играть, не дожидаясь конца
      if (ctl.onPrefix && !prefixSent && contig < parts && contig * CHUNK >= (ctl.prefixBytes || 2097152)) {
        prefixSent = true;
        // сколько ещё качать до конца при текущей скорости — плеер решит, стоит ли ждать полный файл
        // Скорость — с первого пришедшего куска: до него время уходит на соединение с дата-центром,
        // и оценка выходила втрое хуже настоящей («Бастард»: обещало >20 с, скачалось за 6,4 с) →
        // зря играли начало и потом запинались на подмене файла. Ошибка в другую сторону не страшна:
        // плеер всё равно ждёт полный файл не дольше 8 с
        const el = (performance.now() - tFirst) / 1000, got2 = bytes - bFirst;
        const eta = el > 0.2 && got2 > 0 ? (size - bytes) / (got2 / el) : el > 0.2 ? 99 : 0;
        ctl.onPrefix(out.slice(0, contig * CHUNK), doc.mimeType || 'audio/flac', eta);
      }
    }
  }
  // Поток (трек играет, пока качается): сначала только начало файла — HEAD_THREADS кусков, чтобы они не делили
  // канал с остальными, а как начало пришло — все потоки. Иначе первые 2 МБ приходили вместе с 6 МБ остального.
  const all = Math.max(1, Math.min(32, threads));
  const ws = [];
  let ramped = false;
  function ramp() { if (ramped) return; ramped = true; while (ws.length < all) ws.push(worker()); }
  const first = ctl.headFirst ? Math.min(all, HEAD_THREADS) : all;
  for (let k = 0; k < first; k++) ws.push(worker());
  const rampT = first < all ? setTimeout(ramp, 4000) : 0; // начало застряло — всё равно качаем остальное
  if (first >= all) ramped = true;
  const untrack = track(ctl);
  try { await Promise.all(ws); ramp(); await Promise.all(ws); } finally { clearTimeout(rampT); untrack(); }
  if (ctl.cancelled) throw new Error('отменено');
  return { bytes: out, mime: doc.mimeType || 'audio/flac' };
}

// Проверка скорости: secs секунд качаем куски файла по кругу (никуда не сохраняя) и считаем МБ/с и просьбы
// Telegram подождать. Нужна, чтобы понять, на что лимит — на аккаунт или на адрес сети: запустить на двух
// телефонах по очереди и одновременно (один — на мобильной сети). Если вместе каждый качает вдвое медленнее —
// лимит на аккаунт, и второй аккаунт удвоит скорость
export async function speedTest(src, id, secs = 30, threads = 8, rate = 0) {
  const m = await getMsgOrCopy(src, id);
  const doc = m.media.document;
  const parts = Math.max(1, Math.floor(Number(doc.size) / CHUNK)); // только полные куски — чтобы считать честно
  const loc = new Api.InputDocumentFileLocation({ id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '' });
  const f0 = { ...fstat }, t0 = performance.now(), end = t0 + secs * 1000;
  let next = 0, bytes = 0, err = '', tFirst = 0, floodAt = null;
  const going = () => performance.now() < end && !err;
  async function w() {
    while (going()) {
      try {
        if (rate) { await paceSlot(CHUNK, rate, going); if (!going()) return; }
        const b = await getPart(loc, doc.dcId, (next++ % parts) * CHUNK, CHUNK); bytes += b.length; if (!tFirst) tFirst = performance.now();
        if (floodAt == null && fstat.n > f0.n) floodAt = { mb: bytes / 1048576, s: (performance.now() - t0) / 1000 };
      } catch (e) { err = e.errorMessage || e.message || String(e); }
    }
  }
  await Promise.all(Array.from({ length: threads }, w));
  const el = (performance.now() - t0) / 1000;
  return { mb: bytes / 1048576, secs: el, first: tFirst ? (tFirst - t0) / 1000 : null, floods: fstat.n - f0.n, prem: fstat.prem - f0.prem, wait: fstat.sec - f0.sec, threads, rate, floodAt, err };
}

// «Скачать файлом»: аккаунт плеера присылает трек файлом в личку тому, кто нажал (Telegram на телефоне сам
// сохранит/поделится). Без пересылки: отправляем тот же документ заново, без «Переслано из…».
export async function sendToMe(src, id, caption) {
  const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (!u) throw new Error('не знаю, кому прислать (откройте плеер из Telegram)');
  let peer = null;
  try { peer = await client.getInputEntity(Number(u.id)); } catch (e) {}
  if (!peer && u.username) { try { peer = await client.getInputEntity(u.username); } catch (e) {} }
  if (!peer) throw new Error('у вас в Telegram нет имени пользователя (@…). Задайте его: Настройки → Мой профиль → Имя пользователя — и нажмите ещё раз');
  const m = await getMsgOrCopy(src, id);
  const d = m.media.document;
  try {
    await withTimeout(client.invoke(new Api.messages.SendMedia({
      peer, message: caption || '',
      media: new Api.InputMediaDocument({ id: new Api.InputDocument({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference }) }),
      randomId: BigInt(Date.now()) * BigInt(1000000) + BigInt(Math.floor(Math.random() * 1000000)),
    })), 30000, 'отправка');
  } catch (e) {
    const msg = e.errorMessage || e.message || '';
    log('файлом: ' + msg);
    if (/PEER_FLOOD/.test(msg)) throw new Error('Telegram временно не даёт аккаунту плеера писать новым людям. Напишите ему что-нибудь первым — и повторите');
    if (/PRIVACY|BLOCKED/.test(msg)) throw new Error('ваши настройки приватности не пускают сообщения от аккаунта плеера');
    throw e;
  }
  let who = '';
  try { const me = await client.getMe(); who = [me.firstName, me.lastName].filter(Boolean).join(' '); } catch (e) {}
  log('файл отправлен в личку');
  return who;
}

// ---------- «Добавить музыку» (addmusic.js) ----------
// Файл уходит кусками по 512 КБ прямо с диска, в памяти — только куски в пути. Что уже принято, помним на случай
// обрыва (upl): повтор продолжает, а не начинает сначала
const upl = new WeakMap();
async function uploadFrom(file, name, onProgress = () => {}, stopped = () => false) {
  const P2 = 524288, n = Math.max(1, Math.ceil(file.size / P2)), big = file.size > 10485760;
  let u = upl.get(file); if (!u) upl.set(file, u = { id: rid(), got: new Set() });
  let next = 0, err = null;
  const w = async () => {
    while (next < n && !err) {
      const i = next++;
      if (u.got.has(i)) continue;
      if (stopped()) { err = err || new Error('остановлено'); return; }
      try {
        const bytes = Buffer.from(await file.slice(i * P2, (i + 1) * P2).arrayBuffer());
        await withTimeout(client.invoke(big ? new Api.upload.SaveBigFilePart({ fileId: u.id, filePart: i, fileTotalParts: n, bytes }) : new Api.upload.SaveFilePart({ fileId: u.id, filePart: i, bytes })), 90000, 'отправка');
        u.got.add(i); onProgress(u.got.size / n);
      } catch (e) { err = err || e; }
    }
  };
  await Promise.all([w(), w(), w()]);
  if (err) throw err;
  return big ? new Api.InputFileBig({ id: u.id, parts: n, name }) : new Api.InputFile({ id: u.id, parts: n, name, md5Checksum: '' });
}
async function sendToGroup(media, message, topic, randomId, file) {
  if (!peers.g) throw new Error('нет группы «Моя музыка»');
  try {
    await retryPeer('g', () => withTimeout(client.invoke(new Api.messages.SendMedia({ peer: peers.g, media, message, randomId, silent: true,
      ...(topic ? { replyTo: new Api.InputReplyToMessage({ replyToMsgId: topic, topMsgId: topic }) } : {}) })), 60000, 'отправка'));
    upl.delete(file);
  } catch (e) { if (/FILE_PART|FILE_ID|MEDIA_INVALID/.test(e.errorMessage || '')) upl.delete(file); throw e; }
}
export async function addPhoto(blob, message, topic, id) {
  await sendToGroup(new Api.InputMediaUploadedPhoto({ file: await uploadFrom(blob, 'cover.jpg') }), message, topic, id, blob);
}
export async function addAudio(file, m, thumb, onProgress, stopped, id) {
  const f = await uploadFrom(file, m.name, onProgress, stopped), th = thumb ? await uploadFrom(thumb, 'thumb.jpg') : undefined;
  await sendToGroup(new Api.InputMediaUploadedDocument({ file: f, thumb: th, mimeType: m.mime, attributes: [
    new Api.DocumentAttributeAudio({ duration: m.d, title: m.t, performer: m.a }), new Api.DocumentAttributeFilename({ fileName: m.name })] }), '', m.topic, id, file);
}

// ---------- тема «Разобрать» (addmusic.js) ----------
// Пересланное копируется внутри Telegram: файл не скачивается и не заливается. Качаем только его начало — с тегами
const msgFile = async (id) => (await getMsg('g', id)).media.document;
export async function groupFile(id) {
  const d = await msgFile(id), at = d.attributes || [], fn = at.find((a) => a.className === 'DocumentAttributeFilename');
  return { name: (fn && fn.fileName) || '', voice: at.some((a) => a.className === 'DocumentAttributeAudio' && a.voice) };
}
// ссылка на файл в сообщении живёт недолго: устарела — берём сообщение заново
async function freshRef(id, f) {
  try { return await f(); } catch (e) { if (!/FILE_REFERENCE/.test(e.errorMessage || e.message || '')) throw e; msgMem.delete('g' + id); return f(); }
}
export const groupPart = (id, offset, limit) => freshRef(id, async () => {
  const d = await msgFile(id);
  return getPart(new Api.InputDocumentFileLocation({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference, thumbSize: '' }), d.dcId, offset, limit);
});
export const copyAudio = (id, topic, randomId) => freshRef(id, async () => {
  const d = await msgFile(id);
  await sendToGroup(new Api.InputMediaDocument({ id: new Api.InputDocument({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference }) }), '', topic, randomId, d);
});
export const copyPhoto = (id, message, topic, randomId) => freshRef(id, async () => {
  const p = (await getMsg('g', id)).media.photo;
  await sendToGroup(new Api.InputMediaPhoto({ id: new Api.InputPhoto({ id: p.id, accessHash: p.accessHash, fileReference: p.fileReference }) }), message, topic, randomId, p);
});
// какие из постов группы целы и лежат в этой теме (спрашиваем Telegram, а не свою память)
async function groupMsgs(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await retryPeer('g', (channel) => withTimeout(client.invoke(new Api.channels.GetMessages({ channel, id: ids.slice(i, i + 100).map((id) => new Api.InputMessageID({ id })) })), 20000, 'посты группы'));
    out.push(...(r.messages || []).filter((m) => m.className === 'Message'));
  }
  return out;
}
export const aliveIn = async (ids, topic) => (await groupMsgs(ids)).filter((m) => m.media && topicOf(m) === topic).map((m) => m.id);
// Удаляет только посты самого аккаунта плеера и только в этой теме. → что удалено
export async function deleteOwn(ids, topic) {
  const own = (await groupMsgs(ids)).filter((m) => m.out && topicOf(m) === topic).map((m) => m.id);
  for (let i = 0; i < own.length; i += 100) await retryPeer('g', (channel) => withTimeout(client.invoke(new Api.channels.DeleteMessages({ channel, id: own.slice(i, i + 100) })), 30000, 'удаление'));
  return own;
}
export async function createTopic(title) {
  if (!peers.g) throw new Error('нет группы «Моя музыка»');
  await retryPeer('g', (channel) => withTimeout(client.invoke(new Api.channels.CreateForumTopic({ channel, title, randomId: rid() })), 20000, 'новая тема'));
}
export const topicLink = async (id) => (peers.g ? 'https://t.me/c/' + peers.g.channelId + '/' + id : '');

// ---------- логи семьи ----------
const rid = () => BigInt(Date.now()) * BigInt(1000000) + BigInt(Math.floor(Math.random() * 1000000));
export async function logPost(text) {
  let peer = await lazyPeer('l');
  // без разбора разметки: в логе бывают * _ [ ]
  const send = () => withTimeout(client.invoke(new Api.messages.SendMessage({ peer, message: text, randomId: rid(), noWebpage: true, silent: true })), 20000, 'лог');
  try { await send(); }
  catch (e) { if (!badPeer(e)) throw e; forgetPeer('l'); peer = await lazyPeer('l'); await send(); }
}
// последние сообщения всех каналов логов: [{date, text}]
export async function logRead(limit = 300) {
  const out = [];
  for (const d of await logChannels()) {
    let off = 0;
    while (out.length < limit) {
      const page = await withTimeout(client.getMessages(d.entity, { limit: 100, offsetId: off }), 20000, 'логи');
      for (const m of page) if (m && m.message) out.push({ date: m.date, text: m.message });
      if (page.length < 100) break;
      off = page[page.length - 1].id;
    }
  }
  return out;
}
// старше days дней — удаляем (делает плеер владельца)
export async function logPrune(days = 14) {
  const cut = Math.floor(Date.now() / 1000) - days * 86400;
  let n = 0;
  for (const d of await logChannels()) {
    for (let i = 0; i < 10; i++) {
      const page = await withTimeout(client.getMessages(d.entity, { limit: 100, offsetDate: cut }), 20000, 'логи');
      const ids = page.filter((m) => m && m.date < cut && m.className === 'Message').map((m) => m.id);
      if (!ids.length) break;
      await withTimeout(client.invoke(new Api.channels.DeleteMessages({ channel: d.inputEntity || d.entity, id: ids })), 20000, 'логи');
      n += ids.length;
    }
  }
  if (n) log('логи семьи: удалено старых сообщений ' + n);
}

// размер фото в байтах (у «прогрессивного» — последний, полный)
const sizeBytes = (s) => (s.className === 'PhotoSizeProgressive' ? (s.sizes || []).slice(-1)[0] || 0 : s.size || 0);
function pickSize(sizes, big) {
  const ok = (sizes || []).filter((s) => s.className === 'PhotoSize' || s.className === 'PhotoSizeProgressive');
  // big — для полноэкранного плеера и страницы альбома: 800 px (x), иначе 1280 (y); big === 2 (компьютер) — наоборот; не больше 500 КБ (берём одним куском)
  if (big) { for (const t of big === 2 ? ['y', 'x'] : ['x', 'y']) { const s = ok.find((z) => z.type === t); if (s && sizeBytes(s) && sizeBytes(s) <= 500000) return s; } return null; }
  for (const t of ['m', 'x', 'y', 's']) { const s = ok.find((z) => z.type === t); if (s) return s; }
  return ok[ok.length - 1];
}

// Обложка: kind 'photo' (пост-обложка альбома) или 'doc' (миниатюра внутри аудиофайла).
// big — крупная (только у фото-постов: у миниатюры в аудиофайле больше 320 px не бывает); нет крупной — null
export async function cover(src, id, kind, big) {
  if (big && kind !== 'photo') return null;
  await yieldToNow();
  try { return await coverOnce(src, id, kind, big); }
  catch (e) { if (!/FILE_REFERENCE/.test(e.errorMessage || e.message || '')) throw e; msgMem.clear(); return coverOnce(src, id, kind, big); }
}
async function coverOnce(src, id, kind, big) {
  const m = await getMsgOrCopy(src, id);
  let loc, dc, sz;
  if (kind === 'photo') {
    const p = m.media.photo;
    if (!p) return null;
    sz = pickSize(p.sizes, big);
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

// вошёл в твинк сам (QR/номер), а не по ссылке-приглашению — значит, это владелец
export const viaFamily = () => !!(store.get('fam_via') || store.get('fam_link'));
export function logout() {
  store.del('dc_keys'); store.del('dc_files');
  store.del('fam_via'); store.del('fam_link'); store.del('fam_key'); store.del('fam_short'); store.del('tph_tok'); store.del('peer_m'); store.del('peer_h'); store.del('peer_a'); store.del('peer_b'); store.del('peer_l'); store.del('peer_c'); store.del('peer_g'); store.del('peer_k'); store.del('tg_dm'); store.del('fam_pending'); store.del('fam_tries'); store.del('fam_try_at'); store.del('fam_new');
  store.del('app_uid'); store.del('app_name'); store.del('app_link'); store.del('vlib_id'); store.del('vnow_id'); store.del('wl_id');
  store.del('tg_session'); store.del('api_id'); store.del('api_hash');
}
