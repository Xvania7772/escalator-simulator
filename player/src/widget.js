// Виджет поверх всех окон (компьютер): маленькое окошко с обложкой, строкой песни и кнопками.
// Первый путь — Document Picture-in-Picture (настоящее окошко со своими кнопками, Chromium 116+).
// Второй, если программа так не умеет, — «картинка в картинке» с видео, которое рисуем сами;
// кнопки там — системные (назад / пауза / вперёд), их даёт mediaSession плеера.
import { h, log, store, hash, norm } from './util.js';
import { P, audio, current, posNow, seek, toggle, next, prev, setVolume, getVolumeNow } from './player.js';
import { coverUrl, coverNowUrl, coverBigUrl, hasCover, artName, artistByKey, isLiked } from './catalog.js';
import { coverColor, coverBlur } from './color.js';
import { getLyrics, lineAt, onLyrics } from './lyrics.js';

let U = null;
export function widgetInit(u) { U = u; }
let win = null, E = null, vid = null, cv = null, vt = 0, key = '', lines = null, ear = '', on = -2, art = null, busy = false;
export const widgetOn = () => !!(win || (vid && document.pictureInPictureElement === vid));

const CSS = `
@property --t1 { syntax: '<color>'; inherits: true; initial-value: #1d2430; }
@property --t2 { syntax: '<color>'; inherits: true; initial-value: #0c0f15; }
* { box-sizing: border-box; margin: 0; -webkit-tap-highlight-color: transparent; }
html, body { height: 100%; overflow: hidden; background: #0c0f15; color: #fff; font: 14px/1.25 Inter, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; user-select: none; cursor: default; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; display: grid; place-items: center; cursor: pointer; border-radius: 50%; }
button:focus-visible { outline: 2px solid rgba(255,255,255,.7); }
.w { position: fixed; inset: 0; overflow: hidden; background: linear-gradient(115deg, var(--t1), var(--t2)); transition: --t1 1.2s, --t2 1.2s; }
.bg { position: absolute; inset: -35%; background: center / cover no-repeat; opacity: .8; animation: dr 38s ease-in-out infinite alternate; transition: opacity .8s; }
.paused .bg { animation-play-state: paused; }
@keyframes dr { from { transform: translate(-7%, -5%) rotate(-7deg) scale(1.05); } to { transform: translate(7%, 6%) rotate(9deg) scale(1.25); } }
.w::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent 20%, rgba(0,0,0,.30)); pointer-events: none; }
.cv { position: absolute; left: 0; top: 0; bottom: 0; width: 100vh; -webkit-mask-image: linear-gradient(90deg, #000 60%, transparent); mask-image: linear-gradient(90deg, #000 60%, transparent); }
.cv i { position: absolute; inset: 0; background: center / cover no-repeat; animation: in .8s both; } @keyframes in { from { opacity: 0; } }
.tx { position: absolute; z-index: 2; left: calc(100vh + 2px); right: 16px; top: 0; bottom: 3px; display: flex; flex-direction: column; justify-content: center; transition: opacity .25s, transform .3s; }
.t { font-weight: 700; font-size: clamp(14px, 14vh, 26px); letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.a { font-size: clamp(11.5px, 10vh, 17px); color: rgba(255,255,255,.7); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
.l { display: none; }
/* строки: звучащая крупно, следующая под ней тише; при смене следующая подъезжает и вырастает в звучащую */
.ly .tx { justify-content: flex-start; padding-top: clamp(7px, 7vh, 16px); } .ly .t { flex: none; font-size: clamp(11px, 8.6vh, 16px); font-weight: 600; letter-spacing: 0; color: rgba(255,255,255,.62); } .ly .a { display: none; }
.ly .l { display: block; position: relative; flex: 1; min-height: 0; margin-top: clamp(1px, 1.5vh, 6px); overflow: hidden; -webkit-mask-image: linear-gradient(transparent, #000 9%, #000 82%, transparent); mask-image: linear-gradient(transparent, #000 9%, #000 82%, transparent); }
.l span { position: absolute; left: 0; top: 0; width: 100%; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-wrap: balance; font-weight: 750; letter-spacing: -.018em; font-size: clamp(15px, 15.5vh, 36px); line-height: 1.18; transform-origin: 0 0; will-change: transform; transition: transform .55s cubic-bezier(.22,.8,.2,1), opacity .45s; }
.l span.lg { -webkit-line-clamp: 3; font-size: clamp(12.5px, 12.2vh, 28px); }
.l span.nw { transition: none; }
.c { position: absolute; z-index: 3; left: calc(100vh - 4px); right: 10px; top: 0; bottom: 3px; display: flex; align-items: center; justify-content: center; gap: clamp(2px, 2vw, 14px); opacity: 0; transition: opacity .22s; pointer-events: none; }
.c button { width: clamp(32px, 32vh, 52px); height: clamp(32px, 32vh, 52px); opacity: .9; } .c button:hover { opacity: 1; background: rgba(255,255,255,.12); } .c svg { width: 58%; height: 58%; }
.c .p { width: clamp(40px, 42vh, 66px); height: clamp(40px, 42vh, 66px); background: rgba(255,255,255,.18); } .c .p:hover { background: rgba(255,255,255,.28); }
.w:hover .c, .w:focus-within .c { opacity: 1; pointer-events: auto; } .w:hover .tx { opacity: 0; transform: scale(.985); }
.s { position: absolute; z-index: 4; left: 0; right: 0; bottom: 0; height: 12px; cursor: pointer; } .s::before, .s b { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255,255,255,.16); transition: height .15s; } .s b { right: auto; background: #fff; width: var(--p, 0%); } .s:hover::before, .s:hover b { height: 6px; }
.spin { width: 40%; height: 40%; border: 2.5px solid rgba(255,255,255,.3); border-top-color: #fff; border-radius: 50%; animation: sp .8s linear infinite; } @keyframes sp { to { transform: rotate(360deg); } }
.noc .tx, .noc .c { left: 18px; }
/* почти квадратное или высокое окошко: обложка во всё окно, строка — внизу */
@media (max-aspect-ratio: 17/10) {
  .cv { width: 100%; height: min(100vw, 100vh); bottom: auto; -webkit-mask-image: linear-gradient(#000 52%, transparent); mask-image: linear-gradient(#000 52%, transparent); }
  .w::after { background: linear-gradient(transparent 35%, rgba(0,0,0,.5)); }
  .tx { left: 16px; right: 16px; top: auto; bottom: 16px; justify-content: flex-end; } .t { font-size: clamp(15px, 7vw, 28px); } .a { font-size: clamp(12px, 5vw, 18px); }
  .ly .tx { top: 46%; padding: 0; } .ly .t { font-size: clamp(12px, 4.6vw, 17px); } .l span { font-size: clamp(16px, 7.6vw, 34px); }
  .c { left: 0; right: 0; } .c button { width: clamp(34px, 15vw, 54px); height: clamp(34px, 15vw, 54px); } .c .p { width: clamp(46px, 20vw, 72px); height: clamp(46px, 20vw, 72px); background: rgba(0,0,0,.42); } .w:hover .tx { opacity: 1; transform: none; } .w:hover .cv { filter: brightness(.6); } .cv { transition: filter .25s; }
}
@media (max-height: 84px) { .ly .t { display: none; } }
@media (prefers-reduced-motion: reduce) { .bg { animation: none; } }`;

async function look(t) {
  const u = hasCover(t) ? coverNowUrl(t) || await coverUrl(t) : null;
  const [c, bl] = u ? await Promise.all([coverColor(u), coverBlur(u)]) : [null, null];
  return { u, bl: bl && bl.f, hu: c ? c[0] : hash(norm(t.a || '?')) % 360, sa: c ? Math.min(0.75, c[1] * 1.15) : 0.45 };
}
// строки в окошке: каждая живёт от «следующей» до «ушедшей», поэтому движение непрерывное
const NEXT = 0.7; // во сколько раз следующая мельче
let L = new Map(); // номер строки → элемент
function clearLines() { L.forEach((e) => e.remove()); L = new Map(); }
const nextOf = (i) => { for (let j = i + 1; j < lines.length && j < i + 4; j++) if (lines[j][1]) return j; return -1; };
function flow(i, jump) {
  const box = E.l, j = nextOf(i), far = jump || !L.has(i);
  if (far) clearLines();
  const mk = (n) => { let e = L.get(n); if (!e) { e = h('span', { class: 'nw' }, lines[n][1]); box.append(e); if (e.scrollHeight > e.clientHeight + 3) e.className = 'nw lg'; L.set(n, e); } return e; };
  const c = mk(i), n = j >= 0 ? mk(j) : null, H = box.clientHeight, hc = c.offsetHeight, hn = n ? n.offsetHeight * NEXT : 0, gap = Math.round(c.offsetHeight > 0 ? parseFloat(getComputedStyle(c).fontSize) * 0.34 : 6);
  const y = Math.max(0, Math.min((H - hc - gap - hn) / 2, H * 0.16));
  const put = (e, yy, k, o) => { e.style.transform = 'translate3d(0,' + yy.toFixed(1) + 'px,0) scale(' + k + ')'; e.style.opacity = o; };
  if (far) put(c, y + 14, 1, 0);
  if (n && n.classList.contains('nw')) put(n, y + hc + gap + 16, NEXT, 0);
  void box.offsetWidth;
  c.classList.remove('nw'); if (n) n.classList.remove('nw');
  put(c, y, 1, 1); if (n) put(n, y + hc + gap, NEXT, 0.5);
  L.forEach((e, k) => { if (e === c || e === n) return; put(e, y - e.offsetHeight - 6, 0.94, 0); L.delete(k); setTimeout(() => e.remove(), 560); });
}
onLyrics((k) => { if (key === k) { lines = null; load(k); } });
function load(k) {
  const t = current(); if (!t || t.key !== k) return;
  const ar = artistByKey(t.pa || t.an);
  getLyrics(t, [...new Set([t.a, ar && ar.name].filter(Boolean))]).then((v) => { if (key === k && v.s && v.s.length > 2) { lines = v.s; ear = v.ai === 2 ? 'На слух · ' : ''; on = -2; widgetTick(); } }, () => {});
}
// какая строка на экране: короткий проигрыш (< 5 с) держит прежнюю, в длинном — название песни
function lineNow() {
  if (!lines) return -1;
  let i = lineAt(lines, posNow() + 0.3);
  if (i < 0 || lines[i][1]) return i;
  let j = i; while (j < lines.length && !lines[j][1]) j++;
  let b = i; while (b >= 0 && !lines[b][1]) b--;
  return j < lines.length && b >= 0 && lines[j][0] - lines[b + 1][0] < 5 ? b : -1;
}
// ---------- что показать ----------
export function widgetTick() {
  if (!win && !vid) return;
  const t = current();
  if (!t) return;
  if (key !== t.key) {
    key = t.key; lines = null; on = -2; art = null;
    const k = key;
    if (E) {
      E.w.classList.remove('ly'); clearLines();
      E.t.textContent = t.t; E.a.textContent = artName(t); win.document.title = t.t + ' — ' + artName(t);
      E.like.onclick = () => { U.like(t); likeIcon(t); };
    }
    look(t).then((v) => {
      if (key !== k) return;
      art = v;
      if (E) {
        E.w.style.setProperty('--t1', 'hsl(' + v.hu + ',' + v.sa * 80 + '%,26%)'); E.w.style.setProperty('--t2', 'hsl(' + (v.hu + 24) + ',' + v.sa * 60 + '%,10%)');
        E.bg.style.backgroundImage = v.bl ? 'url("' + v.bl + '")' : 'none';
        const put = (u) => { const i = h('i', { style: { backgroundImage: 'url("' + u + '")' } }); E.cv.appendChild(i); const box = E.cv; setTimeout(() => { while (box.children.length > 1) box.firstElementChild.remove(); }, 900); };
        if (v.u) { put(v.u); coverBigUrl(t).then((b) => { if (b && key === k && E) put(b); }).catch(() => {}); }
        else E.cv.replaceChildren(); // без обложки — только цвет
        E.w.classList.toggle('noc', !v.u);
      } else if (v.u) { const im = new Image(), bg = new Image(); im.src = v.u; if (v.bl) bg.src = v.bl; v.im = im; v.bg = bg; im.onload = bg.onload = () => drawVid(true); }
    }).catch(() => {});
    load(k);
  }
  const i = lineNow();
  if (E) {
    E.w.classList.toggle('paused', audio.paused);
    const st = P.loading ? 'l' : audio.paused ? 'play' : 'pause';
    if (E.st !== st) { E.st = st; E.play.replaceChildren(st === 'l' ? h('div', { class: 'spin' }) : U.icon(st, 30)); }
    likeIcon(t);
    const d = audio.duration || t.d || 0;
    E.s.style.setProperty('--p', (d ? Math.min(100, posNow() / d * 100) : 0) + '%');
    if (i !== on) {
      const was = on; on = i;
      E.w.classList.toggle('ly', i >= 0);
      E.t.textContent = i >= 0 ? ear + t.t + ' — ' + artName(t) : t.t;
      if (i >= 0) flow(i, was < 0 || i < was); else clearLines();
    }
  } else if (i !== on) { vFrom = on; on = i; vAt = performance.now(); clearInterval(vA); vA = setInterval(() => { drawVid(true); if (performance.now() - vAt > V_MS || !cv) clearInterval(vA); }, 33); drawVid(true); } else drawVid(false);
}
function likeIcon(t) { const l = isLiked(t); if (E.lk === l) return; E.lk = l; E.like.replaceChildren(U.icon(l ? 'heart' : 'heartO', 24)); }

// ---------- настоящее окошко ----------
async function openDoc() {
  const w = await window.documentPictureInPicture.requestWindow({ width: 440, height: 156 });
  const d = w.document;
  d.documentElement.lang = 'ru';
  const st = d.createElement('style'); st.textContent = CSS; d.head.append(st);
  // шрифт страницы — и сюда
  for (const f of document.fonts || []) { try { d.fonts.add(f); } catch (e) {} }
  const b = (n, f, l, c = '') => h('button', { class: c, 'aria-label': l, title: l, onclick: f }, n ? U.icon(n, 24) : null);
  E = { bg: h('div', { class: 'bg' }), cv: h('div', { class: 'cv' }), t: h('div', { class: 't' }), a: h('div', { class: 'a' }), l: h('div', { class: 'l' }), play: b('', toggle, 'Играть/пауза', 'p'), like: b('', null, 'Любимое'), s: h('div', { class: 's', onclick: (e) => { const dd = audio.duration || 0; if (dd) { seek(e.clientX / w.innerWidth * dd); on = -2; widgetTick(); } } }, h('b')) };
  E.w = h('div', { class: 'w' }, E.bg, E.cv, h('div', { class: 'tx' }, E.t, E.a, E.l), h('div', { class: 'c' }, E.like, b('prev', () => prev(), 'Назад'), E.play, b('next', () => next(), 'Вперёд'), b('up', () => { try { window.focus(); } catch (e) {} U.open(); }, 'Открыть плеер')), E.s);
  d.body.append(E.w);
  d.addEventListener('wheel', (e) => { e.preventDefault(); setVolume(Math.min(1, Math.max(0, getVolumeNow() + (e.deltaY < 0 ? 0.05 : -0.05)))); }, { passive: false });
  d.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.code === 'ArrowRight') next(); else if (e.code === 'ArrowLeft') prev(); else if (e.code === 'Escape' || e.code === 'KeyW') w.close();
  });
  w.addEventListener('pagehide', () => { if (win === w) { clearLines(); win = null; E = null; key = ''; U.onToggle(false); log('виджет: закрыт'); } });
  w.addEventListener('resize', () => { if (lines && on >= 0) { on = -2; widgetTick(); } });
  win = w; key = '';
  // окно плеера свёрнуто — его таймеры спят; у виджета свои
  const loop = () => { if (win !== w) return; widgetTick(); w.setTimeout(loop, 200); };
  loop();
}
// ---------- запасной путь: своё «видео» ----------
let vLast = 0, vFrom = -2, vAt = 0, vA = 0;
const V_MS = 480, VS = 1.3; // смена строки; рисуем в 1,3 раза крупнее 800×272 — для чётких букв
function cutLines(x, s, w) {
  const out = []; let l = '';
  for (const q of s.split(' ')) { if (l && x.measureText(l + ' ' + q).width > w) { out.push(l); l = q; } else l = l ? l + ' ' + q : q; }
  if (l) out.push(l); return out;
}
function wrap(x, s, w, max) {
  let l = cutLines(x, s, w);
  if (l.length > max) { l = l.slice(0, max); let z = l[max - 1]; while (z && x.measureText(z + '…').width > w) z = z.slice(0, -1); l[max - 1] = z.trimEnd() + '…'; return l; }
  // строки поровну, без одинокого последнего слова
  if (l.length > 1) { let a = w * 0.5, b = w; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (cutLines(x, s, m).length > l.length) a = m; else b = m; } l = cutLines(x, s, b); }
  return l;
}
function drawVid(force) {
  if (!cv || (!force && Date.now() - vLast < 900)) return;
  vLast = Date.now();
  const t = current(), x = cv.getContext('2d'), W = 800, H = 272, v = art;
  if (!t) return;
  x.setTransform(VS, 0, 0, VS, 0, 0);
  const hu = v ? v.hu : 215, sa = v ? v.sa * 80 : 20;
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'hsl(' + hu + ',' + sa + '%,26%)'); g.addColorStop(1, 'hsl(' + (hu + 24) + ',' + sa * 0.75 + '%,10%)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const ok = (i) => i && i.complete && i.naturalWidth;
  if (v && ok(v.bg)) { x.globalAlpha = 0.8; x.drawImage(v.bg, -W * 0.1, -W * 0.35, W * 1.2, W * 1.2); x.globalAlpha = 1; }
  let L = 34; // левый край текста
  if (v && ok(v.im)) {
    const o = document.createElement('canvas'); o.width = o.height = Math.round(H * VS); const y = o.getContext('2d'); y.scale(VS, VS);
    const iw = v.im.naturalWidth, ih = v.im.naturalHeight, q = Math.min(iw, ih); y.drawImage(v.im, (iw - q) / 2, (ih - q) / 2, q, q, 0, 0, H, H);
    const m = y.createLinearGradient(H * 0.6, 0, H, 0); m.addColorStop(0, '#000'); m.addColorStop(1, 'transparent'); y.globalCompositeOperation = 'destination-in'; y.fillStyle = m; y.fillRect(0, 0, H, H);
    x.drawImage(o, 0, 0, H, H); L = H + 6;
  }
  const w = W - L - 30, s = lines && on >= 0, F = 'Inter, "Segoe UI", sans-serif';
  x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
  const one = (txt) => { if (x.measureText(txt).width <= w) return txt; let z = txt; while (z && x.measureText(z + '…').width > w) z = z.slice(0, -1); return z + '…'; };
  if (s) {
    x.globalAlpha = 0.62; x.font = '600 23px ' + F; x.fillText(one(ear + t.t + ' — ' + artName(t)), L, 46); x.globalAlpha = 1;
    const T = 62, B = H - 16, SZ = 41, LH = 48, NK = 0.68;
    x.font = '700 ' + SZ + 'px ' + F;
    const pose = (i) => { const lg = cutLines(x, lines[i][1], w).length > 2, z = lg ? 0.76 : 1, c = wrap(x, lines[i][1], w / z, lg ? 3 : 2), j = nextOf(i), n = j >= 0 ? wrap(x, lines[j][1], w / NK, c.length > 1 ? 1 : 2) : [], hh = c.length * LH * z + (n.length ? 14 + n.length * LH * NK : 0), y = T + Math.max(0, Math.min(26, (B - T - hh) / 2)); return { c, z, j, n, y, ny: y + c.length * LH * z + 14 }; };
    const put = (ls, y, k, al) => { if (al <= 0.01) return; x.save(); x.globalAlpha = al; x.translate(L, y); x.scale(k, k); ls.forEach((l, i) => x.fillText(l, 0, SZ * 0.94 + i * LH)); x.restore(); };
    const p = pose(on), q = Math.min(1, (performance.now() - vAt) / V_MS), e = 1 - Math.pow(1 - q, 3), mix = (a, b) => a + (b - a) * e;
    const o = vFrom >= 0 && vFrom < on && lines[vFrom] ? pose(vFrom) : null, grow = o && o.j === on;
    if (o && q < 1) put(o.c, mix(o.y, o.y - 54), o.z, 1 - e * 1.4);
    put(p.c, mix(grow ? o.ny : p.y + 18, p.y), grow ? mix(NK, p.z) : p.z, grow ? mix(0.5, 1) : e);
    put(p.n, mix(p.ny + 26, p.ny), NK, 0.5 * e);
  } else { x.font = '700 42px ' + F; x.fillText(one(t.t), L, H / 2 - 4); x.globalAlpha = 0.7; x.font = '400 28px ' + F; x.fillText(one(artName(t)), L, H / 2 + 38); x.globalAlpha = 1; }
  const d = audio.duration || t.d || 0; x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(0, H - 6, W, 6); x.fillStyle = '#fff'; x.fillRect(0, H - 6, d ? W * Math.min(1, posNow() / d) : 0, 6);
}
async function openVid() {
  cv = document.createElement('canvas'); cv.width = Math.round(800 * VS); cv.height = Math.round(272 * VS); vFrom = -2;
  const v = document.createElement('video'); v.muted = true; v.playsInline = true;
  v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;left:0;bottom:0';
  document.body.append(v);
  vid = v; key = ''; widgetTick(); drawVid(true);
  v.srcObject = cv.captureStream(30);
  const end = () => { if (vid !== v) return; clearInterval(vt); clearInterval(vA); vid = null; cv = null; key = ''; v.srcObject && v.srcObject.getTracks().forEach((t) => t.stop()); v.remove(); U.onToggle(false); };
  try { await v.play(); await v.requestPictureInPicture(); } catch (e) { end(); throw e; }
  v.addEventListener('leavepictureinpicture', () => { end(); log('виджет: закрыт'); });
  vt = setInterval(widgetTick, 250);
}
const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('нет ответа')), ms))]);
export async function widgetToggle() {
  if (win) { win.close(); return; }
  if (vid) { document.exitPictureInPicture().catch(() => {}); return; }
  if (!current() || busy) return;
  busy = true;
  const why = [], ver = window.APP_VER || '1';
  // попытка открыть окошко «съедает» нажатие, и видео сразу после неё браузер уже не разрешит — в этой версии
  // плеера к окошку больше не возвращаемся (wgdoc — одна строка в localStorage)
  const noDoc = store.get('wgdoc') === ver;
  try {
    if (window.documentPictureInPicture && !noDoc) {
      try { await soon(openDoc(), 4000); log('виджет: открыт отдельным окошком'); U.onToggle(true); return; }
      catch (e) { why.push('окошко — ' + e.message); store.set('wgdoc', ver); }
    } else why.push('окошко — программа не умеет');
    if (document.pictureInPictureEnabled) {
      try { await soon(openVid(), 4000); log('виджет: открыт как видео (' + why.join('; ') + ')'); U.onToggle(true); return; }
      catch (e) { why.push('видео — ' + e.message); if (e.name === 'NotAllowedError' && !noDoc) { log('виджет: ' + why.join('; ')); U.again(); return; } }
    } else why.push('видео — программа не умеет');
    log('виджет: не открылся: ' + why.join('; '));
    U.fail();
  } finally { busy = false; }
}
