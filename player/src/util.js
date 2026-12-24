export const $ = (id) => document.getElementById(id);
export const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData !== undefined ? window.Telegram.WebApp : null;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- лог ----------
const t0 = performance.now();
const lines = [];
let logEl = null, logN = 0, logHook = null; // logN — сколько строк записано за запуск (для отправки владельцу)
export function log(m) {
  const s = ((performance.now() - t0) / 1000).toFixed(1).padStart(6) + ' с' + (document.hidden ? ' [фон]' : '      ') + ' ' + m;
  lines.push(s); logN++;
  if (lines.length > 600) lines.splice(0, 100);
  if (logHook) try { logHook(m); } catch (e) {}
  sessSoon();
  if (logEl) { logEl.textContent = logText(); logEl.scrollTop = logEl.scrollHeight; }
}
// строки лога после n-й (сколько их уже отправлено); skipped — сколько вытеснено, пока не отправили
export function logSince(n) { const first = logN - lines.length, from = Math.max(n, first); return { lines: lines.slice(from - first), n: logN, skipped: from - n }; }
export function onLog(f) { logHook = f; }
// лог оборвавшегося прошлого запуска (пусто, если тот запуск закончился нормально)
export const prevCut = () => prevLog;
export function attachLog(el) { logEl = el; el.textContent = logText(); }
export function logText() { return (prevLog ? '--- лог прошлого запуска (оборвался) ---\n' + prevLog + '\n--- текущий запуск ---\n' : '') + lines.join('\n'); }

// ---------- «чёрный ящик» ----------
// Если iOS убивает страницу (обычно — нехватка памяти), JS не успевает ничего сказать.
// Поэтому храним хвост лога и текущий экран в localStorage; при следующем запуске видно, где оборвалось.
// open=true — страница была на экране; при уходе в фон / закрытии ставим false (это не сбой).
// playing=true — играла музыка. Если страницу убили в фоне посреди музыки (экран заблокирован), open=false,
// но playing=true и закрытия (pagehide) не было — это тоже обрыв, лог того запуска показываем.
const TAIL = 150; // строк хвоста в localStorage (~20 КБ)
let sess = { open: true, view: '', t: 0, playing: false }, sessT = null, prevLog = '', prevUnsent = null;
function sessSave() {
  clearTimeout(sessT); sessT = null;
  sess.t = Date.now(); sess.n = logN;
  try { localStorage.setItem('sess', JSON.stringify(sess)); localStorage.setItem('sesslog', lines.slice(-TAIL).join('\n')); } catch (e) {}
}
// для «Логов семьи»: метка запуска и сколько строк уже ушло владельцу. Не ушедший хвост (песня зависла,
// iPhone усыпил плеер, его закрыли — и последние строки так и не отправились) досылается при следующем запуске
export function sessInfo(tag, ver) { sess.tag = tag; sess.ver = ver; sessSoon(); }
export function markSent(n) { sess.sent = n; sessSoon(); }
export const prevUnsentTail = () => prevUnsent;
function sessSoon() { if (!sessT) sessT = setTimeout(sessSave, 3000); }
// экран, который сейчас открывается: пишем сразу — если на нём упадёт, будем знать где
export function crumb(view) { sess.view = view; sessSave(); }
try {
  const p = JSON.parse(localStorage.getItem('sess') || 'null');
  const ago = p ? Math.round((Date.now() - p.t) / 60000) : 0;
  const agoS = (ago < 1 ? 'только что' : ago + ' мин назад') + (p && p.t ? ', в ' + new Date(p.t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '') + (p && p.what ? '; играло ' + p.what : '');
  if (p && p.open) {
    prevLog = localStorage.getItem('sesslog') || '';
    setTimeout(() => log('⚠ прошлый запуск оборвался внезапно (' + agoS + ', экран: ' + (p.view || '?') + ') — iOS закрыл плеер или его смахнули из списка приложений (отличить нельзя); лог того запуска — в начале'), 0);
  } else if (p && p.playing && ago < 12 * 60) {
    prevLog = localStorage.getItem('sesslog') || '';
    setTimeout(() => log('⚠ прошлый запуск оборвался, когда музыка играла в фоне (последний признак жизни — ' + agoS + ') — iOS усыпил или закрыл плеер, либо его смахнули (отличить нельзя); лог того запуска — в начале'), 0);
  } else if (p && ago < 7 * 24 * 60) {
    // закончился «нормально», но владельцу ушло не всё: досылаем хвост. Версии до 11.12 счёт не вели —
    // тогда весь сохранённый хвост (один раз)
    const all = (localStorage.getItem('sesslog') || '').split('\n').filter(Boolean);
    const left = p.tag ? Math.min(all.length, (p.n || 0) - (p.sent || 0)) : all.length;
    if (left > 0) prevUnsent = { tag: p.tag || '', ver: p.ver || '', lines: all.slice(-left), when: p.t };
  }
} catch (e) {}
document.addEventListener('visibilitychange', () => { sess.open = !document.hidden; sessSave(); });
// плеер закрыли сами — это не обрыв
window.addEventListener('pagehide', () => { sess.open = false; sess.playing = false; sessSave(); });
// играет ли музыка; пока играет — раз в 30 с отмечаемся, чтобы было видно, когда плеер перестал жить
// what — что и на какой секунде играло: по нему после обрыва видно, умер плеер посреди песни или на переходе
export function aliveMark(playing, what) {
  if (what != null) sess.what = what;
  if (sess.playing !== playing || (playing && Date.now() - sess.t > (document.hidden ? 10000 : 30000))) { sess.playing = playing; sessSave(); }
}
window.addEventListener('pagehide', () => { sess.open = false; sessSave(); });
sess.open = !document.hidden;
sessSave();

// ---------- кто открыл приложение ----------
// У каждого члена семьи свой Telegram — свои лайки, плейлисты, история
// Отдельное приложение (экран «Домой», applink.js): Telegram не скажет, кто это, — человек известен по коду, которым
// подключили приложение (app_uid), имя приходит вместе с лайками (app_name)
const ls0 = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
export const APP = !tg && !!ls0('app_uid');
export const UID = String((tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id) || (!tg && ls0('app_uid')) || 'anon');
export const UNAME = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.first_name) || (!tg && ls0('app_name')) || '';
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// открыто значком с экрана «Домой», а не во вкладке
export const isStandalone = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches; } catch (e) { return false; } };

// ---------- localStorage ----------
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  json(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
  setJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
// Посты, удалённые из канала или группы («c750738»): не запрашиваем их снова и не показываем.
// Не больше GONE_MAX записей (~30 КБ), старые вытесняются. См. player/CACHE.md
const GONE_MAX = 3000;
const goneArr = store.json('gone', []);
const goneSet = new Set(goneArr);
export const isGone = (k) => goneSet.has(k);
// номера удалённых постов одного источника — для сборки каталога (без склейки строки на каждый трек)
export function goneIds(src) { const out = new Set(); for (const k of goneSet) if (k[0] === src && k.length > 1) out.add(+k.slice(1)); return out; }
export function markGone(k) {
  if (goneSet.has(k)) return;
  goneSet.add(k); goneArr.push(k);
  while (goneArr.length > GONE_MAX) goneSet.delete(goneArr.shift());
  store.setJson('gone', goneArr);
}
// пост нашёлся в копии каналов — снова показываем
export function unGone(k) {
  if (!goneSet.has(k)) return;
  goneSet.delete(k);
  const i = goneArr.indexOf(k); if (i >= 0) goneArr.splice(i, 1);
  store.setJson('gone', goneArr);
}
// Личные ключи: «hist» → «hist@<id>». Старые общие данные один раз переезжают к первому пользователю
export function ukey(k) {
  const uk = k + '@' + UID;
  try {
    if (localStorage.getItem(uk) == null && localStorage.getItem(k) != null) {
      const claim = localStorage.getItem('legacy_owner');
      if (!claim || claim === UID) { localStorage.setItem('legacy_owner', UID); localStorage.setItem(uk, localStorage.getItem(k)); }
    }
  } catch (e) {}
  return uk;
}

// ---------- строки ----------
// Простые имена (латиница/кириллица/цифры через одиночные пробелы) — без тяжёлой юникод-замены:
// при сборке каталога norm зовут сотни тысяч раз. Результат тот же, что у общего пути.
const NORM_SIMPLE = /^[a-z0-9а-яё]+(?: [a-z0-9а-яё]+)*$/;
export function norm(s) {
  s = (s || '').toLowerCase();
  if (NORM_SIMPLE.test(s)) return s.indexOf('ё') < 0 ? s : s.replace(/ё/g, 'е');
  return s.replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export function fmtDur(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x;
}
export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return n + ' ' + (a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? few : many);
}
export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- DOM ----------
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
  }
  return e;
}

export function haptic(kind = 'light') {
  try { tg && tg.HapticFeedback && tg.HapticFeedback.impactOccurred(kind); } catch (e) {}
}

// Общий флаг: плеер грузит трек — фоновые задачи уступают сеть
export const busy = { loading: false };
export function withTimeout(p, ms, what) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('таймаут: ' + what)), ms); })]).finally(() => clearTimeout(t));
}
// «На весь экран»: своя настройка у каждого устройства; если не трогали — на телефоне да, на компьютере окно
export const isPhone = () => (tg ? /^(android|ios)$/.test(tg.platform || '') : isIOS || /Android/.test(navigator.userAgent));
export const fsOn = () => { const v = store.get('fullscreen'); return v ? v !== '0' : isPhone(); };
