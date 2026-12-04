// Выравнивание громкости. iOS не даёт странице менять audio.volume, поэтому звук идёт через Web Audio:
// audio → усиление → ограничитель → динамик. Уровень берём из тегов ReplayGain в FLAC,
// а если тегов нет — меряем во время прослушивания и запоминаем на следующий раз.
import { store, log } from './util.js';

export const loudOn = () => store.get('loud') === '1';
const rg = store.json('rg', {}); // ключ трека -> {g, ag, p, ap} из тегов (дБ, пики) и/или m — замеренный уровень (дБ RMS)
let rgSaveT = null;
function saveRg() { clearTimeout(rgSaveT); rgSaveT = setTimeout(() => store.setJson('rg', rg), 2000); }

const PREAMP = 3;          // ReplayGain приводит к −18 LUFS; +3 дБ — примерно как в стримингах
const TARGET_RMS = -17.5;  // цель для замеренных треков (≈ тот же уровень, что и по тегам)
const MIN_DB = -15, MAX_DB = 8;

// ---------- теги ReplayGain из FLAC ----------
async function readAt(src, off, len) {
  if (src instanceof Uint8Array) return off + len <= src.length ? src.subarray(off, off + len) : null;
  if (off + len > src.size) return null;
  return new Uint8Array(await src.slice(off, off + len).arrayBuffer());
}
export async function parseTags(src) {
  const head = await readAt(src, 0, 4);
  if (!head || String.fromCharCode(...head) !== 'fLaC') return null;
  let o = 4;
  for (let i = 0; i < 64; i++) {
    const b = await readAt(src, o, 4);
    if (!b) return null;
    const last = b[0] & 0x80, type = b[0] & 0x7f, len = (b[1] << 16) | (b[2] << 8) | b[3];
    o += 4;
    if (type === 4) {
      const u = await readAt(src, o, len);
      if (!u) return null;
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
      const dec = new TextDecoder();
      let p = 4 + dv.getUint32(0, true);
      const n = dv.getUint32(p, true); p += 4;
      const out = {};
      for (let k = 0; k < n && p + 4 <= len; k++) {
        const l = dv.getUint32(p, true); p += 4;
        const s = dec.decode(u.subarray(p, p + l)); p += l;
        const eq = s.indexOf('=');
        const key = s.slice(0, eq).toUpperCase(), v = s.slice(eq + 1);
        const f = parseFloat(v);
        if (isNaN(f)) continue;
        if (key === 'REPLAYGAIN_TRACK_GAIN') out.g = f;
        else if (key === 'REPLAYGAIN_ALBUM_GAIN') out.ag = f;
        else if (key === 'REPLAYGAIN_TRACK_PEAK') out.p = f;
        else if (key === 'REPLAYGAIN_ALBUM_PEAK') out.ap = f;
        else if (key === 'R128_TRACK_GAIN' && out.g == null) out.g = f / 256 + 5; // Opus-стиль: к −23 LUFS → к −18
        else if (key === 'R128_ALBUM_GAIN' && out.ag == null) out.ag = f / 256 + 5;
      }
      return out;
    }
    o += len;
    if (last) return {};
  }
  return {};
}
let tagStat = { yes: 0, no: 0 };
export async function learn(key, src) {
  const cur = rg[key];
  if (cur && (cur.g != null || cur.tagsChecked)) return;
  try {
    const t = await parseTags(src);
    if (!t) return;
    const e = rg[key] || (rg[key] = {});
    Object.assign(e, t); e.tagsChecked = 1;
    if (t.g != null) tagStat.yes++; else tagStat.no++;
    if (tagStat.yes + tagStat.no <= 3 || (tagStat.yes + tagStat.no) % 20 === 0) log('громкость: теги ReplayGain есть у ' + tagStat.yes + ' из ' + (tagStat.yes + tagStat.no) + ' треков');
    saveRg();
  } catch (e) {}
}

// ---------- цепочка Web Audio ----------
let ctx = null, src = null, gain = null, lim = null, an = null, el = null, connected = false;
export function attach(audio) {
  el = audio;
  // AudioContext можно запустить только по нажатию — ловим любое касание
  const kick = () => { if (loudOn()) setup(); else if (connected) setGainDb(0, 0.3); };
  document.addEventListener('touchend', kick, { capture: true, passive: true });
  document.addEventListener('click', kick, { capture: true });
  // iOS «прерывает» Web Audio (звонок, другое приложение, сворачивание), а <audio> при этом идёт дальше —
  // время бежит, звука нет. Будим контекст при каждом старте воспроизведения и возврате в приложение.
  const wake = () => { if (ctx && connected && ctx.state !== 'running') ctx.resume().then(() => log('громкость: звук снова ' + ctx.state)).catch(() => {}); };
  audio.addEventListener('play', wake);
  audio.addEventListener('playing', wake);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  // сторож: играет, а контекст стоит дольше 3 с — подсказываем, как вернуть звук
  let stuck = 0;
  setInterval(() => {
    if (!ctx || !connected || el.paused || ctx.state === 'running') { stuck = 0; return; }
    wake();
    if (++stuck === 3) { log('громкость: iOS остановил звук (' + ctx.state + ')'); window.dispatchEvent(new CustomEvent('loud-stuck')); }
  }, 1000);
}
function setup() {
  try {
    if (!ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { log('громкость: Web Audio недоступен'); return; }
      ctx = new AC();
      ctx.onstatechange = () => {
        log('громкость: звук ' + ctx.state);
        if (ctx.state !== 'running' && connected && !el.paused) setTimeout(() => ctx.resume().catch(() => {}), 300);
      };
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // подключаем audio только когда контекст реально работает — иначе была бы тишина
    if (!connected && ctx.state === 'running') connect();
    else if (!connected) setTimeout(() => { if (!connected && ctx.state === 'running') connect(); }, 200);
  } catch (e) { log('громкость: ' + e.message); }
}
function connect() {
  src = ctx.createMediaElementSource(el);
  gain = ctx.createGain();
  lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
  an = ctx.createAnalyser(); an.fftSize = 8192;
  src.connect(gain); gain.connect(lim); lim.connect(ctx.destination);
  src.connect(an);
  connected = true;
  log('громкость: выравнивание включено');
  if (curKey) applyNow();
}
function setGainDb(db, ramp = 1.5) {
  if (!gain) return;
  const v = Math.pow(10, db / 20);
  const t = ctx.currentTime;
  try { gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(v, t + ramp); } catch (e) { gain.gain.value = v; }
}

// ---------- для текущего трека ----------
let curKey = null, curAlbumKeys = null, adaptive = false, sum = 0, cnt = 0, lastApplied = null;
const clamp = (x) => Math.max(MIN_DB, Math.min(MAX_DB, x));
function dbFor(key) {
  const e = rg[key];
  if (!e) return null;
  if (e.g != null) return { db: e.g + PREAMP, peak: e.p, how: 'тег' };
  if (e.m != null) return { db: TARGET_RMS - e.m, how: 'замер' };
  return null;
}
function decide() {
  // альбом по порядку: один уровень на весь альбом, чтобы не ломать задумку (тихое вступление остаётся тихим)
  if (curAlbumKeys) {
    const e = rg[curKey];
    if (e && e.ag != null) return { db: e.ag + PREAMP, peak: e.ap, how: 'тег альбома' };
    const xs = curAlbumKeys.map(dbFor).filter(Boolean);
    if (xs.length >= 2) return { db: xs.reduce((a, x) => a + x.db, 0) / xs.length, how: 'среднее по альбому' };
  }
  return dbFor(curKey);
}
function applyNow() {
  const d = decide();
  adaptive = !d;
  sum = 0; cnt = 0;
  if (!connected || !loudOn()) return;
  if (d) {
    let db = clamp(d.db);
    if (d.peak > 0) db = Math.min(db, -20 * Math.log10(d.peak) + 1); // ограничитель доберёт остаток
    setGainDb(db, 0.05);
    if (lastApplied !== curKey) log('громкость: ' + (db > 0 ? '+' : '') + db.toFixed(1) + ' дБ (' + d.how + ')');
  } else {
    setGainDb(0, 0.05);
    if (lastApplied !== curKey) log('громкость: нет данных — меряю на ходу');
  }
  lastApplied = curKey;
}
// вызывается плеером при смене трека
export function onTrack(key, albumKeys) {
  flushMeasure();
  curKey = key; curAlbumKeys = albumKeys && albumKeys.length > 1 ? albumKeys : null;
  applyNow();
}
// теги могли прочитаться уже после старта трека
export function refresh(key) { if (key === curKey && adaptive && decide() && connected && loudOn()) { lastApplied = null; applyNow(); } }
function flushMeasure() {
  if (curKey && cnt >= 20) {
    const e = rg[curKey] || (rg[curKey] = {});
    e.m = Math.round(10 * Math.log10(sum / cnt) * 10) / 10;
    saveRg();
  }
}
// замер: раз в секунду берём кусочек сигнала (тишину не считаем)
const buf = new Float32Array(8192);
setInterval(() => {
  if (!connected || !el || el.paused || !curKey || ctx.state !== 'running') return;
  an.getFloatTimeDomainData(buf);
  let ms = 0;
  for (let i = 0; i < buf.length; i++) ms += buf[i] * buf[i];
  ms /= buf.length;
  if (ms < 1e-6) return; // тише −60 дБ
  sum += ms; cnt++;
  // нет тегов и замера — после 12 с подстраиваемся плавно, дальше уточняем
  if (adaptive && loudOn() && cnt >= 12 && cnt % 6 === 0) {
    const m = 10 * Math.log10(sum / cnt);
    setGainDb(clamp(TARGET_RMS - m), 3);
    if (cnt === 12) log('громкость: замерил ' + m.toFixed(1) + ' дБ → ' + clamp(TARGET_RMS - m).toFixed(1) + ' дБ');
  }
}, 1000);
export function loudState() { return { connected, state: ctx ? ctx.state : 'нет', known: Object.keys(rg).length }; }
export function enableNow() { setup(); }
