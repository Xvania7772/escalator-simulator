// Выравнивание громкости: все треки — к одной громкости (−16 LUFS, как Apple Music).
// Работа идёт в фоновом потоке (flacw.js) прямо над байтами FLAC, без Web Audio — звук играет обычный <audio>,
// поэтому экран блокировки и CarPlay ведут себя как раньше.
import { store, log } from './util.js';

// По умолчанию выключено (подозрение в зависаниях в машине и нагреве, 10.12). Новый ключ — чтобы выключилось у всех
export const levelOn = () => store.get('level2') === '1';

// Громкость уже измеренных треков: ключ трека → [LUFS×10, пик×1000]. Не больше MAX записей, старые вытесняются.
const MAX = 5000;
const MAX_BYTES = 100 * 1048576;
let known = null, saveT = null;
function loadKnown() { if (!known) { known = new Map(Object.entries(store.json('lufs', {}))); } return known; }
function remember(key, lufs, peak) {
  const k = loadKnown();
  k.delete(key);
  k.set(key, [Math.round(lufs * 10), Math.round(peak * 1000)]);
  while (k.size > MAX) k.delete(k.keys().next().value);
  clearTimeout(saveT);
  saveT = setTimeout(() => store.setJson('lufs', Object.fromEntries(k)), 3000);
}
function knownOf(key) { const v = loadKnown().get(key); return v ? [v[0] / 10, v[1] / 1000] : null; }

// Два фоновых потока: [0] — только для трека, который сейчас включают, [1] — для предзагрузки следующих.
// Иначе текущий трек ждёт в очереди, пока перекодируются следующие (было до минуты тишины).
const WS = [null, null];
let broken = false, seq = 0;
const jobs = new Map();
function worker(n) {
  if (broken) return null;
  if (WS[n]) return WS[n];
  try {
    const W = new Worker('flacw.js?v=' + (window.APP_VER || ''));
    W.onmessage = (e) => { const j = jobs.get(e.data.id); if (j) j.msg(e.data); };
    W.onerror = (e) => { log('громкость: фоновый поток не работает (' + (e.message || 'ошибка') + ') — играю как есть'); broken = true; WS[0] = WS[1] = null; for (const j of [...jobs.values()]) j.msg({ err: 'поток упал' }); };
    WS[n] = W;
  } catch (e) { broken = true; log('громкость: фоновый поток не запустился — играю как есть'); }
  return WS[n];
}

let gate = Promise.resolve();
export function levelAfter(p) { gate = p.catch(() => {}); }

// Задание на один трек. onOut(buf, len, fin) — готовые байты (растущий буфер, как у загрузки).
// done — Promise с итоговыми байтами (Uint8Array) или null, если не вышло (тогда играем как есть).
export function levelJob(key, title, size, onOut, onFail, cur, blob) {
  if (!levelOn()) return null;
  // огромный файл (hi-res) — ещё одна его копия в памяти iPhone не по силам, играем как есть
  if (size > MAX_BYTES) { log('громкость «' + title + '»: файл ' + Math.round(size / 1048576) + ' МБ — слишком большой, играю как есть'); return null; }
  const W = worker(cur ? 0 : 1);
  if (!W) return null;
  const id = ++seq, kn = knownOf(key);
  let whole = null; // файл пришёл целиком первым же куском — громкость известна по всему файлу
  let sent = 0, obuf = new Uint8Array(Math.ceil(size * 1.15) + 65536), olen = 0, finished = false, doneRes;
  const t0 = performance.now();
  const j = { size, failed: false, done: new Promise((r) => { doneRes = r; }), get len() { return olen; } };
  j.msg = (m) => {
    if (j.failed || finished) return;
    if (m.err) {
      j.failed = true; jobs.delete(id);
      log('громкость «' + title + '»: ' + m.err + ' — играю как есть');
      doneRes(null); onFail && onFail(olen);
      return;
    }
    const u = new Uint8Array(m.out);
    if (olen + u.length > obuf.length) { const nb = new Uint8Array(Math.max(olen + u.length, Math.ceil(obuf.length * 1.3))); nb.set(obuf.subarray(0, olen)); obuf = nb; }
    obuf.set(u, olen); olen += u.length;
    if (m.fin) {
      finished = true; jobs.delete(id);
      remember(key, m.lufs, m.peak);
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      log('громкость «' + title + '»: ' + m.lufs.toFixed(1) + ' LUFS → поправка ' + (m.gain > 0 ? '+' : '') + m.gain.toFixed(1) + ' дБ' +
        (kn ? '' : m.pre != null ? ' (заранее по всему файлу ' + m.pre.toFixed(1) + ')' : m.first != null ? ' (по началу было ' + m.first.toFixed(1) + ')' : '') + (m.clip ? ', срезано ' + m.clip + ' сэмплов' : '') + ' — ' + sec + ' с');
      // поправка точная, если громкость знали заранее (по прошлому разу или по всему файлу), а не по началу
      j.exact = !!(kn || m.pre != null || whole);
      doneRes(obuf.subarray(0, olen));
    }
    onOut(obuf, olen, m.fin);
  };
  jobs.set(id, j);
  // не срочное ждёт конца запуска: сборка каталога — самый тяжёлый для памяти момент (на нём iOS и закрыл плеер)
  let held = cur ? null : [];
  const flush = () => { if (!held) return; const q = held; held = null; for (const [msg, tr] of q) if (!j.failed) W.postMessage(msg, tr); };
  if (held) gate.then(flush);
  const send = (msg, tr) => { if (held) held.push([msg, tr]); else W.postMessage(msg, tr); };
  send({ op: 'open', id, known: kn, size, blob: kn ? null : blob || null, urgent: !!cur });
  // трек стали ждать прямо сейчас — без перерывов и без ожидания конца запуска
  j.hurry = () => { if (!j.hurried && !finished && !j.failed) { j.hurried = true; flush(); W.postMessage({ op: 'hurry', id }); } };
  j.feed = (b, end, fin) => {
    if (j.failed || finished) return;
    if (end > sent || fin) {
      if (whole === null) whole = !!fin;
      const chunk = b.slice(sent, end).buffer;
      sent = end;
      send({ op: 'feed', id, chunk, fin: !!fin }, [chunk]);
    }
  };
  // кусок целиком (файл из памяти телефона читается частями)
  j.feedPart = (u, fin) => {
    if (j.failed || finished) return;
    if (whole === null) whole = !!fin;
    const chunk = u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer;
    send({ op: 'feed', id, chunk, fin: !!fin }, [chunk]);
  };
  j.cancel = () => { if (!finished && !j.failed) { j.failed = true; jobs.delete(id); try { W.postMessage({ op: 'close', id }); } catch (e) {} doneRes(null); } };
  return j;
}
