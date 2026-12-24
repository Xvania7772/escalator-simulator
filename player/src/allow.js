// Список тех, кого владелец пустил в плеер. Лежит в «Избранном» твинка: одно сообщение `#vallow` (пишет только владелец)
// и по одному `#vask` на каждого, кто ждёт ответа. Номеров Telegram нет — только метка-хеш (libsync.js, personTag) и имя.
// Сервера у плеера нет, поэтому проверка идёт на телефоне человека. По-настоящему закрывает вход отключение его входа в твинк
// («Закрыть» в «Семье» делает и это) и «Сменить код».
export const OK_MAX = 60, NO_MAX = 20, ASK_MAX = 20, NAME_MAX = 24; // список должен влезать в одно сообщение (4096 знаков)
const LIST = '#vallow\n', ASK = '#vask\n';
export const cutName = (s) => Array.from(String(s || '').replace(/["\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('');
const isTag = (t) => typeof t === 'string' && /^[0-9a-f]{16}$/.test(t);
const pairs = (l, max) => (Array.isArray(l) ? l : []).filter((x) => Array.isArray(x) && isTag(x[0])).map((x) => [x[0], cutName(x[1])]).slice(-max);
export const cleanList = (o) => ({ on: o && o.on === 0 ? 0 : 1, since: Math.max(0, +(o && o.since) || 0), ok: pairs(o && o.ok, OK_MAX), no: pairs(o && o.no, NO_MAX) });
export const newList = (since, me) => cleanList({ on: 1, since, ok: me ? [me] : [], no: [] });

// Кого пускаем: 'ok' — пускаем; 'old' — вход создан до появления списка, пускаем и записываем; 'wait' — ждёт ответа; 'no' — закрыто.
// created — когда Telegram создал вход этого устройства (сек), shared — сидит на общем входе из кода, своего ещё нет
export function verdict(list, tag, { created = 0, shared = false, ask = null } = {}) {
  if (!list || !list.on) return 'ok';
  if (list.no.some((x) => x[0] === tag)) return 'no';
  if (list.ok.some((x) => x[0] === tag)) return 'ok';
  if (!shared && created && created < list.since) return 'old';
  if (ask && ask.old) return 'old'; // тот же человек, другое устройство: телефон уже записался как «был раньше»
  return 'wait';
}
const without = (l, tag) => l.filter((x) => x[0] !== tag);
export function put(list, tag, name, open) {
  const l = cleanList(list), ok = without(l.ok, tag), no = without(l.no, tag);
  if (open && ok.length >= OK_MAX) throw new Error('в списке уже ' + OK_MAX + ' человек');
  (open ? ok : no).push([tag, cutName(name)]);
  return cleanList({ ...l, ok, no });
}
// четыре знака, одинаковые на экране человека и у владельца: по телефону можно сверить, что просит именно он
export const askMark = (tag) => tag.slice(0, 4).toUpperCase();
// какие входы твинка — этого человека. Имя совпало с другим разрешённым — не трогаем: можно отключить не того
export function loginsOf(logins, name, others) {
  const n = cutName(name);
  if (!n || others.some((x) => x[1] === n)) return [];
  return logins.filter((l) => !l.current && cutName(l.name.replace(/ · приложение$/, '')) === n);
}

// предел сообщения Telegram — 4096 знаков: если людей много и имена длинные, имена короче
export function listText(l) {
  const c = cleanList(l), full = LIST + JSON.stringify(c);
  if (full.length <= 4000) return full;
  const cut = (p) => p.map(([t, n]) => [t, Array.from(n).slice(0, 8).join('')]);
  return LIST + JSON.stringify({ ...c, ok: cut(c.ok), no: cut(c.no) });
}
export const askText = (tag, a) => ASK + tag + '\n' + JSON.stringify({ n: cutName(a.n), u: String(a.u || '').replace(/\W/g, '').slice(0, 32), t: a.t, ...(a.old ? { old: 1 } : {}) });
export function readList(text) {
  if (!text || !text.startsWith(LIST)) return null;
  try { return cleanList(JSON.parse(text.slice(LIST.length))); } catch (e) { return null; }
}
export function readAsk(text) {
  if (!text || !text.startsWith(ASK)) return null;
  const [tag, ...rest] = text.slice(ASK.length).split('\n');
  if (!isTag(tag)) return null;
  try { const o = JSON.parse(rest.join('\n')); return { tag, n: cutName(o.n), u: String(o.u || '').replace(/\W/g, '').slice(0, 32), t: +o.t || 0, old: o.old === 1 }; } catch (e) { return null; }
}
// msgs: { search(слово) → [{id, text}], get(id) → {id, text}|null, send(text) → id, edit(id, text), del(ids) }
export function allowStore(msgs, store) {
  let id = +(store.get('wl_id') || 0);
  async function find() {
    if (id) { const m = await msgs.get(id), l = m && readList(m.text); if (l) return l; id = 0; }
    // два устройства владельца могли завести список одновременно — верим самому первому
    const all = (await msgs.search('#vallow')).map((m) => ({ id: m.id, l: readList(m.text) })).filter((x) => x.l).sort((a, b) => a.id - b.id);
    if (!all.length) { store.del('wl_id'); return null; }
    id = all[0].id; store.set('wl_id', String(id));
    return all[0].l;
  }
  const asks = async () => (await msgs.search('#vask')).map((m) => ({ id: m.id, ...readAsk(m.text) })).filter((a) => a.tag).sort((a, b) => a.id - b.id);
  return {
    pull: find,
    async push(l) {
      if (!id) await find();
      if (id) { await msgs.edit(id, listText(l)); return; }
      id = await msgs.send(listText(l)); if (id) store.set('wl_id', String(id));
    },
    asks,
    async ask(tag, a) { if (!(await asks()).some((x) => x.tag === tag)) await msgs.send(askText(tag, a)); },
    async drop(tag) { const ids = (await asks()).filter((x) => x.tag === tag).map((x) => x.id); if (ids.length) await msgs.del(ids); },
  };
}
