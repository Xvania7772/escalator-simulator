// Живая сцена (компьютер): обложка, цвета песни, которые плывут и дышат вместе с музыкой, и крупные строки текста.
// Два вида: широкий (обложка слева, строки справа) и вертикальный (маленькое окно: обложка сверху растворяется в фоне).
// Рисуется, только пока сцена открыта, окно видно и музыка играет; на паузе плавно замирает и кадры останавливаются.
import { $, h, log, tg, norm, hash } from './util.js';
import { P, audio, current, posNow, seek, toggle, next, prev } from './player.js';
import { coverUrl, coverNowUrl, hasCover, artName, artistByKey } from './catalog.js';
import { coverColor, coverBlur } from './color.js';
import { getLyrics, lineAt } from './lyrics.js';
import { pulseStart, pulseStop, pulseRead } from './pulse.js';

let U = null;                       // кирпичики интерфейса из ui.js: icon, ibtn, likeBtn, seekBar, volPop, cover, bigCover, onToggle
export function sceneInit(u) { U = u; }
export let sceneOn = false;
let root = null, E = null, key = '', idleT = 0, wake = null, ownFs = false;

// ---------- фон: живые цвета обложки ----------
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform sampler2D A,B; uniform float m,t,b,l,port; uniform vec2 r,c; uniform vec3 ga,gb;
vec2 rot(vec2 p,float a){float s=sin(a),k=cos(a);return vec2(k*p.x-s*p.y,s*p.x+k*p.y);}
vec3 look(sampler2D s,vec2 q){
  vec3 x=texture2D(s,rot(q,t*.045)*.56+.5).rgb;
  vec3 y=texture2D(s,rot(vec2(q.y,-q.x),2.-t*.034)*.42+.5).rgb;
  vec3 z=texture2D(s,rot(q,-t*.021+4.)*.27+.5).rgb;
  float w=.5+.5*sin(q.x*1.35+q.y*1.05+t*.12), v=.5+.5*sin(q.y*1.6-q.x*.7-t*.09+1.7);
  return mix(mix(x,y,w),z,v*.45);
}
void main(){
  vec2 uv=gl_FragCoord.xy/r, q=(uv*2.-1.)*vec2(min(r.x/r.y,1.8),1.);
  q+=.30*vec2(sin(q.y*1.6+t*.19),cos(q.x*1.8-t*.15));
  q+=.15*vec2(sin(q.y*2.9-t*.24+1.3),cos(q.x*2.6+t*.20+.7));
  q*=1.-.035*b;
  vec3 k=mix(look(A,q)*ga,look(B,q)*gb,m);
  k*=.80+.26*l+.14*b;
  vec2 d=(uv-c)*vec2(r.x/r.y,1.);
  k+=k*exp(-dot(d,d)*3.2)*(.16+.55*b);
  float lum=dot(k,vec3(.213,.715,.072));
  k=max(mix(vec3(lum),k,.80),0.);
  k*=min(1.,.31/max(lum,.001));
  k*=mix(1.-.30*smoothstep(.25,1.,uv.x)-.22*smoothstep(.45,0.,uv.y), 1.-.42*smoothstep(.55,.0,uv.y), port);
  k+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+t)*43758.5453)-.5)/200.;
  gl_FragColor=vec4(k,1.);
}`;
let G = null;                       // { gl, u, tex: [2], gain: [2], cur, m }
function glInit(cv) {
  const gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('шейдер');
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0);
  const u = {}; for (const n of ['A', 'B', 'm', 't', 'b', 'l', 'port', 'r', 'c', 'ga', 'gb']) u[n] = gl.getUniformLocation(p, n);
  const tex = [0, 1].map((i) => {
    const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([18, 20, 26]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return x;
  });
  gl.uniform1i(u.A, 0); gl.uniform1i(u.B, 1);
  return { gl, u, tex, gain: [[1, 1, 1], [1, 1, 1]], cur: 0, m: 0 };
}
const load = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
// палитра песни: размытая обложка 64×64, а без обложки — переливы оттенка по имени артиста
async function palette(t) {
  const u = hasCover(t) ? coverNowUrl(t) || await coverUrl(t) : null;
  const [c, bl] = u ? await Promise.all([coverColor(u), coverBlur(u)]) : [null, null];
  const hu = c ? c[0] : hash(norm(t.a || '?')) % 360, sa = c ? Math.min(0.8, c[1] * 1.2) : 0.5;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d', { willReadFrequently: true });
  if (bl) x.drawImage(await load(bl.f), 0, 0, 64, 64);
  else {
    const g = x.createLinearGradient(0, 0, 64, 64);
    g.addColorStop(0, 'hsl(' + hu + ',' + sa * 100 + '%,42%)'); g.addColorStop(0.5, 'hsl(' + (hu + 38) + ',' + sa * 90 + '%,26%)'); g.addColorStop(1, 'hsl(' + (hu - 34) + ',' + sa * 100 + '%,34%)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  // тёмные обложки (у метала почти все) иначе дали бы чёрный экран: подмешиваем цвет песни и поднимаем свет
  if (bl && c && c[1] < 0.14) { x.globalAlpha = 0.16; x.fillStyle = 'hsl(222,45%,34%)'; x.fillRect(0, 0, 64, 64); x.globalAlpha = 1; } // чёрно-белая — чуть холодного
  else if (bl && c) { x.globalAlpha = 0.22; x.fillStyle = 'hsl(' + hu + ',' + sa * 100 + '%,34%)'; x.fillRect(0, 0, 64, 64); x.globalAlpha = 1; }
  const d = x.getImageData(0, 0, 64, 64).data;
  let L = 0; for (let i = 0; i < d.length; i += 4) L += 0.213 * d[i] + 0.715 * d[i + 1] + 0.072 * d[i + 2];
  L = L / (d.length / 4) / 255;
  return { cv, k: Math.min(2.4, Math.max(0.55, 0.21 / Math.max(0.02, L))), hu, sa };
}
let palSeq = 0;
async function paint(t) {
  const n = ++palSeq;
  let p; try { p = await palette(t); } catch (e) { return; }
  if (n !== palSeq || !sceneOn) return;
  U.tint(p.hu, p.sa);
  root.style.setProperty('--sh', 'hsl(' + Math.round(p.hu) + ',' + Math.round(p.sa * 90) + '%,55%)');
  if (!G) { root.style.background = 'linear-gradient(160deg, hsl(' + p.hu + ',' + p.sa * 70 + '%,24%), hsl(' + (p.hu + 30) + ',' + p.sa * 60 + '%,9%))'; return; }
  const { gl } = G, i = G.first === false ? 1 - G.cur : G.cur;
  gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, G.tex[i]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, p.cv);
  G.gain[i] = [p.k, p.k, p.k]; G.cur = i;
  if (G.first !== false) { G.first = false; G.m = i; }
  kick();
}

// ---------- кадры ----------
let raf = 0, last = 0, clock = 40, speed = 0, res = 1, slow = [], still = 0;
const STEP = 1000 / 32;             // цвета плывут медленно — 30 кадров в секунду им хватает, процессору вдвое легче
function kick() { still = 0; if (!raf && sceneOn && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
function frame(now) {
  raf = 0;
  if (!sceneOn || document.hidden) return;
  if (last && now - last < STEP - 4) { raf = requestAnimationFrame(frame); return; }
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.033;
  last = now;
  const play = !audio.paused;
  speed += ((play ? 1 : 0) - speed) * (1 - Math.exp(-dt / 0.8));
  clock += dt * speed;
  const p = pulseRead(dt);
  // музыку не слышно (или пауза) — ровное медленное дыхание вместо ударов
  const breath = p.live ? p.bass : 0.35 + 0.25 * Math.sin(clock * 0.9);
  const lev = p.live ? p.level : 0.6;
  if (G) draw(breath * Math.max(0.25, speed), lev, dt);
  if (E.cov) E.cov.style.transform = 'scale(' + (0.965 + 0.035 * speed + 0.011 * breath * speed).toFixed(4) + ')';
  if (E.glow) E.glow.style.opacity = (0.26 + 0.42 * breath * speed).toFixed(3);
  lyrStep(false); nextHint();
  // слабая видеокарта: рисуем фон мельче, на вид почти не отличить
  slow.push(performance.now() - now); if (slow.length > 45) { const s = slow.sort((a, b) => a - b)[22]; slow = []; if (s > 14 && res > 0.45) { res *= 0.65; log('сцена: кадр ' + Math.round(s) + ' мс — фон проще'); size(); } }
  // на паузе фон доплывает и останавливается совсем
  still = !play && speed < 0.01 && (!G || G.m === G.cur) ? still + 1 : 0;
  if (still < 10) raf = requestAnimationFrame(frame);
}
function draw(b, l, dt) {
  const { gl, u } = G, W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const to = G.cur; G.m += Math.sign(to - G.m) * Math.min(Math.abs(to - G.m), dt / 1.8);
  const m = G.m * G.m * (3 - 2 * G.m);
  gl.viewport(0, 0, W, H);
  gl.uniform1f(u.m, m); gl.uniform1f(u.t, clock); gl.uniform1f(u.b, b); gl.uniform1f(u.l, l);
  gl.uniform1f(u.port, port ? 1 : 0); gl.uniform2f(u.r, W, H);
  gl.uniform2f(u.c, port || root.classList.contains('nol') ? 0.5 : 0.27, port ? 0.72 : 0.54);
  gl.uniform3fv(u.ga, G.gain[0]); gl.uniform3fv(u.gb, G.gain[1]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
let port = false;
function size() {
  if (!root) return;
  const W = innerWidth, H = innerHeight;
  port = W < 760 || W < H * 1.15;
  root.classList.toggle('port', port); root.classList.toggle('land', !port);
  const k = Math.min(1, 640 / Math.max(W, H)) * res; // цвета размытые — рисуем мелко, растягивает видеокарта
  const w = Math.max(64, Math.round(W * k)), hh = Math.max(64, Math.round(H * k));
  if (E.cv.width !== w || E.cv.height !== hh) { E.cv.width = w; E.cv.height = hh; }
  layout(); lyrStep(true); kick();
}

// ---------- строки ----------
// Каждая строка едет сама, с маленькой задержкой от соседней — как волна. Колесо мыши листает, через 4 с строки возвращаются.
let L = null; // { lines, els, off, hgt, on, shift, touched }
function lyrics(t) {
  L = null;
  E.lyr.replaceChildren();
  const ar = artistByKey(t.pa || t.an);
  const names = [...new Set([t.a, ar && ar.name].filter(Boolean))];
  getLyrics(t, names).then((v) => v, () => null).then((v) => {
    if (!sceneOn || key !== t.key) return;
    const ok = v && v.s && v.s.length > 2;
    root.classList.toggle('nol', !ok);
    if (!ok) { kick(); return; }
    const els = v.s.map(([sec, txt]) => h('div', { class: 'sc-ln' + (txt ? '' : ' gap'), onclick: (e) => { e.stopPropagation(); seek(sec + 0.01); if (audio.paused && !P.loading) toggle(); if (L) { L.shift = 0; L.touched = 0; root.classList.remove('read'); } setTimeout(() => lyrStep(true), 60); } }, txt || h('i', null, h('b'), h('b'), h('b'))));
    L = { lines: v.s, els, off: [], hgt: [], on: -2, shift: 0, touched: 0 };
    E.lyr.replaceChildren(...els);
    layout(); lyrStep(true);
  });
}
function layout() {
  if (!L) return;
  let y = 0;
  L.hgt = L.els.map((e) => e.offsetHeight);
  L.off = L.hgt.map((x) => { const o = y; y += x; return o; });
  L.box = E.lyr.clientHeight;
}
function lyrStep(force) {
  if (!L) return;
  if (L.shift && Date.now() - L.touched > 4000) { L.shift = 0; root.classList.remove('read'); force = 'soft'; }
  const i = lineAt(L.lines, posNow() + 0.28);
  if (i === L.on && !force) return;
  const jump = force === true || Math.abs(i - L.on) > 3;
  L.on = i;
  const a = Math.max(0, i), base = L.box * (port ? 0.34 : 0.40) - L.off[a] - L.hgt[a] / 2 + L.shift;
  for (let j = 0; j < L.els.length; j++) {
    const e = L.els[j], d = j - a, y = base + L.off[j], near = y > -L.box * 0.5 && y < L.box * 1.5;
    e.style.visibility = near ? '' : 'hidden';
    const s = e.style;
    s.transition = jump || !near ? 'none' : '';
    s.transitionDelay = jump || !near ? '' : Math.max(0, Math.min(9, d + 2)) * 34 + 'ms, 0ms';
    s.transform = 'translate3d(0,' + y.toFixed(1) + 'px,0) scale(' + (j === i ? 1 : 0.955) + ')';
    s.opacity = j === i ? 1 : L.shift ? 0.6 : d < 0 ? Math.max(0.12, 0.38 + d * 0.08) : Math.max(0.14, 0.54 - d * 0.06);
    e.classList.toggle('on', j === i);
  }
}
function wheel(e) {
  if (!L || root.classList.contains('nol')) return;
  e.preventDefault();
  const a = Math.max(0, L.on), top = L.off[a], end = L.off[L.off.length - 1];
  L.shift = Math.max(top - end, Math.min(top, L.shift - e.deltaY));
  L.touched = Date.now(); root.classList.add('read'); lyrStep(true);
}

// ---------- что играет ----------
let hint = '';
function nextHint() {
  const d = audio.duration, n = P.queue[P.qi + 1];
  const s = d > 40 && n && P.repeat !== 'one' && d - posNow() < 14 && d - posNow() > 1.2 ? n.t.key : '';
  if (s === hint) return;
  hint = s;
  if (s) E.nx.replaceChildren(h('small', null, 'Дальше'), h('b', null, n.t.t), h('span', null, artName(n.t)));
  E.nx.classList.toggle('on', !!s);
}
export function sceneTrack() {
  if (!sceneOn) return;
  const t = current();
  if (!t) return;
  root.classList.toggle('paused', audio.paused && !P.loading);
  const st = P.loading ? 'l' : audio.paused ? 'play' : 'pause';
  if (E.st !== st) { E.st = st; E.play.replaceChildren(st === 'l' ? h('div', { class: 'spin' }) : U.icon(st, 34)); }
  if (key !== t.key) {
    const first = !key;
    key = t.key; hint = ''; E.nx.classList.remove('on');
    // новая обложка проявляется поверх прежней
    const c = U.bigCover(U.cover(t, 'sc-cv'), t);
    if (!first) c.classList.add('in');
    E.cov.appendChild(c);
    const box = E.cov; setTimeout(() => { while (box.children.length > 1) box.firstElementChild.remove(); }, first ? 0 : 1000);
    const ti = h('div', { class: 'sc-ti' + (first ? '' : ' in') }, h('b', null, t.t), h('span', null, artName(t) + (t.al && !port ? ' · ' + t.al.title : '')));
    E.meta.replaceChildren(ti);
    E.like.replaceChildren(U.likeBtn(t, 26));
    E.ctx.textContent = U.ctx();
    lyrics(t); paint(t);
  }
  keepAwake(); kick();
}
// музыка играет во весь экран — монитор не должен гаснуть
let wakeNo = false;
async function keepAwake() {
  const want = sceneOn && !audio.paused && !document.hidden;
  if (want && !wake && !wakeNo && navigator.wakeLock) {
    wake = 1;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); if (!sceneOn || audio.paused) keepAwake(); }
    catch (e) { wake = null; wakeNo = true; }
  } else if (!want && wake && wake.release) { const w = wake; wake = null; w.release().catch(() => {}); }
}

// ---------- окно ----------
const isFs = () => !!(document.fullscreenElement || (tg && tg.isFullscreen));
function fsToggle(want = !isFs()) {
  try {
    if (tg && tg.initData && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0')) { if (want) tg.requestFullscreen(); else tg.exitFullscreen(); }
    else if (want) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch((e) => log('сцена: во весь экран не вышло — ' + e.message));
    else if (document.fullscreenElement) document.exitFullscreen();
    ownFs = want;
  } catch (e) { log('сцена: во весь экран не вышло — ' + e.message); }
  setTimeout(fsIcon, 400);
}
function fsIcon() { if (E) E.fs.replaceChildren(U.icon(isFs() ? 'fsOut' : 'fsIn', 24)); }
// кнопки и курсор: видны, пока мышь движется, и ещё 3 с
function poke(e) {
  if (e && e.type === 'pointermove' && !e.movementX && !e.movementY) return; // «движение» от смены картинки под мышью
  root.classList.remove('calm');
  clearTimeout(idleT);
  idleT = setTimeout(() => { if (!root) return; if (root.querySelector('.sc-bar:hover, .sc-top .ib:hover, .sk.on') || U.busy()) poke(); else root.classList.add('calm'); }, 3000);
}
const vis = () => { if (!document.hidden) { kick(); lyrStep(true); } keepAwake(); };
export function sceneOpen() {
  if (sceneOn || !current()) return;
  sceneOn = true; key = ''; speed = audio.paused ? 0 : 1; res = 1; slow = [];
  const cv = h('canvas', { class: 'sc-bg' });
  E = {
    cv, cov: h('div', { class: 'sc-cov' }), glow: h('div', { class: 'sc-glow' }), meta: h('div', { class: 'sc-meta' }), lyr: h('div', { class: 'sc-lyr' }), nx: h('div', { class: 'sc-nx' }),
    like: h('span'), ctx: h('span', { class: 'sc-ctx' }),
    play: h('button', { class: 'ib sc-pl', 'aria-label': 'Играть/пауза', onclick: toggle }),
    fs: h('button', { class: 'ib', 'aria-label': 'Во весь экран', title: 'Во весь экран (F11 или двойной щелчок)', onclick: () => fsToggle() }),
  };
  root = h('div', { id: 'scene', onpointermove: poke, onpointerdown: poke, ondblclick: (e) => { if (!e.target.closest('button,.sk,.sc-ln')) fsToggle(); } },
    cv, h('div', { class: 'sc-l' }, h('div', { class: 'sc-cw' }, E.glow, E.cov), E.meta), E.lyr, E.nx,
    h('div', { class: 'sc-top' }, E.ctx, E.fs, U.ibtn('x', () => sceneClose(), '', 24, 'Закрыть сцену')),
    h('div', { class: 'sc-bar' }, h('div', { class: 'sc-sk' }, h('span', { class: 'skc' }, '0:00'), U.seekBar(), h('span', { class: 'skd' }, '')),
      h('div', { class: 'sc-ctl' }, E.like, U.ibtn('prev', () => prev(), '', 30, 'Назад'), E.play, U.ibtn('next', () => next(), '', 30, 'Вперёд'), U.volPop('scVol', 24))));
  root.addEventListener('wheel', wheel, { passive: false });
  document.body.appendChild(root);
  try { G = glInit(cv); if (!G) log('сцена: без видеокарты — фон неподвижный'); } catch (e) { G = null; log('сцена: фон неподвижный — ' + e.message); }
  cv.addEventListener('webglcontextlost', (e) => { if (!sceneOn || !E || E.cv !== cv) return; e.preventDefault(); G = null; cv.remove(); log('сцена: видеокарта сбросилась — фон неподвижный'); if (current()) paint(current()); });
  fsIcon(); size(); sceneTrack();
  pulseStart(audio);
  requestAnimationFrame(() => root && root.classList.add('open'));
  setTimeout(() => { if (sceneOn) document.documentElement.classList.add('sceneon'); }, 500);
  addEventListener('resize', size); document.addEventListener('visibilitychange', vis); document.addEventListener('fullscreenchange', fsIcon); audio.addEventListener('seeked', seeked);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layout(); lyrStep(true); });
  poke(); U.onToggle(true);
}
const seeked = () => { lyrStep(true); kick(); };
export function sceneClose() {
  if (!sceneOn) return;
  sceneOn = false; clearTimeout(idleT); cancelAnimationFrame(raf); raf = 0;
  pulseStop(); keepAwake();
  removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); document.removeEventListener('fullscreenchange', fsIcon); audio.removeEventListener('seeked', seeked);
  if (ownFs && isFs()) fsToggle(false); ownFs = false;
  document.documentElement.classList.remove('sceneon');
  const r = root, g = G; r.classList.remove('open'); root = null; G = null; L = null;
  setTimeout(() => { r.remove(); if (g) { const x = g.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } }, 400);
  U.onToggle(false);
}
export const sceneFs = () => fsToggle();
