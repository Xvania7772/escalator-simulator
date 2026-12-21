// Лог каждого плеера семьи уходит в закрытый канал твинка «Vinyl · логи» — владелец читает его в настройках.
// Нужен, чтобы понять, что случилось у человека (зависло в машине и т. п.), не прося его копировать лог.
// На телефоне ничего не хранится: в памяти — только номер последней отправленной строки.
import { log, logSince, onLog, prevCut, prevUnsentTail, sessInfo, markSent, store, UNAME, UID, tg, isStandalone, isIOS } from './util.js';

const PART = 3800;          // лимит сообщения Telegram — 4096
const MAX_PARTS = 8;        // за раз не больше; лог в памяти и так ≤ 600 строк
const tag = Math.random().toString(36).slice(2, 7);
let api = null, sent = 0, part = 0, busy = false, lastAt = 0, soonT = null, prevDone = false, playing = () => false;

export const remoteLogOn = () => store.get('rlog') !== '0';
// номера пользователей Telegram в отправленный лог не попадают
const redact = (s) => { s = s.replace(/(\bid\s*:?\s*|пользователь:\s*)-?\d{5,}/gi, '$1…'); return UID.length > 4 ? s.split(UID).join('…') : s; };

function head(extra, tg2, ver) {
  const p = tg ? tg.platform : isStandalone() ? (isIOS ? 'приложение-ios' : 'приложение') : 'браузер';
  return '#' + (tg2 || tag) + ' ' + (UNAME || 'без имени') + ' · v' + (ver || window.APP_VER || '?') + ' · ' + p + (extra ? ' · ' + extra : '');
}
let unsentDone = false;
function chunks(lines) {
  const out = [];
  let cur = '';
  for (const l of lines) {
    const x = l.length > PART ? l.slice(0, PART) : l;
    if (cur && cur.length + 1 + x.length > PART) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + x;
  }
  if (cur) out.push(cur);
  return out;
}

async function flush(why) {
  if (!api || busy || !remoteLogOn()) return;
  busy = true;
  try {
    // лог оборвавшегося прошлого запуска — ради него всё и затевалось
    const prev = prevCut();
    if (prev && !prevDone) {
      for (const c of chunks(redact(prev).split('\n')).slice(-MAX_PARTS)) await api.logPost(head('ОБОРВАВШИЙСЯ прошлый запуск') + '\n' + c);
      prevDone = true;
    }
    // хвост прошлого запуска, который не успел уйти — с меткой того запуска, чтобы в списке он встал к нему
    const un = prevUnsentTail();
    if (un && !unsentDone) {
      const when = un.when ? new Date(un.when).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      const ex = 'конец запуска' + (when ? ' (до ' + when + ')' : '') + ' — дошёл при следующем открытии';
      for (const c of chunks(un.lines.map(redact)).slice(-MAX_PARTS)) await api.logPost(head(ex, un.tag || tag + 'p', un.ver) + '\n' + c);
      unsentDone = true;
    }
    const s = logSince(sent);
    if (!s.lines.length) return;
    let cs = chunks(s.lines.map(redact));
    let skipped = s.skipped;
    if (cs.length > MAX_PARTS) { cs = cs.slice(-MAX_PARTS); skipped = -1; }
    for (let i = 0; i < cs.length; i++) {
      part++;
      const note = i === 0 && skipped ? (skipped > 0 ? 'пропущено строк: ' + skipped + '\n' : 'начало пропущено\n') : '';
      await api.logPost(head('часть ' + part + (why ? ', ' + why : '')) + '\n' + note + cs[i]);
    }
    sent = s.n; markSent(sent);
    lastAt = Date.now();
  } catch (e) {
    // не вышло — отправим вместе со следующими строками. В лог не пишем, чтобы не плодить строки
    lastAt = Date.now() - 4 * 60000; // повтор не раньше чем через минуту
    console.warn('лог владельцу:', e);
  } finally { busy = false; }
}
function soon(ms, why) { if (!soonT) soonT = setTimeout(() => { soonT = null; flush(why); }, ms); }

// isPlaying — играет ли музыка (в фоне шлём чаще: если iOS закроет плеер, хвост уже будет у владельца)
export function startRemoteLog(backend, isPlaying) {
  api = backend; playing = isPlaying || playing;
  if (!remoteLogOn()) return;
  sessInfo(tag, window.APP_VER || '');
  // первая часть — через 10 с (было 60): короткий запуск, закрытый крестиком, иначе не доходил вовсе —
  // iOS при закрытии мини-приложения не всегда сообщает плееру «свернули»
  soon(prevCut() || prevUnsentTail() ? 3000 : 10000, 'старт');
  // сбой — отправляем быстро
  onLog((m) => { if (/⚠|ОШИБКА|JS-ошибка|Promise-ошибка|зависла|не кнопкой|прервала система/.test(m)) soon(15000, 'сбой'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && Date.now() - lastAt > 3000) flush('свернули'); });
  window.addEventListener('pagehide', () => flush('закрыли')); // успеет не всегда, но часто
  setInterval(() => {
    const gap = Date.now() - lastAt;
    if (gap > (document.hidden && playing() ? 5 : 15) * 60000) flush('');
  }, 60000);
  // владелец заодно чистит старое
  if (backend.isOwner && backend.isOwner()) setTimeout(() => backend.logPrune().catch((e) => log('логи семьи: чистка — ' + (e.errorMessage || e.message))), 90000);
}
export const flushNow = () => flush('вручную');

// ---------- чтение (владелец) ----------
// сообщения → запуски: [{tag, who, ver, plat, from, to, cut, text}], новые сверху
export function groupLogs(msgs) {
  const by = new Map();
  for (const m of msgs.slice().sort((a, b) => a.date - b.date)) {
    const nl = m.text.indexOf('\n');
    const h = nl < 0 ? m.text : m.text.slice(0, nl), body = nl < 0 ? '' : m.text.slice(nl + 1);
    const r = /^#(\w+) (.*?) · v(\S+) · (\S+)(?: · (.*))?$/.exec(h);
    if (!r) continue;
    const cut = /ОБОРВАВШИЙСЯ/.test(r[5] || '');
    const key = r[1] + (cut ? ':prev' : '');
    let g = by.get(key);
    if (!g) by.set(key, g = { tag: r[1], who: r[2], ver: r[3], plat: r[4], from: m.date, to: m.date, cut, parts: [] });
    g.to = m.date;
    g.parts.push(body);
  }
  return [...by.values()].map((g) => ({ ...g, text: g.parts.join('\n'), warn: g.cut || g.parts.some((p) => /⚠|ОШИБКА|JS-ошибка/.test(p)) })).sort((a, b) => b.to - a.to);
}
