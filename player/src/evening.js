// «Вечер с альбомом» (компьютер): пластинка крутится, игла идёт по дорожкам, стороны А и Б, история альбома и кто играл.
// Два вида: широкий (пластинка слева, буклет справа) и маленькое вертикальное окно (пластинка сверху, буклет выезжает).
// Почти всё движение — на видеокарте средствами браузера: вращение, свет и рука не нагружают процессор.
import { h, fmtDur, store } from './util.js';
import { P, audio, current, playContext, playAt, seek, toggle, next, prev, stopAfter } from './player.js';
import { C, artistByKey, coverUrl, hasCover, RT_NAME } from './catalog.js';
import { coverColor, coverBlur } from './color.js';
import { albumInfo } from './albuminfo.js';
import { artistInfo } from './artinfo.js';
import { isFs, fsToggle } from './scene.js';
import { keepAwake } from './wake.js';

let U = null;
export function eveInit(u) { U = u; }
export let eveOn = false;
let root = null, E = null, al = null, sides = [], side = -1, spin = null, spinT = 0, tm = 0, idleT = 0, hideT = 0, ownFs = false, done = false, wasRepeat = null, flipT = 0, R = 200, tab = 's', curKey = '', started = false;
const LET = 'АБВГДЕЖЗИКЛМНОПРСТ';
const OUT = 0.955, LABEL = 0.345; // край дорожек и наклейка, в долях радиуса

// ---------- стороны ----------
// Как на настоящей пластинке: на сторону — до ~25 минут, режем между песнями так, чтобы стороны вышли поровну
function split(tracks) {
  const sum = tracks.reduce((s, t) => s + (t.d || 200), 0);
  const n = tracks.length < 2 ? 1 : Math.min(tracks.length, LET.length, 2 * Math.max(1, Math.ceil(sum / (50 * 60))));
  const out = []; let i = 0, left = sum;
  for (let k = 0; k < n; k++) {
    const want = left / (n - k), l = []; let s = 0;
    while (i < tracks.length && tracks.length - i > n - k - 1) {
      const d = tracks[i].d || 200;
      if (l.length && k < n - 1 && s + d / 2 > want) break;
      l.push(tracks[i++]); s += d;
    }
    left -= s;
    if (l.length) out.push({ list: l, sum: s, inn: 0.41 + 0.17 * (1 - Math.min(1, s / 1200)) }); // короткая сторона не доходит до наклейки
  }
  return out;
}
const radius = (sd, sec) => OUT - (OUT - sd.inn) * Math.min(1, Math.max(0, sec / sd.sum));

// ---------- пластинка ----------
function drawDisc(cv, sd) {
  const px = Math.min(1700, Math.round(R * 2 * Math.min(2, devicePixelRatio || 1)));
  cv.width = cv.height = px;
  const x = cv.getContext('2d'), c = px / 2, ring = (r, w, st) => { x.beginPath(); x.arc(c, c, r * c, 0, 7); x.lineWidth = w; x.strokeStyle = st; x.stroke(); };
  const g = x.createRadialGradient(c, c, c * 0.3, c, c, c);
  g.addColorStop(0, '#141315'); g.addColorStop(0.62, '#0e0d0f'); g.addColorStop(0.955, '#121113'); g.addColorStop(0.985, '#1d1b1d'); g.addColorStop(1, '#0a0a0b');
  x.fillStyle = g; x.beginPath(); x.arc(c, c, c - 0.5, 0, 7); x.fill();
  // дорожки: тонкие круги чуть разной яркости — каждый раз одинаковые для этого альбома
  let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const st = 1.55 / c; let tone = 0.05;
  for (let r = sd.inn; r < OUT; r += st) { tone += (0.05 - tone) * 0.12 + (rnd() - 0.5) * 0.034; ring(r, 0.8, 'rgba(255,246,235,' + Math.max(0.012, Math.min(0.13, tone)).toFixed(3) + ')'); }
  for (let r = LABEL + 0.012; r < sd.inn - 0.012; r += 0.022) ring(r, 0.7, 'rgba(255,255,255,.045)');
  // промежутки между песнями
  let s = 0;
  sd.list.forEach((t, i) => { s += t.d || 200; if (i < sd.list.length - 1) { const r = radius(sd, s); ring(r, px * 0.0052, '#0b0a0c'); ring(r + 0.0035, 1, 'rgba(255,240,220,.17)'); ring(r - 0.0035, 1, 'rgba(255,240,220,.07)'); } });
  ring(OUT + 0.004, 1.2, 'rgba(255,244,230,.14)'); ring(sd.inn - 0.004, 1.2, 'rgba(255,244,230,.12)');
}
// рука тонарма: стоит справа сверху; угол считаем по настоящей геометрии — игла всегда ровно над своей дорожкой
const PX = 1.126, PY = -0.945, D = Math.hypot(PX, PY), LA = 1.57, REST = -3;
const PHI = Math.atan2(PX, -PY) * 180 / Math.PI;
const armAt = (r) => PHI - Math.acos((D * D + LA * LA - r * r) / (2 * D * LA)) * 180 / Math.PI;
const ARM = `<svg viewBox="-60 -60 120 460" aria-hidden="true"><defs>
<linearGradient id="evm" x1="0" x2="1"><stop offset="0" stop-color="#7d776f"/><stop offset=".32" stop-color="#f3ede3"/><stop offset=".55" stop-color="#c9c1b5"/><stop offset="1" stop-color="#6b655d"/></linearGradient>
<linearGradient id="evw" x1="0" x2="1"><stop offset="0" stop-color="#26241f"/><stop offset=".35" stop-color="#8f887c"/><stop offset=".6" stop-color="#57524a"/><stop offset="1" stop-color="#1b1916"/></linearGradient>
<radialGradient id="evp" cx=".36" cy=".3"><stop offset="0" stop-color="#e9e2d6"/><stop offset=".5" stop-color="#8c857a"/><stop offset="1" stop-color="#34312c"/></radialGradient></defs>
<rect x="-10" y="-50" width="20" height="26" rx="4" fill="url(#evw)"/><rect x="-3" y="-28" width="6" height="30" fill="url(#evm)"/>
<rect x="-3.2" y="0" width="6.4" height="288" rx="3" fill="url(#evm)"/>
<g transform="translate(0 286)"><path d="M-6-4h12l2 32q0 7-8 7t-8-7z" fill="url(#evw)"/><path d="M8 4l7 5" stroke="#cfc7ba" stroke-width="2" stroke-linecap="round"/><rect x="-4.5" y="12" width="9" height="15" rx="2" fill="#c98b4a"/><circle cy="30" r="1.6" fill="#ffe9c9"/></g></svg>`;
const PIVOT = '<svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="34" fill="#1a1816"/><circle r="33" fill="none" stroke="#fff" stroke-opacity=".12"/><circle r="17" fill="url(#evp)"/><circle r="6" fill="#4a463f"/></svg>';

let armPh = REST;
function arm(ph, mode) { // mode: 'go' — плавно переносим, иначе идёт вместе с музыкой
  if (!E) return;
  armPh = ph;
  E.arm.style.transition = mode === 'go' ? 'transform 1.15s cubic-bezier(.45,.05,.2,1)' : 'transform 1s linear';
  E.arm.style.transform = 'rotate(' + ph.toFixed(3) + 'deg)';
}
let ramp = 0;
function turn(on) { // мотор: разгоняется и останавливается не рывком
  if (!spin) return;
  cancelAnimationFrame(ramp);
  const to = on ? 1 : 0; let v = spin.playbackRate, was = performance.now();
  if (on && spin.playState !== 'running') spin.play();
  const f = (n) => { const k = Math.min(0.1, (n - was) / 1000); was = n; v += (to - v) * (1 - Math.exp(-k / (on ? 0.35 : 0.5))); if (!spin) return; if (Math.abs(to - v) < 0.012) { spin.playbackRate = to; if (!to) spin.pause(); return; } spin.playbackRate = v; ramp = requestAnimationFrame(f); };
  ramp = requestAnimationFrame(f);
}
function sideOf(t) { for (let i = 0; i < sides.length; i++) { let s = 0; for (const x of sides[i].list) { if (x.key === t.key) return { i, s, t: x }; s += x.d || 200; } } return null; }
function putSide(i, flip) {
  const sd = sides[i];
  const set = () => { side = i; drawDisc(E.cv, sd); E.lab.dataset.s = 'Сторона ' + LET[i]; if (E.labS) E.labS.textContent = LET[i]; };
  clearTimeout(flipT); E.rec.classList.remove('flip');
  if (!flip) { set(); return; }
  E.root.classList.add('up'); arm(REST + 6, 'go');
  void E.rec.offsetWidth; E.rec.classList.add('flip');
  flipT = setTimeout(() => { if (!E) return; set(); flipT = setTimeout(() => { if (!E) return; E.rec.classList.remove('flip'); flipT = 0; root.classList.toggle('up', audio.paused || P.loading); follow('go'); }, 760); }, 960);
}
function follow(mode) {
  const t = current(), o = t && sideOf(t);
  if (!o || flipT) return;
  const d = audio.duration || t.d || 200, x = Math.min(1, audio.currentTime / d) * (o.t.d || 200);
  arm(armAt(radius(sides[o.i], o.s + x)), mode);
}

// ---------- буклет ----------
const para = (s) => s.split('\n').filter((x) => x.trim()).map((x) => h('p', null, x));
const RUM = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const when = (d) => { const m = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?/.exec(d || ''); return !m ? '' : m[3] ? +m[3] + ' ' + RUM[m[2] - 1] + ' ' + m[1] + ' года' : m[1] + ' год'; };
let info = null, band = null;
const isBand = () => band && !band.n;
function lineup() { // кто был в группе в год альбома — только у кого годы известны
  const y = +(((info && !info.n && info.date) || '').slice(0, 4) || al.year);
  if (!isBand() || !y) return [];
  return band.members.filter(([, b, e, was]) => b && +b <= y && (e ? +e >= y : !was)).map((x) => [x[0], '']);
}
function pages() {
  const p = [['s', sides.length > 1 ? 'Стороны' : 'Песни']], ok = info && !info.n;
  if ((ok && info.wiki) || (isBand() && band.wiki)) p.push(['h', ok && info.wiki ? 'История' : 'О группе']);
  if ((ok && (info.play.length || info.guests.length || info.work.length)) || lineup().length) p.push(['c', 'Кто играл']);
  return p;
}
function drawTabs() {
  const p = pages();
  if (!p.some((x) => x[0] === tab)) tab = 's';
  E.tabs.replaceChildren(...p.map(([k, n]) => h('button', { class: k === tab ? 'on' : '', 'data-k': k, onclick: () => {
    const bk = E.root.classList.contains('bk');
    if (E.root.classList.contains('port') && bk && tab === k) { book(false); return; }
    if (tab !== k) { tab = k; drawTabs(); drawPage(); }
    book(true);
  } }, n)));
}
function book(on) { E.root.classList.toggle('bk', on); poke(); }
const names = (l) => h('div', { class: 'ev-cr' }, l.map(([n, r]) => h('div', null, h('b', null, n), r ? h('span', null, r) : null)));
const link = (w) => 'https://' + w.lang + '.wikipedia.org/wiki/' + encodeURIComponent(w.title.replace(/ /g, '_'));
const src = (w) => h('div', { class: 'ev-src' }, 'Данные: MusicBrainz', w ? [', ', h('a', { href: link(w), onclick: (e) => { e.preventDefault(); U.openUrl(link(w)); } }, 'Википедия'), ' (CC BY-SA)'] : null);
function drawPage() {
  const b = E.body, ok = info && !info.n;
  let el;
  if (tab === 'h') {
    const w = ok && info.wiki;
    el = w ? h('div', { class: 'ev-tx' }, w.parts.map(([t, x], i) => [t ? h('h3', null, t) : null, h('div', { class: i ? '' : 'lead' }, para(x))]), src(w))
      : h('div', { class: 'ev-tx' }, h('div', { class: 'lead' }, para(band.wiki.text)), src(band.wiki));
  } else if (tab === 'c') {
    const ln = ok && info.play.length ? [] : lineup(), y = ((ok && info.date) || '').slice(0, 4) || al.year;
    el = h('div', { class: 'ev-tx' },
      ok && info.play.length ? [h('h3', null, 'На альбоме играли'), names(info.play)] : ln.length ? [h('h3', null, 'Состав группы — ' + y + ' год'), names(ln)] : null,
      ok && info.guests.length ? [h('h3', null, 'Приглашённые'), names(info.guests)] : null,
      ok && info.work.length ? [h('h3', null, 'За пультом и над обложкой'), names(info.work)] : null,
      ok && info.place.length ? [h('h3', null, 'Где записан'), h('p', null, info.place.join(', '))] : null, src(null));
  } else {
    let n = 0;
    el = h('div', { class: 'ev-sd' }, sides.map((s, i) => h('section', { 'data-i': i }, sides.length > 1 ? h('h3', null, 'Сторона ' + LET[i], h('span', null, Math.round(s.sum / 60) + ' мин')) : null,
      s.list.map((t) => h('div', { class: 'ev-tr', 'data-k': t.key, onclick: () => start(t) }, h('i', null, String(++n)), h('b', null, t.t), h('span', null, fmtDur(t.d)))))));
  }
  b.replaceChildren(el); b.scrollTop = 0;
  if (tab === 's') mark(true);
}
function mark(jump) {
  if (!E) return;
  E.body.querySelectorAll('.ev-tr').forEach((r) => { const on = r.dataset.k === curKey && !done; r.classList.toggle('on', on); if (on && jump) { const y = r.offsetTop - E.body.clientHeight / 2; if (y > 0) E.body.scrollTop = y; } });
  E.body.querySelectorAll('section').forEach((s) => s.classList.toggle('on', +s.dataset.i === side));
}
function facts() {
  const ok = info && !info.n, d = ok && info.date && (!al.year || Math.abs(+info.date.slice(0, 4) - al.year) <= 1) ? info.date : String(al.year || '');
  E.facts.textContent = [when(d), RT_NAME[al.rt || 0], ok && info.label].filter(Boolean).join(' · ');
}
function loadInfo() {
  const my = al, upd = () => { if (E && al === my) { facts(); const t = tab, was = pages().length; drawTabs(); if (tab !== t || (tab === 'c' && was)) drawPage(); } };
  info = band = null; facts();
  const a = artistByKey(al.ark);
  albumInfo(al).then((v) => { if (al === my) { info = v; upd(); } }).catch(() => {}).then(() => (a ? artistInfo(a) : null)).then((v) => { if (v && al === my) { band = v; upd(); } }).catch(() => {});
}

// ---------- игра ----------
function start(t) {
  P.shuffle = false; // только на этот вечер, настройку не меняем
  if (t && P.ctx && P.ctx.type === 'album' && P.ctx.id === al.key) { const i = P.queue.findIndex((x) => x.t.key === t.key && !x.manual); if (i >= 0) { playAt(i); return; } }
  playContext({ type: 'album', id: al.key, title: al.title }, t || al.tracks[0]);
}
export function eveTrack() {
  if (!eveOn) return;
  const t = current(), o = t && sideOf(t);
  if (!o) { if (started) eveClose(); return; }
  started = true;
  const play = !audio.paused && !P.loading;
  const end = !play && !P.loading && P.qi >= P.queue.length - 1 && audio.ended;
  if (end !== done) { done = end; root.classList.toggle('done', done); if (done) { arm(REST, 'go'); finale(); } curKey = ''; }
  root.classList.toggle('paused', !play); root.classList.toggle('up', !play || !!flipT);
  if (E.on !== !audio.paused) { E.on = !audio.paused; turn(E.on); }
  const st = P.loading ? 'l' : audio.paused ? 'play' : 'pause';
  if (E.st !== st) { E.st = st; for (const b of [E.play, E.play2]) b.replaceChildren(st === 'l' ? h('div', { class: 'spin' }) : U.icon(st, b === E.play ? 32 : 24)); }
  if (curKey !== t.key) {
    const first = !curKey; curKey = t.key;
    if (o.i !== side) putSide(o.i, side >= 0 && !document.hidden);
    else if (!done) follow('go');
    if (!done) E.now.replaceChildren(h('b', { class: first ? '' : 'in' }, t.t), h('span', null, sides.length > 1 ? 'Сторона ' + LET[o.i] : al.artist));
    E.like.replaceChildren(U.likeBtn(t, 24));
    mark(!E.root.classList.contains('hov'));
  }
  if (!done && !flipT && play && armPh < 5) follow('go');
  awake();
}
function finale() {
  const a = artistByKey(al.ark), y = +al.year || 0;
  const nx = a && y ? a.albums.filter((x) => x.key !== al.key && +x.year > y && !(x.rt > 2) && x.tracks.length > 3).sort((p, q) => p.year - q.year)[0] : null;
  E.now.replaceChildren(h('b', { class: 'in' }, 'Пластинка доиграла'), h('div', { class: 'ev-fin' }, h('button', { onclick: () => start() }, 'С начала'),
    nx ? h('button', { onclick: () => { eveClose(true); setTimeout(() => eveOpen(nx), 420); } }, 'Следующий: ' + nx.title + ', ' + nx.year) : null));
}
const awake = () => keepAwake(eveOn && !audio.paused && !document.hidden);
const tick = () => { if (E && !document.hidden && !audio.paused && !flipT && !done && armPh > 5) follow(''); };
const jumped = () => follow('go');
// наведение на пластинку: какая песня под курсором; щелчок ставит иглу туда
function under(e) {
  const b = E.hit.getBoundingClientRect(), dx = (e.clientX - b.left) / b.width * 2 - 1, dy = (e.clientY - b.top) / b.height * 2 - 1, r = Math.hypot(dx, dy), sd = sides[side];
  if (!sd || r > 1 || r < sd.inn - 0.02) return null;
  let s = Math.min(sd.sum - 1, Math.max(0, (OUT - r) / (OUT - sd.inn) * sd.sum));
  for (const t of sd.list) { const d = t.d || 200; if (s < d) return { t, s, r }; s -= d; }
  return null;
}
function hover(e) {
  const u = !flipT && under(e);
  E.ring.style.opacity = E.tip.style.opacity = u ? 1 : 0; E.hit.style.cursor = u ? 'pointer' : '';
  if (!u) return;
  E.ring.style.transform = 'scale(' + u.r.toFixed(3) + ')';
  E.tip.replaceChildren(h('b', null, u.t.t), ' ' + fmtDur(u.s));
  const b = E.deck.getBoundingClientRect(), w = E.tip.offsetWidth, x = Math.max(6 - b.left, Math.min(innerWidth - w - 6 - b.left, e.clientX - b.left - w / 2));
  E.tip.style.transform = 'translate(' + x + 'px,' + (e.clientY - b.top - 42) + 'px)';
}
function drop(e) {
  const u = !flipT && under(e);
  if (E.root.classList.contains('port') && E.root.classList.contains('bk')) { book(false); return; }
  if (!u) { toggle(); return; }
  const cur = current();
  if (cur && cur.key === u.t.key && !done) { seek(u.s); if (audio.paused && !P.loading) toggle(); return; }
  const i = P.queue.findIndex((x) => x.t.key === u.t.key && !x.manual);
  if (i >= 0) playAt(i, { seek: u.s }); else start(u.t);
}

// ---------- окно ----------
function size() {
  if (!root) return;
  const W = innerWidth, H = innerHeight, port = W < 760 || W < H * 1.1;
  root.classList.toggle('port', port); root.classList.toggle('land', !port);
  R = Math.round(port ? Math.min(W * 0.385, H * 0.213) : Math.min(W * 0.215, H * 0.325));
  root.style.setProperty('--r', R + 'px');
  const k = R * LA / 316; // длина руки на рисунке — 316
  E.arm.style.width = E.piv.style.width = 120 * k + 'px'; E.arm.style.height = 460 * k + 'px'; E.piv.style.height = 120 * k + 'px';
  for (const e of [E.arm, E.piv]) { e.style.left = R * (1 + PX) - 60 * k + 'px'; e.style.top = R * (1 + PY) - 60 * k + 'px'; }
  E.arm.style.transformOrigin = 60 * k + 'px ' + 60 * k + 'px';
  if (side >= 0) drawDisc(E.cv, sides[side]);
}
function poke(e) {
  if (!root || (e && e.type === 'pointermove' && !e.movementX && !e.movementY)) return;
  root.classList.remove('calm'); clearTimeout(idleT);
  idleT = setTimeout(() => { if (!root) return; if (root.querySelector('.ev-ctl:hover, .ev-top .ib:hover, .sk.on') || U.busy()) poke(); else root.classList.add('calm'); }, 3500);
}
const vis = () => { if (!document.hidden) follow('go'); awake(); };
const fsi = () => { if (E) E.fs.replaceChildren(U.icon(isFs() ? 'fsOut' : 'fsIn', 24)); };
const full = () => { ownFs = !isFs(); fsToggle(); setTimeout(fsi, 420); };
export function eveOpen(a) {
  if (eveOn || !a || !a.tracks.length) return;
  if (!document.getElementById('evcss')) document.head.appendChild(h('style', { id: 'evcss' }, CSS));
  clearTimeout(hideT);
  al = { ...a, tracks: a.tracks.slice() }; sides = split(al.tracks); side = -1; eveOn = true; done = false; curKey = ''; tab = 's'; armPh = REST; started = false; flipT = 0;
  const pb = (c) => h('button', { class: 'ib ' + c, 'aria-label': 'Играть/пауза', onclick: () => (done ? start() : toggle()) });
  E = { cv: h('canvas'), lab: h('div', { class: 'ev-lab' }), arm: h('div', { class: 'ev-arm' }), piv: h('div', { class: 'ev-piv' }), ring: h('div', { class: 'ev-ring' }), tip: h('div', { class: 'ev-tip' }),
    now: h('div', { class: 'ev-now' }), like: h('span'), play: pb('ev-pl'), play2: pb('ev-p2'), facts: h('div', { class: 'ev-f' }), tabs: h('div', { class: 'ev-tabs' }), body: h('div', { class: 'ev-body' }),
    fs: h('button', { class: 'ib', 'aria-label': 'Во весь экран', title: 'Во весь экран (двойной щелчок)', onclick: full }), slv: h('div', { class: 'ev-slv' }, U.bigCover(U.cover(al, ''), al)) };
  E.arm.innerHTML = ARM; E.piv.innerHTML = PIVOT;
  E.labS = h('em');
  E.lab.append(U.bigCover(U.cover(al, ''), al), E.labS);
  E.disc = h('div', { class: 'ev-disc' }, E.cv, E.lab);
  E.hit = h('div', { class: 'ev-hit', onpointermove: hover, onpointerleave: () => { E.ring.style.opacity = E.tip.style.opacity = 0; }, onclick: drop });
  E.rec = h('div', { class: 'ev-rec' }, E.disc, h('div', { class: 'ev-shine' }), h('div', { class: 'ev-pin' }));
  E.deck = h('div', { class: 'ev-deck' }, E.slv, h('div', { class: 'ev-plat' }), E.rec, E.ring, E.hit, E.piv, E.arm, E.tip);
  const art = artistByKey(al.ark);
  E.bg = h('div', { class: 'ev-bg' });
  root = E.root = h('div', { id: 'eve', onpointermove: poke, onpointerdown: poke, ondblclick: (e) => { if (!e.target.closest('button,.sk,.ev-deck,.ev-book')) full(); } },
    E.bg, h('div', { class: 'ev-lamp' }), E.deck,
    h('div', { class: 'ev-hd' }, h('h1', { class: al.title.length > 34 ? 'long' : '' }, al.title), h('div', { class: 'ev-ar' }, art ? art.name : al.artist), E.facts),
    E.now,
    h('div', { class: 'ev-ctl' }, h('div', { class: 'ev-sk' }, h('span', { class: 'skc' }, '0:00'), U.seekBar(), h('span', { class: 'skd' }, '')),
      h('div', { class: 'ev-bt' }, E.like, U.ibtn('prev', () => prev(), '', 28, 'Назад'), E.play, U.ibtn('next', () => next(), '', 28, 'Вперёд'), U.volPop('evVol', 24))),
    h('div', { class: 'ev-book', onpointerenter: () => root && root.classList.add('hov'), onpointerleave: () => root && root.classList.remove('hov') }, E.tabs, E.body),
    h('div', { class: 'ev-top' }, h('span', null, 'Вечер с альбомом'), E.play2, E.fs, U.ibtn('x', () => eveClose(), '', 24, 'Закрыть')));
  document.body.appendChild(root);
  size(); drawTabs(); drawPage(); fsi(); loadInfo();
  if (E.disc.animate) { spin = E.disc.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 1800, iterations: Infinity }); spin.playbackRate = 0; spin.pause(); } // 33⅓ оборота в минуту
  arm(REST); E.on = false; E.st = '';
  (async () => { // свет комнаты — от обложки
    const my = al, u = hasCover(al) ? await coverUrl(al) : null, [c, b] = u ? await Promise.all([coverColor(u), coverBlur(u)]) : [null, null];
    if (!E || al !== my) return;
    if (b) { E.bg.style.backgroundImage = 'url("' + b.f + '")'; }
    const hu = c && c[1] > 0.1 ? c[0] : 28, sa = c && c[1] > 0.1 ? Math.min(0.55, c[1]) : 0.3;
    root.style.setProperty('--ac', 'hsl(' + Math.round(hu) + ',' + Math.round(sa * 100) + '%,72%)');
    U.tint(hu, sa * 0.6);
  })().catch(() => {});
  wasRepeat = P.repeat; P.repeat = 'off'; stopAfter(new Set(al.tracks.map((t) => t.key)));
  requestAnimationFrame(() => root && root.classList.add('open'));
  setTimeout(() => { if (eveOn) document.documentElement.classList.add('sceneon'); }, 500);
  addEventListener('resize', size); document.addEventListener('visibilitychange', vis); document.addEventListener('fullscreenchange', fsi); audio.addEventListener('seeked', jumped);
  tm = setInterval(tick, 1000);
  U.onToggle(true); poke();
  const cur = current(), same = cur && P.ctx && P.ctx.type === 'album' && P.ctx.id === al.key && sideOf(cur);
  putSide(same ? sideOf(cur).i : 0, false);
  setTimeout(() => { if (!eveOn || !E) return; if (same) { if (audio.paused && !P.loading) toggle(); eveTrack(); follow('go'); } else start(); }, 650);
}
export function eveClose(quiet) {
  if (!eveOn) return;
  eveOn = false; clearInterval(tm); clearTimeout(idleT); clearTimeout(flipT); cancelAnimationFrame(ramp); flipT = 0;
  stopAfter(null); if (P.repeat === 'off' && wasRepeat) P.repeat = wasRepeat;
  keepAwake(false);
  removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); document.removeEventListener('fullscreenchange', fsi); audio.removeEventListener('seeked', jumped);
  if (!quiet && ownFs && isFs()) fsToggle(false); if (!quiet) ownFs = false;
  document.documentElement.classList.remove('sceneon');
  const r = root; r.classList.remove('open'); root = null; E = null; if (spin) { spin.cancel(); spin = null; }
  hideT = 0; setTimeout(() => r.remove(), 450);
  U.onToggle(false);
}

const CSS = `
#eve{position:fixed;inset:0;z-index:16;overflow:hidden;background:#0d0b0a;color:#f4ede2;--fg:#f4ede2;--mut:rgba(244,237,226,.62);--bg2:#1c1815;--bg:#14110f;--ac:#e2b98a;--sf:Georgia,'Iowan Old Style','PT Serif','Noto Serif','Times New Roman',serif;opacity:0;transition:opacity .45s;user-select:none;-webkit-user-select:none}
#eve.open{opacity:1}#eve .ib{color:#f4ede2}#eve .ib.like{color:rgba(244,237,226,.8)}
.ev-bg{position:absolute;inset:-6%;background-size:cover;background-position:center;opacity:.34;filter:saturate(.8)}
.ev-lamp{position:absolute;inset:0;background:radial-gradient(85vmax 62vmax at var(--lx,24%) -8%,rgba(255,196,128,.23),rgba(255,176,104,.07) 46%,transparent 72%),radial-gradient(120vmax 90vmax at 50% 40%,transparent 40%,rgba(6,4,3,.72) 100%)}
.ev-lamp::after{content:'';position:absolute;inset:0;background:radial-gradient(60vmax 44vmax at var(--lx,24%) 0,rgba(255,190,120,.10),transparent 70%);animation:evlamp 11s ease-in-out infinite alternate}@keyframes evlamp{from{opacity:.25}to{opacity:1}}#eve.paused .ev-lamp::after{animation-play-state:paused}
.ev-deck{position:absolute;width:calc(var(--r)*2);height:calc(var(--r)*2);left:var(--x);top:var(--y);margin:calc(var(--r)*-1) 0 0 calc(var(--r)*-1);transition:transform .75s cubic-bezier(.3,.7,.15,1),opacity .5s;perspective:calc(var(--r)*6)}
.ev-slv{position:absolute;left:-24%;top:-5%;width:88%;aspect-ratio:1;transform:rotate(-7deg);opacity:.92;transition:transform 1.1s cubic-bezier(.2,.7,.15,1),opacity .8s}.ev-slv .cov{position:absolute;inset:0;width:100%;height:100%;border-radius:5px;font-size:90px;background-size:cover;background-position:center;box-shadow:0 26px 60px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.4)}.ev-slv::after{content:'';position:absolute;inset:0;border-radius:5px;background:linear-gradient(105deg,rgba(255,240,220,.12),transparent 30%,rgba(0,0,0,.42) 78%)}
#eve:not(.open) .ev-slv{transform:translate(27%,6%) rotate(0)}#eve:not(.open) .ev-rec,#eve:not(.open) .ev-plat{transform:translateX(-16%);opacity:0}
.ev-plat{position:absolute;inset:-1.6%;border-radius:50%;background:radial-gradient(closest-side,#d8cfc1 0 1.4%,#0b0a09 2% 33%,transparent 34%),repeating-radial-gradient(circle closest-side,#1b1917 0 1.6%,#121110 2.2% 4.4%);box-shadow:0 calc(var(--r)*.16) calc(var(--r)*.42) rgba(0,0,0,.62),0 6px 16px rgba(0,0,0,.45);transition:transform 1.1s cubic-bezier(.2,.7,.15,1),opacity .6s}
.ev-rec{position:absolute;inset:0;border-radius:50%;transition:transform 1.1s cubic-bezier(.2,.7,.15,1),opacity .6s}.ev-rec.flip{animation:evflip 1.7s cubic-bezier(.45,.05,.3,1) both}
@keyframes evflip{0%,20%{transform:none}38%{transform:translateY(-9%) scale(1.05)}56%{transform:translateY(-11%) scale(1.06) rotateX(90deg);animation-timing-function:step-end}56.1%{transform:translateY(-11%) scale(1.06) rotateX(-90deg);animation-timing-function:cubic-bezier(.3,.3,.3,1)}82%{transform:translateY(-7%) scale(1.04)}100%{transform:none}}
.ev-disc{position:absolute;inset:0;border-radius:50%;will-change:transform}.ev-disc canvas{position:absolute;inset:0;width:100%;height:100%}
.ev-lab{position:absolute;inset:32.75%;border-radius:50%;overflow:hidden;background:#2a2420;box-shadow:0 0 0 1px rgba(0,0,0,.6)}.ev-lab .cov{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;font-size:32px;background-size:cover;background-position:center}.ev-lab::after{content:'';position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,240,220,.16),inset 0 0 14px rgba(0,0,0,.5)}
.ev-lab em{position:absolute;z-index:1;left:50%;bottom:9%;transform:translateX(-50%);font:italic 700 calc(var(--r)*.085)/1 var(--sf);color:#fff5e6;text-shadow:0 1px 5px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.8)}
.ev-shine{position:absolute;inset:.6%;border-radius:50%;pointer-events:none;background:conic-gradient(from 318deg,transparent 0,rgba(255,226,188,.20) 26deg,rgba(255,240,220,.05) 44deg,transparent 66deg,transparent 172deg,rgba(255,226,188,.13) 206deg,transparent 244deg);-webkit-mask-image:radial-gradient(closest-side,transparent 35.4%,#000 36%);mask-image:radial-gradient(closest-side,transparent 35.4%,#000 36%)}
.ev-pin{position:absolute;left:50%;top:50%;width:3.4%;height:3.4%;margin:-1.7%;border-radius:50%;background:radial-gradient(circle at 36% 30%,#fff7ea,#8d857a 55%,#3a352f);box-shadow:0 2px 5px rgba(0,0,0,.6)}
.ev-ring{position:absolute;inset:0;border-radius:50%;border:1.5px solid var(--ac);opacity:0;transition:opacity .25s;pointer-events:none}#eve.calm .ev-ring,#eve.calm .ev-tip{opacity:0!important}.ev-hit{position:absolute;inset:0;border-radius:50%}
.ev-tip{position:absolute;left:0;top:0;z-index:5;padding:5px 10px;border-radius:8px;background:rgba(20,16,13,.9);font-size:12.5px;white-space:nowrap;max-width:280px;overflow:hidden;text-overflow:ellipsis;opacity:0;transition:opacity .2s;pointer-events:none;font-variant-numeric:tabular-nums}
.ev-arm,.ev-piv{position:absolute;pointer-events:none}.ev-arm svg,.ev-piv svg{display:block;width:100%;height:100%;overflow:visible}.ev-arm{will-change:transform;filter:drop-shadow(-2px 4px 3px rgba(0,0,0,.55))}#eve.up .ev-arm{filter:drop-shadow(-7px 14px 8px rgba(0,0,0,.45))}
.ev-hd{position:absolute;z-index:2}.ev-hd h1{margin:0;font-family:var(--sf);font-weight:400;letter-spacing:-.01em;line-height:1.08;text-wrap:balance;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ev-ar{color:var(--ac);font-weight:600}.ev-f{color:var(--mut)}
.ev-now{position:absolute;z-index:2;text-align:center;transition:transform .5s cubic-bezier(.2,.8,.2,1),opacity .4s}.ev-now b{display:block;font-family:var(--sf);font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ev-now b.in{animation:evin .8s cubic-bezier(.2,.8,.2,1) both}@keyframes evin{from{opacity:0;transform:translateY(8px)}}.ev-now>span{display:block;margin-top:3px;font-size:12.5px;color:var(--mut)}
.ev-fin{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px}.ev-fin button{max-width:100%;padding:8px 15px;border-radius:99px;border:1px solid rgba(244,237,226,.28);background:rgba(255,240,220,.06);color:inherit;font:inherit;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}.ev-fin button:hover{background:rgba(255,240,220,.15)}
.ev-ctl{position:absolute;z-index:3;transition:opacity .45s,transform .45s}.ev-sk{display:flex;align-items:center;gap:12px;font-size:12px;font-variant-numeric:tabular-nums;color:var(--mut)}.ev-sk .sk{flex:1}.ev-sk>span{width:36px}.ev-sk>span:first-child{text-align:right}#eve .sk .sk-f{background:var(--ac)}#eve .sk .sk-tr{background:rgba(255,240,220,.2)}
.ev-bt{display:flex;align-items:center;justify-content:center;gap:14px;margin-top:4px}.ev-pl{width:56px;height:56px;border-radius:50%;background:rgba(255,236,210,.13)}.ev-pl:hover{background:rgba(255,236,210,.22)}
#eve.calm{cursor:none}#eve.calm .ev-ctl{opacity:0;pointer-events:none;transform:translateY(8px)}#eve.calm .ev-top{opacity:0;pointer-events:none}#eve.done .ev-ctl{opacity:0;pointer-events:none}
.ev-top{position:absolute;z-index:6;left:0;right:0;top:0;display:flex;align-items:center;gap:4px;padding:calc(var(--st) + 14px) 18px 0;transition:opacity .45s}.ev-top>span{flex:1;padding-left:10px;font:italic 400 15px var(--sf);color:var(--mut)}.ev-p2{display:none}
.ev-tabs{display:flex;gap:22px}.ev-tabs button{position:relative;padding:8px 0;border:0;background:none;color:var(--mut);font:inherit;font-size:14.5px;font-weight:600;cursor:pointer;transition:color .25s}.ev-tabs button:hover,.ev-tabs button.on{color:var(--fg)}.ev-tabs button::after{content:'';position:absolute;left:0;right:0;bottom:2px;height:2px;border-radius:2px;background:var(--ac);transform:scaleX(0);transition:transform .35s cubic-bezier(.2,.8,.2,1)}.ev-tabs button.on::after{transform:none}
.ev-body{position:relative;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(244,237,226,.2) transparent;-webkit-mask-image:linear-gradient(transparent 0,#000 18px,#000 calc(100% - 46px),transparent);mask-image:linear-gradient(transparent 0,#000 18px,#000 calc(100% - 46px),transparent)}.ev-body>div{padding:18px 14px 46px 0;animation:evin .5s cubic-bezier(.2,.8,.2,1) both}
.ev-body h3{display:flex;align-items:baseline;gap:10px;margin:24px 0 8px;font:italic 400 19px var(--sf);color:var(--ac)}.ev-body section:first-child h3,.ev-tx>h3:first-child{margin-top:0}.ev-body h3 span{font:400 12.5px/1 system-ui,sans-serif;color:var(--mut)}
.ev-tr{display:flex;align-items:baseline;gap:12px;padding:7px 10px 7px 0;border-radius:8px;cursor:pointer;font-size:15.5px;color:rgba(244,237,226,.86);transition:background .2s,color .2s,padding .3s}.ev-tr i{width:22px;text-align:right;font-style:normal;font-size:12.5px;color:var(--mut);font-variant-numeric:tabular-nums}.ev-tr b{flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ev-tr span{font-size:12.5px;color:var(--mut);font-variant-numeric:tabular-nums}.ev-tr:hover{background:rgba(255,240,220,.07)}.ev-tr.on{color:var(--ac)}.ev-tr.on b{font-weight:700}.ev-tr.on i{color:transparent;position:relative}.ev-tr.on i::after{content:'';position:absolute;right:2px;top:50%;width:7px;height:7px;margin-top:-3px;border-radius:50%;background:var(--ac)}
.ev-tx{font-family:var(--sf);font-size:16.5px;line-height:1.62;color:rgba(244,237,226,.88);user-select:text;-webkit-user-select:text}.ev-tx p{margin:0 0 .75em}.ev-tx .lead p:first-child::first-letter{float:left;font-size:3.1em;line-height:.86;padding:.06em .09em 0 0;color:var(--ac)}
.ev-cr>div{display:flex;gap:14px;align-items:baseline;padding:5px 0;border-bottom:1px solid rgba(244,237,226,.08)}.ev-cr b{font-weight:400;flex:1}.ev-cr span{font:400 13px/1.35 system-ui,sans-serif;color:var(--mut);text-align:right;max-width:55%}.ev-src{margin-top:22px;font:400 12px system-ui,sans-serif;color:rgba(244,237,226,.42)}.ev-src a{color:inherit}
.land{--x:29vw;--y:43vh}.land .ev-hd{left:58vw;right:5vw;top:calc(var(--st) + 9vh)}.land .ev-hd h1{font-size:clamp(32px,3.9vw,76px)}.land .ev-hd h1.long{font-size:clamp(26px,2.8vw,54px)}.land .ev-ar{margin-top:.5em;font-size:clamp(16px,1.35vw,25px)}.land .ev-f{margin-top:5px;font-size:clamp(13.5px,1vw,18px)}
.land .ev-now{left:calc(29vw - var(--r));width:calc(var(--r)*2);top:calc(43vh + var(--r) + 4.2vh)}.land .ev-now b{font-size:clamp(19px,1.7vw,32px)}.land .ev-ctl{left:calc(29vw - var(--r));width:calc(var(--r)*2);bottom:2.6vh}.land.calm .ev-now{transform:translateY(3vh)}
.land .ev-book{position:absolute;z-index:2;left:58vw;right:4vw;top:calc(var(--st) + 33vh);bottom:0;display:flex;flex-direction:column}.land .ev-body{flex:1;min-height:0}.land .ev-tr{font-size:clamp(15px,1.1vw,20px)}.land .ev-tx{font-size:clamp(16px,1.12vw,21px);max-width:40em}
.port{--x:47vw;--y:calc(var(--st) + 54px + var(--r)*1.04);--lx:50%}.port .ev-top{padding:calc(var(--st) + 5px) 8px 0}.port .ev-top>span{font-size:14px;padding-left:12px}
.port .ev-slv{left:-19%;top:-3%}.port .ev-hd{left:24px;right:24px;top:calc(var(--y) + var(--r) + 15px);text-align:center;transition:opacity .35s,transform .6s cubic-bezier(.3,.7,.15,1)}.port .ev-hd h1{font-size:clamp(23px,6.6vw,40px);-webkit-line-clamp:2}.port .ev-hd h1.long{font-size:clamp(19px,5.2vw,31px)}.port .ev-ar{margin-top:5px;font-size:15px}.port .ev-f{margin-top:2px;font-size:12.5px}
.port .ev-ctl{left:20px;right:20px;bottom:56px}.port .ev-bt{gap:4px;justify-content:space-between}.port .ev-pl{width:52px;height:52px}.port .ev-now{left:24px;right:24px;bottom:158px}.port .ev-now b{font-size:17px}.port .ev-now>span{margin-top:1px}.port.calm:not(.bk) .ev-now{transform:translateY(54px)}
.port .ev-book{position:absolute;z-index:4;left:0;right:0;bottom:0;top:calc(100% - 50px);display:flex;flex-direction:column;transition:top .65s cubic-bezier(.3,.7,.15,1)}.port .ev-tabs{justify-content:center;gap:26px;padding:4px 20px 8px}.port .ev-body{flex:1;min-height:0;padding:0 8px 0 22px;opacity:0;transition:opacity .4s;pointer-events:none}.port:not(.bk) .ev-tabs button.on{color:var(--mut)}.port:not(.bk) .ev-tabs button::after{transform:scaleX(0)}
.port.bk .ev-book{top:calc(var(--st) + 50px + var(--r)*.72)}.port.bk .ev-body{opacity:1;pointer-events:auto}.port.bk .ev-deck{transform:translateY(calc(var(--r)*-1.38))}.port.bk .ev-hd,.port.bk .ev-now,.port.bk .ev-ctl{opacity:0;pointer-events:none}.port.bk .ev-hd{transform:translateY(-30px)}.port.bk .ev-p2{display:flex}.port.bk .ev-top{opacity:1;pointer-events:auto}
.port.done:not(.bk) .ev-now{bottom:78px;transform:none}.port .ev-tx{font-size:15.5px;line-height:1.56}.port .ev-cr span{font-size:12.5px}
@media (prefers-reduced-motion:reduce){.ev-lamp::after{animation:none}.ev-rec.flip{animation-duration:.01s}}
`;
