// Рабочий аккаунт — второй Telegram-аккаунт для архивов, каталога и копии. Плеер семьи остаётся на твинке:
// у Telegram лимит скорости загрузки на аккаунт, и тяжёлые загрузки архивов больше не отнимают его у семьи.
//   node work.mjs --login   — войти во второй аккаунт (номер, код из Telegram, пароль, если есть) и записать ключ
//                             TG_WORK в keys.txt (путь — KEYS_FILE). Ключ на экран не выводится.
//   node work.mjs           — привязка (можно запускать сколько угодно раз): твинк приглашает рабочий аккаунт
//                             админом в «Vinyl · каталог», «Vinyl · копия», «Vinyl · архивы»; рабочий вступает
//                             в каналы-источники и чат обсуждений. Нужны оба ключа: TG_INDEXER и TG_WORK.
// В вывод — только названия каналов и итог, никаких номеров и ключей.
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import readline from 'node:readline';
import fs from 'node:fs';
import { parseKey, SOURCES } from './index.mjs';

const DC_IP = { 1: '149.154.175.53', 2: '149.154.167.51', 3: '149.154.175.100', 4: '149.154.167.91', 5: '91.108.56.130' };
const say = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);
const errOf = (e) => (e && (e.errorMessage || e.message)) || String(e);
export const WORK_DEVICE = 'Vinyl · работа';
// каталог — последним: если ссылка не сработает, твинк найдёт второй аккаунт в уже привязанных каналах
const CHANNELS = ['Vinyl · архивы', 'Vinyl · копия', 'Vinyl · каталог'];

async function open(key, device) {
  const ss = new StringSession(key.session);
  ss.setDC(ss.dcId, DC_IP[ss.dcId], 443);
  const c = new TelegramClient(ss, key.apiId, key.apiHash, { connectionRetries: 5, floodSleepThreshold: 60, deviceModel: device, systemVersion: 'ПК', appVersion: '1.0' });
  c.setLogLevel('none');
  await c.connect();
  if (!(await c.checkAuthorization())) throw new Error('ключ ' + (device === WORK_DEVICE ? 'TG_WORK' : 'TG_INDEXER') + ' не работает (вход отключён?)');
  return c;
}

// ключ в том же формате, что «Ключ для индексатора» (его читает parseKey)
function packKey(apiId, apiHash, session) {
  const head = Buffer.alloc(21);
  head[0] = 5; head.writeUInt32BE(apiId, 1); Buffer.from(apiHash, 'hex').copy(head, 5);
  return Buffer.concat([head, Buffer.from(session.slice(1), 'base64')]).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------- вход ----------
function ask(q, hidden) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.startsWith(q)) rl.output.write(q); else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n'); };
    rl.question(q, (a) => { rl.close(); res(a.trim()); });
  });
}
async function login() {
  const file = process.env.KEYS_FILE;
  if (!file) throw new Error('не задан KEYS_FILE');
  if (!process.env.TG_INDEXER) throw new Error('в keys.txt нет TG_INDEXER — он нужен (с него берутся данные приложения, и с ним сравниваем)');
  const tk = parseKey(process.env.TG_INDEXER);
  console.log('Вход во ВТОРОЙ аккаунт Telegram (не в твинк, на котором плеер семьи).');
  console.log('Код придёт в Telegram этого аккаунта — например, в Telegram Desktop, где он открыт.\n');
  const c = new TelegramClient(new StringSession(''), tk.apiId, tk.apiHash, { connectionRetries: 5, deviceModel: WORK_DEVICE, systemVersion: 'ПК', appVersion: '1.0' });
  c.setLogLevel('none');
  await c.start({
    phoneNumber: () => ask('Номер телефона второго аккаунта (+7…): '),
    phoneCode: () => ask('Код из Telegram: '),
    password: () => ask('Облачный пароль (двухэтапная проверка; ввод не виден): ', true),
    onError: (e) => { console.log('Ошибка: ' + errOf(e)); return false; },
  });
  const me = await c.getMe();
  const tw = await open(tk, 'Vinyl · индексатор');
  const twMe = await tw.getMe();
  await tw.disconnect();
  if (String(me.id) === String(twMe.id)) {
    try { await c.invoke(new Api.auth.LogOut()); } catch (e) {}
    throw new Error('это тот же аккаунт, что и твинк. Нужен другой аккаунт — вход отменён');
  }
  const key = packKey(tk.apiId, tk.apiHash, c.session.save());
  await c.disconnect();
  let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  text = /^\s*TG_WORK\s*=.*$/m.test(text) ? text.replace(/^\s*TG_WORK\s*=.*$/m, 'TG_WORK=' + key) : text.replace(/\s*$/, '\n') + '# Второй аккаунт (вход — login2.cmd). Никому не показывать.\nTG_WORK=' + key + '\n';
  fs.writeFileSync(file, text);
  say('вошли во второй аккаунт, ключ TG_WORK записан в keys.txt (на экран не выводится). Дальше — привязка к каналам');
}

// ---------- привязка ----------
async function findUser(tw, ch, me) {
  const parts = await tw.getParticipants(ch, { limit: 200 });
  return parts.find((p) => String(p.id) === String(me.id)) || null;
}
// Вступить в канал твинка. Сначала — по одноразовой ссылке-приглашению (без срока: срок считается по часам
// компьютера, и с «Vinyl · каталог» ссылка оказалась «истёкшей» — INVITE_HASH_EXPIRED). Не вышло — твинк
// добавляет сам, найдя второй аккаунт в другом своём канале, куда тот уже вступил
async function join(tw, wk, ch, t, me, chans) {
  let last = null;
  for (let a = 1; a <= 2; a++) {
    let link = null;
    try {
      // вторая попытка — ссылка без ограничения числа вступлений (одноразовая бывает «истёкшей» сразу); отзывается ниже
      const inv = await tw.invoke(new Api.messages.ExportChatInvite(a === 1 ? { peer: ch, usageLimit: 1, title: WORK_DEVICE } : { peer: ch, title: WORK_DEVICE }));
      link = inv.link;
      await wk.invoke(new Api.messages.ImportChatInvite({ hash: link.split('/').pop().replace(/^\+/, '') }));
      say(t + ': второй аккаунт вступил');
      return;
    } catch (e) {
      last = e;
      if (/ALREADY/.test(errOf(e))) return;
      say(t + ': по ссылке не вышло (' + errOf(e) + ')' + (a === 1 ? ', ещё раз' : ''));
    } finally {
      // ссылку — отозвать, чтобы не висела
      if (link) try { await tw.invoke(new Api.messages.EditExportedChatInvite({ peer: ch, link, revoked: true })); } catch (e) {}
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  for (const [name, other] of Object.entries(chans)) {
    if (other === ch) continue;
    let u = null;
    try { u = await findUser(tw, other, me); } catch (e) {}
    if (!u) continue;
    await tw.invoke(new Api.channels.InviteToChannel({ channel: ch, users: [u] }));
    say(t + ': второй аккаунт добавлен твинком (нашёлся в «' + name + '»)');
    return;
  }
  throw last || new Error('не вступил');
}
export async function link() {
  if (!process.env.TG_INDEXER || !process.env.TG_WORK) throw new Error('нужны оба ключа: TG_INDEXER и TG_WORK');
  const tw = await open(parseKey(process.env.TG_INDEXER), 'Vinyl · индексатор');
  const wk = await open(parseKey(process.env.TG_WORK), WORK_DEVICE);
  try {
    const me = await wk.getMe();
    if (String(me.id) === String((await tw.getMe()).id)) throw new Error('TG_WORK — тот же аккаунт, что и твинк');
    const mine = new Set();
    for await (const d of wk.iterDialogs({})) if (d.isChannel) mine.add(String(d.entity.id));
    const chans = {};
    for await (const d of tw.iterDialogs({})) if (d.isChannel && CHANNELS.includes(d.title) && !chans[d.title]) chans[d.title] = d.entity;
    let bad = 0;
    // Не вышло по ссылке — твинк добавляет второй аккаунт сам, найдя его в другом своём канале. Поэтому неудачные
    // каналы — ещё раз в конце: к тому времени второй аккаунт уже в остальных («Vinyl · архивы» шёл первым, и найти
    // его было ещё негде — INVITE_HASH_EXPIRED и стоп, хотя каталог и копия потом привязались)
    const order = [...CHANNELS], tried = new Set();
    for (let k = 0; k < order.length; k++) {
      const t = order[k];
      const ch = chans[t];
      if (!ch) { say(t + ': у твинка такого канала нет — пропускаю'); continue; }
      try {
        if (!mine.has(String(ch.id))) await join(tw, wk, ch, t, me, chans);
        // твинк узнаёт второй аккаунт среди участников канала (иначе у него нет ключа доступа к этому пользователю)
        const u = await findUser(tw, ch, me);
        if (!u) throw new Error('второго аккаунта не видно среди участников');
        try {
          await tw.invoke(new Api.channels.EditAdmin({ channel: ch, userId: u, rank: '',
            adminRights: new Api.ChatAdminRights({ postMessages: true, editMessages: true, deleteMessages: true, inviteUsers: true }) }));
          say(t + ': второй аккаунт — админ');
        } catch (e) { if (!/NOT_MODIFIED/.test(errOf(e))) throw e; say(t + ': уже админ'); }
      } catch (e) {
        if (!tried.has(t)) { tried.add(t); order.push(t); say(t + ': пока не вышло (' + errOf(e) + ') — попробую ещё раз после остальных'); }
        else { bad++; say(t + ': НЕ ВЫШЛО — ' + errOf(e)); }
      }
    }
    // каналы-источники (открытые) и чат обсуждений clubfanlossless
    for (const name of [...new Set(SOURCES.filter((s) => s.channel).map((s) => s.channel))]) {
      try { await wk.invoke(new Api.channels.JoinChannel({ channel: name })); say(name + ': вступил'); }
      catch (e) { if (!/ALREADY/.test(errOf(e))) { bad++; say(name + ': НЕ ВЫШЛО — ' + errOf(e)); } }
    }
    for (const name of [...new Set(SOURCES.filter((s) => s.chat).map((s) => s.channel))]) {
      try {
        const full = await wk.invoke(new Api.channels.GetFullChannel({ channel: name }));
        const id = String(full.fullChat.linkedChatId || '');
        const c = (full.chats || []).find((x) => String(x.id) === id);
        if (!c) throw new Error('у канала нет чата обсуждений');
        if (c.left) { await wk.invoke(new Api.channels.JoinChannel({ channel: new Api.InputChannel({ channelId: c.id, accessHash: c.accessHash }) })); say(name + ' (чат): вступил'); }
      } catch (e) { if (!/ALREADY/.test(errOf(e))) { bad++; say(name + ' (чат): НЕ ВЫШЛО — ' + errOf(e)); } }
    }
    if (bad) throw new Error('привязка не закончена: ' + bad + ' шт. — см. строки «НЕ ВЫШЛО»');
    say('привязка готова: архивы, каталог и копия идут со второго аккаунта');
  } finally {
    try { await tw.disconnect(); } catch (e) {}
    try { await wk.disconnect(); } catch (e) {}
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  (process.argv.includes('--login') ? login() : link())
    .then(() => process.exit(0))
    .catch((e) => { console.log('ОШИБКА: ' + errOf(e)); process.exit(1); });
}
