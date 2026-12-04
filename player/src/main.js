import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions';

const $ = (id) => document.getElementById(id);
const tg = window.Telegram && Telegram.WebApp;
if (tg) { tg.ready(); tg.expand(); }

// ---------- лог ----------
const t0 = performance.now();
const logEl = $('log');
function log(m) {
  const s = ((performance.now() - t0) / 1000).toFixed(1).padStart(6) + ' с';
  logEl.textContent += s + (document.hidden ? ' [фон]' : '      ') + ' ' + m + '\n';
  logEl.scrollTop = logEl.scrollHeight;
}
window.addEventListener('error', (e) => log('JS-ошибка: ' + e.message));
window.addEventListener('unhandledrejection', (e) => log('Promise-ошибка: ' + (e.reason && e.reason.message || e.reason)));

// ---------- хранилище ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

// ---------- запрос ввода от пользователя ----------
function ask(label, { secret = false } = {}) {
  return new Promise((resolve) => {
    $('askLabel').textContent = label;
    const inp = $('askInput');
    inp.type = secret ? 'password' : 'text';
    inp.value = '';
    $('ask').style.display = 'block';
    inp.focus();
    $('askOk').onclick = () => {
      const v = inp.value.trim();
      if (!v) return;
      $('ask').style.display = 'none';
      resolve(v);
    };
  });
}

// ---------- клиент ----------
let client = null;
const GROUP_ID = '-1004332714902';
const CHANNEL = 'clubfanlossless';
const peers = {};

async function login() {
  let apiId = parseInt(store.get('api_id') || '', 10);
  let apiHash = store.get('api_hash') || '';
  if (!apiId || !apiHash) {
    apiId = parseInt(await ask('api_id (число с my.telegram.org)'), 10);
    apiHash = await ask('api_hash (длинная строка оттуда же)', { secret: true });
    store.set('api_id', String(apiId));
    store.set('api_hash', apiHash);
  }
  const session = new StringSession(store.get('tg_session') || '');
  client = new TelegramClient(session, apiId, apiHash, { connectionRetries: 5, useWSS: true });
  client.setLogLevel('warn');
  log('подключаюсь к Telegram…');
  await client.start({
    phoneNumber: () => ask('Номер телефона твинка (+7…)'),
    phoneCode: () => ask('Код из Telegram'),
    password: () => ask('Пароль двухэтапной защиты', { secret: true }),
    onError: (e) => { log('вход: ' + (e.errorMessage || e.message)); return false; },
  });
  store.set('tg_session', client.session.save());
  const me = await client.getMe();
  log('вошли как ' + (me.firstName || '') + ' (id ' + me.id + ')');
}

async function resolvePeers() {
  try {
    peers.channel = await client.getEntity(CHANNEL);
    log('канал найден: ' + (peers.channel.title || CHANNEL));
  } catch (e) { log('канал не найден: ' + e.message); }
  try {
    const dialogs = await client.getDialogs({ limit: 300 });
    for (const d of dialogs) {
      if (String(d.id) === GROUP_ID) { peers.group = d.entity; break; }
    }
    log(peers.group ? 'группа найдена: ' + peers.group.title : 'группа НЕ найдена в диалогах твинка');
  } catch (e) { log('диалоги: ' + e.message); }
}

// ---------- поиск ----------
function toItem(msg, srcName) {
  const doc = msg.media && msg.media.document;
  if (!doc) return null;
  const aud = (doc.attributes || []).find((a) => a.className === 'DocumentAttributeAudio');
  const fn = (doc.attributes || []).find((a) => a.className === 'DocumentAttributeFilename');
  if (!aud && !/audio|flac/i.test(doc.mimeType || '')) return null;
  return {
    msg, srcName,
    title: (aud && aud.title) || (fn && fn.fileName) || 'без названия',
    performer: (aud && aud.performer) || '',
    duration: (aud && aud.duration) || 0,
    size: Number(doc.size || 0),
    mime: doc.mimeType || 'audio/flac',
  };
}

async function searchIn(peer, srcName, q) {
  if (!peer) return [];
  const res = await client.invoke(new Api.messages.Search({
    peer, q, filter: new Api.InputMessagesFilterMusic(),
    minDate: 0, maxDate: 0, offsetId: 0, addOffset: 0, limit: 40, maxId: 0, minId: 0,
    hash: BigInt(0),
  }));
  return (res.messages || []).map((m) => toItem(m, srcName)).filter(Boolean);
}

let results = [];
async function doSearch() {
  const q = $('q').value.trim();
  if (!q) return;
  log('поиск: «' + q + '»…');
  const t = performance.now();
  try {
    const [a, b] = await Promise.all([
      searchIn(peers.channel, 'канал', q).catch((e) => { log('поиск в канале: ' + e.message); return []; }),
      searchIn(peers.group, 'группа', q).catch((e) => { log('поиск в группе: ' + e.message); return []; }),
    ]);
    results = [...b, ...a];
    log('найдено: группа ' + b.length + ', канал ' + a.length + ' за ' + ((performance.now() - t) / 1000).toFixed(1) + ' с');
    renderResults();
  } catch (e) { log('поиск: ' + e.message); }
}

function fmtDur(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function renderResults() {
  const box = $('results');
  box.innerHTML = '';
  results.forEach((it, i) => {
    const d = document.createElement('div');
    d.className = 'row';
    d.innerHTML = '<b></b><span></span>';
    d.firstChild.textContent = (it.performer ? it.performer + ' — ' : '') + it.title;
    d.lastChild.textContent = it.srcName + ' · ' + fmtDur(it.duration) + ' · ' + (it.size / 1048576).toFixed(1) + ' МБ';
    d.onclick = () => playIndex(i);
    box.appendChild(d);
  });
}

// ---------- загрузка и воспроизведение ----------
const audio = $('a');
const cache = new Map(); // index -> Promise<{url}>
let cur = -1;
let curUrl = null;

const CHUNK = 512 * 1024;
async function fastDownload(msg, onProgress, ctl) {
  const doc = msg.media.document;
  const size = Number(doc.size);
  const dcId = doc.dcId;
  const loc = new Api.InputDocumentFileLocation({
    id: doc.id, accessHash: doc.accessHash, fileReference: doc.fileReference, thumbSize: '',
  });
  const out = new Uint8Array(size);
  const parts = Math.ceil(size / CHUNK);
  const N = Math.max(1, Math.min(32, parseInt($('thr').value, 10) || 8));
  let next = 0, done = 0, bytes = 0;
  async function worker() {
    while (!ctl.cancelled) {
      const idx = next++;
      if (idx >= parts) return;
      let attempt = 0;
      for (;;) {
        if (ctl.cancelled) return;
        try {
          const r = await client.invoke(new Api.upload.GetFile({
            location: loc, offset: BigInt(idx) * BigInt(CHUNK), limit: CHUNK, precise: false, cdnSupported: false,
          }), dcId);
          if (!r.bytes) throw new Error('CDN-редирект не поддерживается');
          out.set(r.bytes, idx * CHUNK);
          bytes += r.bytes.length; done++;
          onProgress(bytes);
          break;
        } catch (e) {
          const m = e.errorMessage || e.message || String(e);
          if (++attempt > 5) throw e;
          const fw = /FLOOD_WAIT_(\d+)|FLOOD_PREMIUM_WAIT_(\d+)/.exec(m);
          const wait = fw ? (parseInt(fw[1] || fw[2], 10) + 1) * 1000 : 500 * attempt;
          log('повтор куска ' + idx + ': ' + m + ' (жду ' + (wait / 1000).toFixed(1) + ' с)');
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    }
  }
  await Promise.all(Array.from({ length: N }, worker));
  if (ctl.cancelled) throw new Error('отменено');
  return out;
}

function download(i) {
  if (cache.has(i)) return cache.get(i).p;
  const it = results[i];
  const ctl = { cancelled: false };
  const p = (async () => {
    const t = performance.now();
    let lastLog = 0;
    log('качаю: ' + it.title + ' (' + (it.size / 1048576).toFixed(1) + ' МБ, потоков ' + $('thr').value + ')');
    const buf = await fastDownload(it.msg, (bytes) => {
      const now = performance.now();
      if (now - lastLog > 3000) {
        lastLog = now;
        const mb = bytes / 1048576;
        log('  ' + mb.toFixed(1) + ' МБ, ' + (mb / ((now - t) / 1000)).toFixed(2) + ' МБ/с');
      }
    }, ctl);
    const sec = (performance.now() - t) / 1000;
    const mb = buf.length / 1048576;
    log('скачано ' + mb.toFixed(1) + ' МБ за ' + sec.toFixed(1) + ' с (' + (mb / sec).toFixed(2) + ' МБ/с)');
    return { url: URL.createObjectURL(new Blob([buf], { type: 'audio/flac' })) };
  })();
  p.catch((e) => { log('ошибка загрузки: ' + (e.message || e)); cache.delete(i); });
  cache.set(i, { p, ctl });
  return p;
}

function dropOld(keep) {
  for (const [k, v] of cache) {
    if (!keep.includes(k)) {
      v.ctl.cancelled = true;
      v.p.then((x) => URL.revokeObjectURL(x.url)).catch(() => {});
      cache.delete(k);
    }
  }
}

let playReq = 0;
async function playIndex(i) {
  if (i < 0 || i >= results.length) return;
  const my = ++playReq;
  const it = results[i];
  dropOld([i, cur]);
  const tReq = performance.now();
  $('now').textContent = 'Загрузка: ' + it.title + '…';
  let r;
  try { r = await download(i); } catch (e) { return; }
  if (my !== playReq) return;
  cur = i;
  audio.src = r.url;
  try {
    await audio.play();
    log('играет: ' + it.title + ' (ожидание ' + ((performance.now() - tReq) / 1000).toFixed(1) + ' с)');
  } catch (e) { log('play() ошибка: ' + e.name + ' ' + e.message); }
  setMedia(it);
  dropOld([i, i + 1]);
  if ($('pre').checked && i + 1 < results.length) {
    log('предзагрузка следующего…');
    download(i + 1).catch(() => {});
  }
}

function setMedia(it) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: it.performer, album: it.srcName });
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => playIndex(cur + 1));
  navigator.mediaSession.setActionHandler('previoustrack', () => playIndex(cur - 1));
}

audio.addEventListener('ended', () => {
  log('трек закончился → следующий');
  playIndex(cur + 1);
});
audio.addEventListener('error', () => log('ошибка аудио: код ' + (audio.error && audio.error.code)));
audio.addEventListener('stalled', () => log('stalled'));
$('pause').onclick = () => (audio.paused ? audio.play() : audio.pause());
$('next').onclick = () => playIndex(cur + 1);
$('end').onclick = () => { if (audio.duration) { audio.currentTime = Math.max(0, audio.duration - 8); log('перемотка: до конца 8 с'); } };

setInterval(() => {
  $('now').textContent = cur >= 0 && results[cur]
    ? (audio.paused ? '⏸ ' : '▶ ') + (results[cur].performer ? results[cur].performer + ' — ' : '') + results[cur].title +
      '  ' + fmtDur(Math.floor(audio.currentTime)) + ' / ' + fmtDur(Math.floor(audio.duration || 0))
    : '—';
}, 500);

// ---------- фон ----------
let leftAt = 0, leftPos = 0;
function gone() {
  leftAt = Date.now(); leftPos = audio.currentTime;
  log('СВЁРНУТО (играло: ' + !audio.paused + ', pos=' + leftPos.toFixed(1) + ')');
}
function back() {
  if (!leftAt) return;
  const away = (Date.now() - leftAt) / 1000;
  log('ВЕРНУЛИСЬ: ' + away.toFixed(0) + ' с, позиция +' + (audio.currentTime - leftPos).toFixed(0) + ' с, трек #' + cur +
    ', Telegram-соединение: ' + (client && client.connected ? 'есть' : 'НЕТ'));
  leftAt = 0;
}
document.addEventListener('visibilitychange', () => (document.hidden ? gone() : back()));
if (tg && tg.onEvent) {
  tg.onEvent('deactivated', () => { if (!leftAt) gone(); });
  tg.onEvent('activated', back);
}

// ---------- старт ----------
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
$('go').onclick = doSearch;
$('logout').onclick = () => { store.del('tg_session'); store.del('api_id'); store.del('api_hash'); log('данные входа удалены, перезапустите приложение'); };
$('copylog').onclick = async () => {
  try { await navigator.clipboard.writeText(logEl.textContent); log('лог скопирован'); } catch (e) { log('не удалось скопировать'); }
};

log('Telegram.WebApp: ' + (tg ? 'v' + tg.version + ' ' + tg.platform : 'нет') + '; FLAC: "' + audio.canPlayType('audio/flac') + '"');
(async () => {
  try {
    await login();
    await resolvePeers();
    $('main').style.display = 'block';
  } catch (e) {
    log('ОШИБКА: ' + (e.errorMessage || e.message || e));
  }
})();
