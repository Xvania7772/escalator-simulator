// Связь с дата-центрами, где лежат файлы (отдельно от tg.js — чтобы проверять без сети).
// Файлы Telegram отдаёт по отдельному соединению с тем дата-центром, где они хранятся. GramJS для чужого
// дата-центра при каждом запуске (и после каждого переподключения) создаёт ключ заново: рукопожатие и перенос
// входа — 5–8 лишних запросов туда-обратно, их и ждала первая песня. Официальный веб-клиент эти ключи помнит —
// теперь помним и мы: localStorage `dc_keys` (рядом с `tg_session`, такая же тайна), не больше DC_MAX.
import { AuthKey } from 'telegram/crypto/AuthKey';
import { Api } from 'telegram/tl';
import { LAYER } from 'telegram/tl/AllTLObjects';
import { store, sleep } from './util.js';

const DC_MAX = 4; // всего их пять, один — основной
const INIT_WAIT = 5000;
const b64 = (b) => Buffer.from(b).toString('base64');

export function attachDc(client, log) {
  const sid = String(client.session.save() || '').slice(-16); // ключи годятся только своему входу
  const saved = () => { const o = store.json('dc_keys', null); return o && o.s === sid && o.k ? o.k : {}; };
  const save = (k) => (Object.keys(k).length ? store.setJson('dc_keys', { s: sid, k }) : store.del('dc_keys'));
  const main = () => client.session.dcId;
  const ready = new Map(); // дата-центр → готовый AuthKey (хеш считается не сразу)
  const breaking = new Map(), forgotAt = new Map();
  const loading = Promise.all(Object.entries(saved()).map(async ([dc, k]) => {
    try { const a = new AuthKey(); await a.setKey(Buffer.from(k, 'base64')); if (a.getKey().length === 256) ready.set(+dc, a); } catch (e) {}
  }));
  const keep = (dc, key) => {
    if (!key || key.length !== 256) return;
    const k = saved(), v = b64(key);
    if (k[dc] === v) return;
    delete k[dc];
    for (const old of Object.keys(k).slice(0, Math.max(0, Object.keys(k).length - DC_MAX + 1))) delete k[old];
    k[dc] = v;
    save(k);
  };
  const drop = (dc) => { ready.delete(dc); const k = saved(); if (k[dc]) { delete k[dc]; save(k); } };

  const create = client._createExportedSender.bind(client);
  const connect = client._connectSender.bind(client);
  const cleanup = client._cleanupExportedSender.bind(client);

  client._createExportedSender = (dc) => {
    const s = create(dc);
    const a = dc !== main() && ready.get(dc);
    if (a) {
      // setKey асинхронный, но от готового AuthKey копирует поля сразу
      s.authKey.setKey(a);
      s.fromSaved = true;
    }
    return s;
  };
  client._connectSender = async (sender, dc) => {
    await loading;
    if (dc === main()) return connect(sender, dc);
    if (!sender.fromSaved && !sender.authKey.getKey() && ready.get(dc)) { sender.authKey.setKey(ready.get(dc)); sender.fromSaved = true; }
    if (!sender.fromSaved) {
      const s = await connect(sender, dc);
      const a = new AuthKey(); a.setKey(s.authKey);
      ready.set(dc, a); keep(dc, a.getKey());
      return s;
    }
    // ключ запомнен: представляемся (версия протокола) — и можно качать. Сервер его забыл — делаем новый
    sender.fromSaved = false;
    let broke;
    const broken = new Promise((r) => { broke = () => r('broken'); });
    breaking.set(dc, broke);
    try {
      const s = await connect(sender, dc);
      const ir = client._initRequest;
      const init = Object.assign(Object.create(Object.getPrototypeOf(ir)), ir, { query: new Api.help.GetNearestDc() });
      const r = await Promise.race([s.send(new Api.InvokeWithLayer({ layer: LAYER, query: init })).then(() => 'ok', (e) => (/AUTH_KEY|401|404/.test(String((e && (e.errorMessage || e.message)) || e)) ? 'broken' : 'ok')), broken, sleep(INIT_WAIT).then(() => 'late')]);
      if (r !== 'broken') return s;
    } finally { breaking.delete(dc); }
    log('ДЦ ' + dc + ': запомненный ключ устарел — делаю новый');
    drop(dc);
    try { await sender.disconnect(); } catch (e) {}
    return client._connectSender(create(dc), dc);
  };
  // Telegram «забыл» ключ (−404)
  client._cleanupExportedSender = async (dc) => {
    if (dc !== main()) drop(dc);
    const b = breaking.get(dc);
    if (b) { b(); return undefined; } // ещё подключаемся — новый ключ сделает _connectSender
    if (dc !== main()) { dropSenders(client, dc, 'ключ дата-центра обновляется'); return undefined; } // иначе запросы висели бы до таймаута
    return cleanup(dc);
  };

  return {
    // вход на этом дата-центре больше не действует — ключ выбрасываем, следующий запрос сделает новый
    async forget(dc) {
      if (dc === main() || Date.now() - (forgotAt.get(dc) || 0) < 5000) return;
      forgotAt.set(dc, Date.now());
      log('ДЦ ' + dc + ': вход устарел — делаю новый');
      drop(dc);
      dropSenders(client, dc, 'ключ дата-центра обновляется');
    },
    hasKey: (dc) => dc === main() || ready.has(dc),
  };
}

// Закрыть файловые соединения. client.disconnect() в GramJS должен это делать, но перебирает Map как объект —
// и не закрывает ничего: старые соединения оставались жить, сами переподключались и заново запрашивали
// куски, которых уже никто не ждёт, — лишний расход лимита Telegram
export function dropSenders(client, only, why = 'disconnect') {
  const ps = client._exportedSenderPromises, ts = client._exportedSenderReleaseTimeouts;
  if (!ps) return 0;
  let n = 0;
  for (const [dc, p] of [...ps]) {
    if (only && dc !== only) continue;
    ps.delete(dc);
    if (ts && ts.get(dc)) { clearTimeout(ts.get(dc)); ts.delete(dc); }
    n++;
    Promise.resolve(p).then((s) => {
      if (!s) return;
      s.userDisconnected = true;
      for (const st of s._pendingState.values()) { try { st.reject(new Error(why)); } catch (e) {} }
      s._pendingState.clear();
      return s.disconnect();
    }).catch(() => {});
  }
  return n;
}

// ---------- дата-центры, откуда последнее время шла музыка: к ним подключаемся сразу при запуске ----------
const RECENT = 2;
export const recentDcs = () => (store.get('dc_files') || '').split(',').map(Number).filter((x) => x > 0 && x < 10).slice(0, RECENT);
export function usedDc(dc) {
  const a = recentDcs();
  if (!dc || a[0] === dc) return;
  store.set('dc_files', [dc, ...a.filter((x) => x !== dc)].slice(0, RECENT).join(','));
}

// ---------- сеть ----------
let lies = false; // «сети нет», а Telegram отвечает (бывает на компьютере с VPN) — больше этому не верим
const offline = () => !lies && typeof navigator !== 'undefined' && navigator.onLine === false;
export const netOk = () => { if (offline()) lies = true; };
// Сети нет (тоннель, самолёт) — ждём, а не тратим попытки. true — ждали. Телефон иногда ошибается, что сети нет,
// поэтому не дольше maxMs: потом всё равно пробуем
export async function netWait(maxMs = 8000, alive = () => true) {
  if (!offline()) return false;
  const end = Date.now() + maxMs;
  while (offline() && alive() && Date.now() < end) await sleep(250);
  return true;
}
// пауза до повтора; появилась сеть — сразу
export function backoff(ms) {
  if (typeof window === 'undefined') return sleep(ms);
  return new Promise((res) => {
    const done = () => { clearTimeout(t); window.removeEventListener('online', done); res(); };
    const t = setTimeout(done, ms);
    window.addEventListener('online', done);
  });
}
