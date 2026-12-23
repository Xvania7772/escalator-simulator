// «Слух» живой сцены: сила баса и общая громкость музыки прямо сейчас, 0…1.
// Берём копию звука у <audio> (captureStream) и только измеряем её: сам звук идёт как шёл — мимо Web Audio,
// поэтому громкость, фон и кнопки на клавиатуре не меняются. Только компьютер (Chromium): на iPhone этого нет и не нужно.
// Работает, пока открыта сцена; закрыли — поток остановлен, движок звука усыплён.
import { log } from './util.js';

let el = null, ctx = null, an = null, src = null, tracks = [], bins = null, wave = null;
let on = false, said = '', heard = 0, zeroAt = 0;
let bMax = 0.05, lMax = 0.02;                 // «громко» для этой песни: подстраивается сама
const out = { bass: 0, level: 0, live: false };

export const canHear = () => !!(window.AudioContext && HTMLMediaElement.prototype.captureStream);

function say(s) { if (said !== s) { said = s; log('сцена: ' + s); } }
function drop() {
  try { if (src) src.disconnect(); } catch (e) {}
  for (const t of tracks) { try { t.stop(); } catch (e) {} }
  src = null; tracks = [];
}
// у нового трека — новая звуковая дорожка: берём её заново
function attach() {
  if (!on || !el) return;
  drop();
  try {
    const st = el.captureStream();
    const use = () => {
      const a = st.getAudioTracks();
      if (!a.length || !on || src) return;
      tracks = a;
      src = ctx.createMediaStreamSource(new MediaStream([a[0]]));
      src.connect(an);
      zeroAt = 0;
    };
    st.addEventListener('addtrack', use);
    use();
  } catch (e) { say('музыку не слышу (' + e.message + ') — фон просто плывёт'); }
}
export function pulseStart(audio) {
  if (on) return;
  el = audio;
  if (!canHear()) { say('музыку не слышу (программа не умеет) — фон просто плывёт'); return; }
  try {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'playback' });
      an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.55;
      bins = new Uint8Array(an.frequencyBinCount); wave = new Float32Array(1024);
    }
    on = true; heard = 0;
    ctx.resume().catch(() => {});
    el.addEventListener('playing', attach);
    if (!el.paused) attach();
  } catch (e) { on = false; say('музыку не слышу (' + e.message + ') — фон просто плывёт'); }
}
export function pulseStop() {
  if (!on) return;
  on = false;
  el.removeEventListener('playing', attach);
  drop();
  out.bass = out.level = 0; out.live = false;
  ctx.suspend().catch(() => {});
}
// Вызывается на каждый кадр сцены. dt — секунд с прошлого кадра
export function pulseRead(dt) {
  let b = 0, l = 0, live = false;
  if (on && src && !el.paused) {
    an.getByteFrequencyData(bins); an.getFloatTimeDomainData(wave);
    const hz = ctx.sampleRate / an.fftSize, k0 = Math.max(1, Math.round(35 / hz)), k1 = Math.max(k0 + 1, Math.round(130 / hz));
    let s = 0; for (let k = k0; k <= k1; k++) s += bins[k];
    b = (s / (k1 - k0 + 1) / 255) ** 2;
    let q = 0; for (let i = 0; i < wave.length; i++) q += wave[i] * wave[i];
    l = Math.sqrt(q / wave.length);
    if (l > 0.0004) { heard = performance.now(); zeroAt = 0; say('слышу музыку, фон дышит в такт'); }
    else if (!zeroAt) zeroAt = performance.now();
    live = performance.now() - heard < 1500;
    if (!heard && zeroAt && performance.now() - zeroAt > 6000) say('дорожка есть, но в ней тишина — фон просто плывёт');
  }
  // мерка подстраивается под песню: быстро вверх, за ~20 с — вниз
  const f = Math.exp(-dt / 20);
  bMax = Math.max(0.05, b, bMax * f); lMax = Math.max(0.02, l, lMax * f);
  // спокойный характер: поднимается мягко, опускается ещё мягче — ни одной вспышки
  const nb = b / bMax, nl = l / lMax;
  out.bass += (nb - out.bass) * (1 - Math.exp(-dt / (nb > out.bass ? 0.09 : 0.42)));
  out.level += (nl - out.level) * (1 - Math.exp(-dt / 1.6));
  out.live = live;
  return out;
}
