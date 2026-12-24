import qrcode from 'qrcode-generator';
import { UNAME, ukey, fsOn, APP, isIOS, isStandalone } from './util.js';
import { noNet } from './net.js';
import { onNotice, waveSet } from './player.js';
import { canInstall, onInstall, install, offerInstall, hideInstall, appUrl } from './install.js';
import { personTag, enableLibSync } from './libsync.js';
import { prettyCode } from './invite.js';
import { remoteLogOn, flushNow, groupLogs } from './rlog.js';
import { $, h, tg, norm, fmtDur, plural, hash, store, log, logText, attachLog, haptic, crumb, isGone } from './util.js';
import { C, artistByKey, artName, fold, trackByKey, onCatalog, onWarm, searchLocal, searchServer, channelComplete, coverUrl, coverNowUrl, coverBigUrl, onStage, hasCover, isLiked, likedTracks, indexStats, resetIndex, sync, ownerNow, inboxTopic, misplaced, covStats, clearCovers, catalogBytes, catalogBuilt, artistReport, albumReport, RT_NAME } from './catalog.js';
import { isBanned, isBannedTrack, isBannedArtist, banTrack, unbanTrack, banArtist, unbanArtist } from './cloud.js';
import { lib, onLib, saveLib, newPlaylist, addToPlaylist, removeFromPlaylist, deletePlaylist, renamePlaylist, isFollowed, follow, unfollow, markFollowsSeen, FOLLOW_MAX, isSavedAlbum, saveAlbum, unsaveAlbum, ALBUM_MAX } from './cloud.js';
import { levelOn } from './level.js';
import { getLyrics, lineAt, onLyrics } from './lyrics.js';
import { coverColor, coverBlur, hsl, hslHex } from './color.js';
import { PC_MAX, shrink, saveCover, dropCover, coverOf, coverNow } from './plcover.js';
import { offStats, isCached, isPinned, inJob, downloadTracks, unpinKeys, clearOffline, onOffline, job, cancelJob, limitMB, fitCheck } from './offline.js';
import { wrapped, weekly } from './mixes.js';
import { hist, histT, mon, monthKey } from './stats.js';
import { topGenres } from './mixes.js';
import { homeMixes, genreMixes, newAlbums, forgotten, resolveMix, myTopArtists, filterTracks, filterTitle, popularTracks, personalLibrary, related, catalogHi, followFeed, followTracks, artistBest, bestAsked, bestHasHits, loadBest, savedAlbums, similar, warmWave, waveMode, setWaveMode, needsOnboard, onboardArtists } from './mixes.js';
import { parseList, matchAll, IMPORT_MAX } from './plimport.js';
import { add as addJob, onAdd, addFiles, stopAdd, dropped, picked, takeInbox, makeInbox, inboxLink, inboxState, relocate } from './addmusic.js';
import { setQueueDepth } from './player.js';
import { sceneInit, sceneOn, sceneOpen, sceneClose, sceneTrack } from './scene.js';
import { eveInit, eveOn, eveOpen, eveClose, eveTrack } from './evening.js';
import { side, frame, title as winTitle, deskInit } from './desk.js';
import { widgetInit, widgetOn, widgetTick, widgetToggle } from './widget.js';
import { artistInfo, artistInfoNow, factsLine } from './artinfo.js';
import { getHandoff, onHandoff, resumeHandoff, dropHandoff } from './player.js';
import { access, onAccess, letIn, shutOut, setAccessOn, isMe } from './access.js';
import { askMark } from './allow.js';
import { canSeam, seamOn } from './player.js';
import { refreshMix, autoplayOn, ctxList, P, audio, current, onPlayer, playContext, playAt, toggle, next, prev, prevTrack, seek, setShuffle, cycleRepeat, setSleep, sleepLeft, onSleep, playNext, addToQueue, removeFromQueue, moveInQueue, recent, topPlayed, artistTracks, feedback, onBanned, canVolume, posNow, getVolumeNow, setVolume, toggleMute, onVolume, carLyrOn, carLyrSet, waveProbe } from './player.js';

// компьютер: мышь и не телефон. Маленькое окно (Telegram открывает 384×694) — свой плотный вид, html.pcs
const pcNow = canVolume() && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---------- иконки ----------
const I = {
  play: 'M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  next: 'M6 6.5v11a.8.8 0 0 0 1.2.7l8.3-5.5a.8.8 0 0 0 0-1.4L7.2 5.8A.8.8 0 0 0 6 6.5zM17 6h2v12h-2z',
  prev: 'M18 6.5v11a.8.8 0 0 1-1.2.7l-8.3-5.5a.8.8 0 0 1 0-1.4l8.3-5.5a.8.8 0 0 1 1.2.7zM5 6h2v12H5z',
  shuffle: 'M16 4l4 3.5-4 3.5V8.5h-1.6c-1.3 0-2.4.7-3.1 1.8l-3.6 5.6c-1 1.6-2.7 2.6-4.6 2.6H2v-2.2h1.1c1.2 0 2.3-.6 2.9-1.6l3.6-5.6c1.1-1.7 3-2.8 5-2.8H16zm0 9l4 3.5-4 3.5v-2.5h-1c-1.6 0-3.2-.8-4.2-2.1l1.3-2c.6.9 1.7 1.9 2.9 1.9H16zM2 6.3h1.1c1.9 0 3.6 1 4.6 2.6l.3.4-1.3 2-.9-1.3c-.6-1-1.7-1.6-2.9-1.6H2z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z',
  heart: 'M12 20.5s-7.5-4.6-9.3-9.2C1.6 8.3 3.6 4.8 7 4.6c2-.1 3.6 1 5 2.8 1.4-1.8 3-2.9 5-2.8 3.4.2 5.4 3.7 4.3 6.7-1.8 4.6-9.3 9.2-9.3 9.2z',
  more: 'M5 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  home: 'M12 3l9 7.5V21h-6v-6H9v6H3V10.5z',
  search: 'M10.5 3a7.5 7.5 0 0 1 6 12l4.7 4.8-1.4 1.4-4.8-4.7A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
  lib: 'M4 3h2v18H4zm5 0h2v18H9zm4.6 1.2l1.9-.6 5.4 16.6-1.9.6z',
  down: 'M6.4 8.6L12 14.2l5.6-5.6L19 10l-7 7-7-7z',
  list: 'M3 6h13v2H3zm0 5h13v2H3zm0 5h9v2H3zm15-2v-4l4 3z',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.4 4.6l1.8 1.4-2 3.5-2.2-.8c-.6.5-1.3.9-2 1.2l-.3 2.3h-4l-.4-2.3c-.7-.3-1.4-.7-2-1.2l-2.2.8-2-3.5 1.8-1.4a7 7 0 0 1 0-2.2L3 9.5l2-3.5 2.2.8c.6-.5 1.3-.9 2-1.2L9.6 3.3h4l.4 2.3c.7.3 1.4.7 2 1.2l2.2-.8 2 3.5-1.8 1.4a7 7 0 0 1 0 2.2z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  dl: 'M11 4h2v9.2l3.6-3.6 1.4 1.4-6 6-6-6 1.4-1.4 3.6 3.6zM5 18h14v2H5z',
  vol: 'M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z',
  mute: 'M3 9v6h4l5 5V4L7 9zm13.6 3l2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z',
  share: 'M12 2.6l4.7 4.7-1.4 1.4L13 6.4V15h-2V6.4L8.7 8.7 7.3 7.3zM5 10h4v2H7v8h10v-8h-2v-2h4v12H5z',
  moon: 'M14.6 3.1A9 9 0 1 0 20.9 16 7.5 7.5 0 0 1 14.6 3.1z',
  ban: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 1 1 0-16zM7 11h10v2H7z',
  lyr: 'M3 5h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm15-8h4v2.5h-2V16a3 3 0 1 1-2-2.8z',
  grip: 'M4 7h16v2H4zm0 4h16v2H4zm0 4h16v2H4z',
  x: 'M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z',
  radio: 'M3 8.5h18V20H3zM8 11.4a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM13.5 12h5v1.5h-5zm0 3h5v1.5h-5zM5.3 7.3l11.3-4.6.6 1.5-7.6 3.1z',
  user: 'M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM3.5 21c.6-4.5 4.2-7 8.5-7s7.9 2.5 8.5 7z',
  note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  disc: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  pic: 'M3 5h18v14H3zm2 2v8.6l4.2-4.2 3 3 2.3-2.3L19 16.6V7zm10.5 1.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  edit: 'M4 17.2V20h2.8l9.4-9.4-2.8-2.8zm15.7-9.1a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8z',
  trash: 'M9 3h6l1 1.5h4v2H4v-2h4zM5.5 8h13l-1 13h-11zm4 2.5v8h1.5v-8zm3.5 0v8h1.5v-8z',
  up: 'M6.4 15.4L12 9.8l5.6 5.6L19 14l-7-7-7 7z',
  chevron: 'M8.6 6.4L14.2 12l-5.6 5.6L10 19l7-7-7-7z',
  heartO: 'M12 20.5s-7.5-4.6-9.3-9.2C1.6 8.3 3.6 4.8 7 4.6c2-.1 3.6 1 5 2.8 1.4-1.8 3-2.9 5-2.8 3.4.2 5.4 3.7 4.3 6.7-1.8 4.6-9.3 9.2-9.3 9.2z',
  dlok: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h2v6.2l2.3-2.3 1.4 1.4L12 17l-4.7-4.7 1.4-1.4 2.3 2.3z',
  scene: 'M4 5h16v11H4zm2 2v7h12V7zM8 18h8v2H8zM8.2 12.6c1.3-2.6 2.6-2.6 3.8-1.3s2.5 1.3 3.8-1.3v1.9c-1.3 2.2-2.6 2.2-3.8.9s-2.5-1.3-3.8 1.3z',
  vinyl: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm0 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 3a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM5.8 12a6.2 6.2 0 0 1 3.1-5.37l.6 1.04A5 5 0 0 0 7 12zM18.2 12a6.2 6.2 0 0 1-3.1 5.37l-.6-1.04A5 5 0 0 0 17 12z',
  pip: 'M3 4h18v16H3zm2 2v12h14V6zm6 5h7v6h-7z',
  fsIn: 'M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z',
  fsOut: 'M8 4h2v6H4V8h4zm6 0h2v4h4v2h-6zM4 14h6v6H8v-4H4zm10 0h6v2h-4v4h-2z',
  timer: 'M9 1.5h6v2H9zM12 4.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm0 2a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM11 8.5h2v5h-2z',
};
const EO = new Set(['radio', 'scene', 'pip', 'disc', 'pic', 'trash', 'timer', 'dlok']); // контурные: дырки в заливке
const STROKE = new Set(['heartO']); // нарисованные линией (пустое сердечко)
function icon(name, size = 24, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  if (cls) s.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', I[name]);
  if (STROKE.has(name)) { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.9'); p.setAttribute('stroke-linejoin', 'round'); }
  else p.setAttribute('fill', 'currentColor');
  if (EO.has(name)) p.setAttribute('fill-rule', 'evenodd');
  s.appendChild(p);
  return s;
}
const ibtn = (name, onclick, cls = '', size = 24, label = '') => h('button', { class: 'ib ' + cls, onclick, 'aria-label': label || name }, icon(name, size));

// Перетаскивание строк за «≡» (плейлист, очередь). Строки — .row с ручкой .grip внутри box.
// Ручка не даёт прокручивать страницу (touch-action: none), у краёв экрана список сам едет.
// onMove(откуда, куда) — индексы среди строк с ручкой; после него экран перерисовывается.
function dragRows(box, onMove) {
  box.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.grip');
    if (!g || !box.contains(g)) return;
    e.preventDefault(); e.stopPropagation();
    const rows = [...box.querySelectorAll('.row')].filter((r) => r.querySelector('.grip'));
    const row = g.closest('.row'), from = rows.indexOf(row);
    if (from < 0) return;
    const sc = (() => { for (let el = box; el; el = el.parentElement) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; } return viewsEl; })();
    const b0 = box.getBoundingClientRect();
    const tops = rows.map((r) => r.getBoundingClientRect().top - b0.top);
    const hgt = rows.map((r) => r.offsetHeight);
    const y0 = e.clientY - b0.top;
    let y = y0, to = from, raf = 0, cy = e.clientY;
    try { g.setPointerCapture(e.pointerId); } catch (er) {}
    row.classList.add('drag'); haptic('light');
    const place = () => {
      const by = box.getBoundingClientRect().top;
      y = cy - by;
      const dy = y - y0;
      row.style.transform = 'translateY(' + dy + 'px)';
      const mid = tops[from] + hgt[from] / 2 + dy;
      let t = from;
      while (t < rows.length - 1 && mid > tops[t + 1] + hgt[t + 1] / 2) t++;
      while (t > 0 && mid < tops[t - 1] + hgt[t - 1] / 2) t--;
      if (t !== to) { to = t; haptic('light'); }
      rows.forEach((r, i) => { if (r === row) return; const sh = from < to && i > from && i <= to ? -hgt[from] : from > to && i >= to && i < from ? hgt[from] : 0; r.style.transform = sh ? 'translateY(' + sh + 'px)' : ''; });
    };
    const edge = () => {
      const r = sc.getBoundingClientRect(), z = 56, bot = r.bottom - (sc === viewsEl ? dockH : 0); // снизу лежит стеклянная панель
      const v = cy < r.top + z ? -Math.ceil((r.top + z - cy) / 6) : cy > bot - z ? Math.ceil((cy - bot + z) / 6) : 0;
      if (v) { sc.scrollTop += v; place(); }
      raf = requestAnimationFrame(edge);
    };
    raf = requestAnimationFrame(edge);
    const mv = (ev) => { if (ev.pointerId !== e.pointerId) return; ev.preventDefault(); cy = ev.clientY; place(); };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      rows.forEach((r) => { r.style.transform = ''; }); row.classList.remove('drag');
      if (to !== from) onMove(from, to);
    };
    // слушаем всё окно: захват указателя на ручке в WebView срабатывает не всегда
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
  return box;
}
const gripEl = () => h('div', { class: 'grip', 'aria-label': 'Перетащить', onclick: (e) => e.stopPropagation() }, icon('grip', 22));

// ---------- обложки ----------
const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
  for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); loadCover(e.target); }
}, { rootMargin: '200px' }) : null;
const coverTarget = new WeakMap();
function loadCover(el) {
  const x = coverTarget.get(el);
  coverUrl(x).then((u) => { if (u && !el.dataset.own) { el.style.backgroundImage = 'url(' + u + ')'; el.classList.add('has'); } }); // own — своё фото (артиста из Википедии), обложку не ставим
}
function cover(x, cls = '', label = '') {
  const name = label || (x && (x.artist || x.a || x.name || x.title)) || '?';
  const hu = hash(norm(name)) % 360;
  const el = h('div', { class: 'cov ' + cls, style: { background: 'linear-gradient(135deg, hsl(' + hu + ',45%,42%), hsl(' + ((hu + 50) % 360) + ',50%,22%))' } },
    h('span', null, (name.replace(/[^\p{L}\p{N}]/gu, '')[0] || '♪').toUpperCase()));
  if (x && hasCover(x)) {
    const u = coverNowUrl(x); // уже загружена — сразу, без плашки с буквой (иначе перерисовка мигает)
    if (u) { el.style.backgroundImage = 'url(' + u + ')'; el.classList.add('has'); }
    else { coverTarget.set(el, x); if (io) io.observe(el); else loadCover(el); }
  }
  return el;
}

// Обложка подборки: 4 разных альбома внутри — мозаикой 2×2 (как у плейлистов в Spotify); меньше — первая обложка
function mosaic(tracks, cls, label) {
  const pics = [], seen = new Set();
  for (const t of tracks) {
    if (!t) continue;
    const x = t.al && hasCover(t.al) ? t.al : hasCover(t) ? t : null;
    const k = x && (x.key || t.key);
    if (!x || seen.has(k)) continue;
    seen.add(k); pics.push(x);
    if (pics.length >= 4) break;
  }
  if (pics.length < 4) return cover(pics[0] || null, cls, label);
  return h('div', { class: 'cov mosaic ' + cls }, pics.map((x) => cover(x, 'mq')));
}

// обложка плейлиста: своё фото, если есть, иначе мозаика из обложек его треков
function plCover(p, cls) {
  const own = (u) => h('div', { class: 'cov has ' + cls, style: { backgroundImage: 'url(' + u + ')' } });
  const u0 = coverNow(p);
  if (u0) return own(u0);
  const el = mosaic(p.tracks.map(trackByKey), cls, p.name);
  if (p.cv) coverOf(p).then((u) => { if (u && el.isConnected) el.replaceWith(own(u)); });
  return el;
}
// выбрать фото для обложки (вызывать прямо из нажатия — иначе iOS не откроет выбор фото)
function pickCover(p) {
  if (!p.cv && lib.playlists.filter((x) => x.cv).length >= PC_MAX) { toast('Своих обложек может быть не больше ' + PC_MAX); return; }
  const inp = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0];
    inp.remove();
    if (!f) return;
    try {
      const d = await shrink(f);
      await saveCover(p, d);
      saveLib(); rerender(false);
      toast('Обложка сохранена');
      log('обложка плейлиста: ' + Math.round(d.length / 1024) + ' КБ');
    } catch (e) { toast('Не получилось: ' + e.message); log('обложка плейлиста: ' + e.message); }
  });
  document.body.appendChild(inp);
  inp.click();
}

// ---------- роутер ----------
const stacks = { home: [{ v: 'home' }], search: [{ v: 'search' }], library: [{ v: 'library' }] };
let tab = 'home', move = ''; // move — как сменился экран: push, pop, tab
const ownApp = document.documentElement.classList.contains('app');
let viewsEl;
const top = () => stacks[tab][stacks[tab].length - 1];
if (typeof location !== 'undefined' && location.search.includes('mock=1')) setTimeout(() => { window.__go = go; }, 0); // для проверок
export function go(v, args) {
  // уходим со страницы поиска — убираем клавиатуру заранее, а не во время перерисовки
  const ae = document.activeElement;
  if (ae && ae.blur && ae !== document.body) ae.blur();
  top().scroll = viewsEl.scrollTop;
  stacks[tab].push({ v, args: args || {} });
  move = 'push';
  closeFull();
  render();
  viewsEl.scrollTop = 0;
}
function back() {
  if (sheetOpen) return closeSheet();
  if (eveOn) return eveClose();
  if (sceneOn) return sceneClose();
  if (fullOpen) return closeFull();
  if (stacks[tab].length > 1) { stacks[tab].pop(); move = 'pop'; render(true); }
}
// Назад — провести пальцем от левого края, как в обычных приложениях (в Telegram для этого его кнопка «Назад»)
function edgeBack() {
  let x0 = 0, y0 = 0, t0 = 0, on = 0, el = null; // on: 1 — коснулись края, 2 — тянем
  const reset = (v) => { if (el) { el.style.transition = v ? 'transform .2s' : ''; el.style.transform = ''; } on = 0; el = null; };
  // полоска у края: только там жест и живёт — общий обработчик движений на всю страницу тормозил бы прокрутку
  const strip = h('div', { id: 'edge' });
  $('app').appendChild(strip);
  strip.addEventListener('touchstart', (e) => {
    on = 0;
    if (e.touches.length !== 1 || stacks[tab].length < 2) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); on = 1; el = viewsEl.firstElementChild;
  }, { passive: true });
  strip.addEventListener('touchmove', (e) => {
    if (!on || !el) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (on === 1) { if (Math.abs(dy) > 10 && Math.abs(dy) > dx) { on = 0; return; } if (dx < 8) return; on = 2; el.style.transition = 'none'; }
    el.style.transform = 'translateX(' + Math.max(0, dx) + 'px)';
  }, { passive: true });
  strip.addEventListener('touchend', (e) => {
    if (on !== 2) { on = 0; return; }
    const dx = e.changedTouches[0].clientX - x0;
    if (dx > window.innerWidth * 0.35 || (dx > 50 && dx / (Date.now() - t0) > 0.5)) {
      const x = el; on = 0; el = null; haptic('light');
      x.style.transition = 'transform .15s ease-out'; x.style.transform = 'translateX(100%)';
      setTimeout(() => { x.style.transition = x.style.transform = ''; if (viewsEl.firstElementChild === x) back(); }, 150);
    } else reset(true);
  }, { passive: true });
  strip.addEventListener('touchcancel', () => reset(true), { passive: true });
}
function switchTab(t) {
  haptic('light');
  if (t === tab) {
    if (stacks[t].length > 1) { stacks[t].length = 1; move = 'pop'; }
    render(); viewsEl.scrollTop = 0;
    if (t === 'search') setTimeout(() => searchInput.focus(), 50);
    return;
  }
  top().scroll = viewsEl.scrollTop;
  tab = t; move = 'tab';
  render(true);
}
function render(restore) {
  const s = top();
  crumb(s.v + (s.args && (s.args.an || s.args.key || s.args.id) ? ' ' + (s.args.an || s.args.key || s.args.id) : ''));
  let el;
  try { el = (VIEWS[s.v] || VIEWS.home)(s.args || {}, s); }
  catch (e) {
    // экран не собрался — показываем, что случилось, вместо пустоты
    log('ОШИБКА экрана ' + s.v + ': ' + (e && e.message) + (e && e.stack ? ' @ ' + String(e.stack).split('\n').slice(0, 2).join(' ') : ''));
    el = h('div', { class: 'view' }, h('div', { class: 'hdr' }, h('div', { class: 'hdr-t' }, h('h1', null, 'Не открылось'))),
      h('p', { class: 'sub' }, 'Ошибка: ' + (e && e.message) + '. Подробности — в ⚙ → лог.'),
      h('button', { class: 'btn', onclick: () => back() }, 'Назад'));
  }
  if (el.dataset) el.dataset.v = s.v;
  viewsEl.replaceChildren(el);
  // приложение: экран въезжает (в Telegram свои переходы, там не трогаем). Экран поиска живёт между показами — класс снимаем
  if (move && ownApp && el.classList && !isWide()) {
    const c = 'v-' + move; el.classList.remove('v-push', 'v-pop', 'v-tab'); el.classList.add(c);
    el.addEventListener('animationend', (e) => { if (e.target === el) el.classList.remove(c); });
  }
  move = '';
  if (restore) viewsEl.scrollTop = s.scroll || 0;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  updateBack();
  document.documentElement.classList.toggle('deep', stacks[tab].length > 1);
  markPlaying();
  ambient();
  side();
}
function rerender(fromCatalog) {
  const s = top();
  if (fromCatalog && C.background) {
    // во время фоновой индексации не трогаем экран, на котором пользователь что-то делает
    if (!(s.v === 'home' || s.v === 'settings') || viewsEl.scrollTop > 40 || fullOpen || sheetOpen) return;
  }
  if (s.v === 'search') { if (!fromCatalog || !searchInput.value.trim()) runSearch(); return; }
  s.scroll = viewsEl.scrollTop;
  render(true);
}
function updateBack() {
  if (!tg || !tg.BackButton) return;
  if (stacks[tab].length > 1 || fullOpen || sheetOpen) tg.BackButton.show(); else tg.BackButton.hide();
}

// ---------- общие блоки ----------
const inTG = !!(tg && tg.initData);
function header(title, sub, right, subId) {
  return h('div', { class: 'hdr' },
    stacks[tab].length > 1 && !inTG ? ibtn('down', back, 'backb', 26, 'Назад') : null,
    h('div', { class: 'hdr-t' }, h('h1', null, title), sub ? h('div', { class: 'sub', 'data-sub': subId || '' }, sub) : null),
    right || null);
}
function section(title, ...kids) { return h('section', null, title ? h('h2', null, title) : null, ...kids); }
const DL_TYPES = ['album', 'playlist', 'likes', 'topic'];
const fmtMB = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' ГБ' : Math.round(b / 1048576) + ' МБ');
function dlButton(list, iconOnly) {
  const btn = h('button', { class: iconOnly ? 'ib dlb' : 'btn', 'aria-label': 'Скачать' });
  let seen = false;
  const upd = () => {
    if (btn.isConnected) seen = true; else if (seen) return false;
    const n = list.filter((t) => isPinned(t.key)).length;
    const pending = list.some((t) => inJob(t.key));
    if (iconOnly) {
      // кружок со стрелкой: пусто — скачать, цветной — скачано, число — сколько процентов уже скачано
      fill(btn, icon(n === list.length ? 'dlok' : 'dl', 26), n && n < list.length ? h('small', null, Math.floor((n / list.length) * 100) + '%') : null);
      btn.classList.toggle('acc', n === list.length); btn.classList.toggle('dim', n < list.length && !pending);
      btn.setAttribute('aria-label', n === list.length ? 'Скачано' : 'Скачать');
    } else {
      fill(btn, icon('dl', 20), n === list.length ? 'Скачано' : pending ? n + '/' + list.length : n ? 'Докачать' : 'Скачать');
      btn.classList.toggle('pri', n === list.length);
    }
    return true;
  };
  btn.onclick = async () => {
    haptic('light');
    const n = list.filter((t) => isPinned(t.key)).length;
    if (n === list.length) {
      if (await confirmBox('Убрать из скачанного? Треки останутся в кеше, пока не понадобится место.')) unpinKeys(list.map((t) => t.key));
      return;
    }
    await downloadList(list);
  };
  const un = onOffline(() => { if (!upd()) un(); });
  upd();
  return btn;
}
// Скачать список кнопкой: место под лимитом проверяется заранее. true — началось
async function downloadList(list) {
  const need = list.filter((t) => !isCached(t.key));
  const fit = fitCheck(list);
  if (!fit.ok) {
    // не влезает в лимит: предлагаем поднять его (если телефон позволяет)
    const opts = [500, 1000, 2000, 5000, 10000, 20000].concat(pcNow ? [50000, 100000] : []).filter((v) => !fit.quotaMB || v <= fit.quotaMB * 0.8);
    const want = opts.find((v) => v * 1048576 - (offStats().psize) >= fit.need);
    if (!want) { toast('Не влезет: нужно ~' + fmtMB(fit.need) + ', а свободно ' + fmtMB(Math.max(0, fit.free)) + '. Удалите скачанное в ⚙ → «Память»'); return false; }
    if (!(await confirmBox('Не влезет в лимит ' + (fit.limit >= 1000 ? Math.round(fit.limit / 100) / 10 + ' ГБ' : fit.limit + ' МБ') + ': нужно ~' + fmtMB(fit.need) + ', свободно ' + fmtMB(Math.max(0, fit.free)) + '. Поднять лимит до ' + (want >= 1000 ? want / 1000 + ' ГБ' : want + ' МБ') + '?'))) return false;
    store.set('cacheMB', String(want));
  }
  await downloadTracks(list);
  toast(need.length ? 'Скачиваю ' + plural(need.length, 'трек', 'трека', 'треков') + ' (~' + fmtMB(need.reduce((a, t) => a + (t.s || 3e7), 0)) + ')' : 'Сохранено в скачанное');
  return true;
}
// сколько длится: «22 мин», «3 ч 12 мин»
function fmtLen(list) {
  const m = Math.round(list.reduce((s, t) => s + (t.d || 0), 0) / 60);
  return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '');
}
const lenInfo = (list) => plural(list.length, 'трек', 'трека', 'треков') + ' · ' + fmtLen(list);
// Ряд под шапкой, как в Spotify: слева мелкие действия (♥, скачать, поделиться) и длина, справа «перемешать» и большая ▶.
// ▶ того, что уже играет, — пауза (и снова играть)
const ctxKey = (d) => (d ? d.type + ':' + (d.id || d.title || '') : '');
function playButtons(desc, list, { extra = [], info = true } = {}) {
  const ck = ctxKey(desc);
  const pb = h('button', { class: 'pplay', 'data-ctx': ck, 'aria-label': 'Слушать', onclick: () => {
    haptic('medium');
    if (P.ctx && ctxKey(P.ctx) === ck && current()) { toggle(); return; }
    playContext(desc, null, { shuffle: false });
  } }, icon('play', 30));
  const bar = h('div', { class: 'pbar' },
    h('div', { class: 'pbar-l' }, extra,
      DL_TYPES.includes(desc.type) && list.length ? dlButton(list, true) : null,
      info && list.length ? h('span', { class: 'sub' }, lenInfo(list)) : null),
    list.length ? ibtn('shuffle', () => { haptic('medium'); playContext(desc, null, { shuffle: true }); }, 'pshuf', 28, 'Перемешать') : null,
    list.length ? pb : null);
  setTimeout(syncPlayBtns, 0);
  return bar;
}
function syncPlayBtns() {
  const ck = P.ctx && current() ? ctxKey(P.ctx) : '', on = !audio.paused || P.loading;
  document.querySelectorAll('.pplay').forEach((b) => {
    const me = b.dataset.ctx === ck && on;
    if (b.classList.contains('on') === me && b.firstChild) return;
    b.classList.toggle('on', me); b.replaceChildren(icon(me ? 'pause' : 'play', 30));
  });
}

const marks = (t) => clean([t.src !== 'g' && ownerNow() ? h('span', { class: 'badge' }, 'канал') : null, isPinned(t.key) ? h('span', { class: 'offd' }, '↓ ') : null, isLiked(t) ? h('span', { class: 'lk' }, '♥ ') : null]);
function trackRow(t, desc, { num, onMore, grip } = {}) {
  const sub = [];
  // в альбоме исполнитель под каждым треком не повторяется — только если он другой (фит, сборник)
  if (!(desc.type === 'album' && t.al && artName(t) === t.al.artist)) sub.push(artName(t));
  const al = t.al && desc.type !== 'album' ? t.al : null;
  if (al && !pcNow) sub.push(al.title);
  // компьютер: исполнитель — ссылка, альбом в широком окне — отдельной колонкой (в узком — за исполнителем)
  const link = (v, args) => (e) => { e.stopPropagation(); go(v, args); };
  const ar = pcNow && sub.length ? artistByKey(t.pa || t.an) : null;
  return h('div', { class: 'row' + (isGone(t.key) ? ' gone' : '') + (sub.length ? '' : ' one'), 'data-k': t.key, onclick: () => { haptic('light'); playContext(desc, t, desc.type === 'album' ? { shuffle: false } : {}); } },
    num != null ? h('div', { class: 'num' }, String(num)) : cover(t, 'sm'),
    h('div', { class: 'mid' },
      // без подписи (трек альбома) метки — за названием, а не отдельной строкой с одним сердечком
      h('div', { class: 'tt' }, t.t, sub.length ? null : h('span', { class: 'mk' }, marks(t))),
      // метка «канал» — в начале строки: в конце длинная подпись её обрезала (оставался серый прямоугольник)
      sub.length ? h('div', { class: 'ts' }, marks(t), ar ? h('span', { class: 'lnk', onclick: link('artist', { an: ar.an }) }, sub[0]) : sub.join(' · '), al && pcNow ? h('span', { class: 'ts-al' }, ' · ' + al.title) : null) : null),
    pcNow && desc.type !== 'album' ? h('div', { class: 'alc' }, al ? h('span', { class: 'lnk', onclick: link('album', { key: al.key }) }, al.title) : null) : null,
    grip ? null : h('div', { class: 'dur' }, fmtDur(t.d)),
    ibtn('more', (e) => { e.stopPropagation(); (onMore || trackMenu)(t, desc); }, 'more', 22, 'Ещё'),
    grip ? gripEl() : null);
}
function trackList(tracks, desc, opts = {}) {
  const box = h('div', { class: 'list' });
  const step = opts.limit || 100;
  let shown = 0;
  const more = h('button', { class: 'btn wide', onclick: () => add() }, 'Показать ещё');
  function add() {
    const part = tracks.slice(shown, shown + step);
    part.forEach((t, i) => box.insertBefore(trackRow(t, desc, { num: opts.numbered ? shown + i + 1 : null, onMore: opts.onMore, grip: !!opts.reorder }), more));
    shown += part.length;
    if (shown >= tracks.length) more.remove();
    markPlaying();
  }
  box.appendChild(more);
  add();
  if (!tracks.length) box.appendChild(h('div', { class: 'empty' }, opts.empty || 'Пусто'));
  if (opts.reorder) dragRows(box, opts.reorder);
  return box;
}
// в плитке без хвоста «[Reissue; Remastered]» — полное название на странице альбома
const shortTitle = (s) => (s || '').replace(/\s*\[[^\]]*\]\s*$/, '') || s;
function albumTile(a) {
  return h('div', { class: 'tile', onclick: () => go('album', { key: a.key }) }, cover(a, 'big'),
    h('div', { class: 'tt' }, shortTitle(a.title)), h('div', { class: 'ts' }, [a.artist, a.year].filter(Boolean).join(' · ')));
}
// плитка ленты подписок: альбом или отдельный трек, с меткой «новое»
function feedTile(x, list) {
  const mark = x.isNew ? h('span', { class: 'newb' }, 'новое') : null;
  if (x.al) return h('div', { class: 'tile', onclick: () => go('album', { key: x.al.key }) }, cover(x.al, 'big'),
    h('div', { class: 'tt' }, mark, shortTitle(x.al.title)), h('div', { class: 'ts' }, [x.al.artist, x.al.year].filter(Boolean).join(' · ')));
  return h('div', { class: 'tile', onclick: () => playContext({ type: 'list', title: 'Подписки', list }, x.t) }, cover(x.t, 'big'),
    h('div', { class: 'tt' }, mark, x.t.t), h('div', { class: 'ts' }, artName(x.t)));
}
function followBtn(a) {
  const b = h('button', { class: 'btn' });
  const upd = () => { const on = isFollowed(a.an); b.classList.toggle('pri', !on); fill(b, on ? '✓ Вы подписаны' : '+ Подписаться'); };
  b.onclick = () => {
    haptic('light');
    if (isFollowed(a.an)) { unfollow(a.an); toast('Подписка на «' + a.name + '» отменена'); }
    else {
      const r = follow(a.an, a.name, catalogHi());
      if (r === null) { toast('Подписок уже ' + FOLLOW_MAX + ' — отпишитесь от кого-нибудь'); return; }
      toast('Новое у «' + a.name + '» — на главной, в «Подписках»');
    }
    upd();
  };
  upd();
  return b;
}
function artistTile(a) {
  return h('div', { class: 'tile', onclick: () => go('artist', { an: a.an }) }, cover(a.albums[0] || a.tracks.find((t) => hasCover(t)) || null, 'big round', a.name),
    h('div', { class: 'tt c' }, a.name), h('div', { class: 'ts c' }, plural(a.tracks.length, 'трек', 'трека', 'треков')));
}
const clean = (kids) => kids.flat().filter((k) => k != null && k !== false && k !== '');
// replaceChildren/append пишут null текстом «null» — всё с условными кусками только через fill/add
const fill = (el, ...kids) => el.replaceChildren(...clean(kids));
const add = (el, ...kids) => el.append(...clean(kids));
// пустые плитки на время загрузки каталога
const ghostTiles = (n = 3) => Array.from({ length: n }, () => h('div', { class: 'tile ghost' }, h('div', { class: 'cov big' }), h('div', { class: 'tt' }, '\u00a0'), h('div', { class: 'ts' }, '\u00a0')));
// «Открытия недели»: мозаика из обложек подборки и метка недели
function weeklyTile(list) {
  const desc = { type: 'weekly', title: 'Открытия недели' };
  const cv = mosaic(list, 'big', 'Открытия недели');
  cv.classList.add('wkc');
  cv.appendChild(h('div', { class: 'wkb' }, 'Открытия', h('br'), 'недели'));
  cv.appendChild(h('button', { class: 'tplay', 'aria-label': 'Играть', onclick: (e) => { e.stopPropagation(); haptic('medium'); playContext(desc, null, { shuffle: false }); } }, icon('play', 22)));
  return h('div', { class: 'tile', onclick: () => go('coll', desc) }, cv, h('div', { class: 'tt' }, 'Открытия недели'), h('div', { class: 'ts' }, 'новое для вас · каждый понедельник'));
}
function mixTile(m) {
  const desc = { ...m.desc, sub: m.sub };
  const cv = cover(m.coverOf && (m.coverOf.albums ? (m.coverOf.albums[0] || m.coverOf.tracks.find(hasCover)) : m.coverOf) || null, 'big', m.title);
  cv.appendChild(h('button', { class: 'tplay', 'aria-label': 'Играть', onclick: (e) => { e.stopPropagation(); haptic('medium'); playContext(desc); } }, icon('play', 22)));
  return h('div', { class: 'tile', onclick: () => go('mix', desc) }, cv, h('div', { class: 'tt' }, m.title), h('div', { class: 'ts' }, m.sub || ''));
}
// альбомы артиста по разделам, как в Spotify: [[название, альбомы]…]. Тип (EP, сингл, концерт, сборник) — из MusicBrainz
// (al.rt, файл mb от ПК); без него альбом — в «Альбомах». Сборник VA («VA», «Various», «Сборник»… в подписи) — в «Сборниках»
const COMP = /^(va|v a|various|various artists|сборник|разные|разные исполнители|ost|саундтрек)\b/;
const RT_SEC = [0, 0, 1, 1, 3, 2, 4, 4, 4]; // rt → раздел
const SEC_NAME = ['Альбомы', 'Синглы и EP', 'Концертные', 'Сборники', 'Другое'];
function discog(a) {
  const sec = SEC_NAME.map(() => []);
  for (const al of a.albums) sec[COMP.test(norm(al.artist || '')) ? 3 : RT_SEC[al.rt || 0]].push(al);
  return sec.map((l, i) => [SEC_NAME[i], l]).filter(([, l]) => l.length);
}
const isComp = (al) => COMP.test(norm(al.artist || ''));
// Горизонтальный ряд. С мышью (компьютер) колесом и пальцем его не прокрутить — по краям стрелки ‹ ›,
// видны при наведении и только в ту сторону, куда ещё есть что листать
const MOUSE = (() => { try { return matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (e) { return false; } })();
function hscroll(items) {
  const row = h('div', { class: 'hs' }, items);
  if (!MOUSE) return row;
  const arrow = (d) => h('button', { class: 'hsa ' + (d < 0 ? 'l' : 'r'), 'aria-label': d < 0 ? 'Назад' : 'Дальше',
    onclick: (e) => { e.stopPropagation(); row.scrollBy({ left: d * Math.max(200, row.clientWidth * 0.8), behavior: 'smooth' }); } }, icon('chevron', 26));
  const l = arrow(-1), r = arrow(1);
  const upd = () => { l.classList.toggle('on', row.scrollLeft > 4); r.classList.toggle('on', row.scrollLeft + row.clientWidth < row.scrollWidth - 4); };
  row.addEventListener('scroll', upd, { passive: true });
  const w = h('div', { class: 'hsw', onmouseenter: upd }, row, l, r);
  requestAnimationFrame(upd);
  return w;
}
function card(title, sub, onclick, cls, x, glyph) {
  return h('div', { class: 'card ' + (cls || ''), onclick }, glyph ? h('div', { class: 'cov card-c glyph' }, glyph) : cover(x || null, 'card-c', title), h('div', { class: 'card-t' }, h('b', null, title), sub ? h('span', null, sub) : null));
}

const coll = new Intl.Collator('ru', { sensitivity: 'base' });
// по алфавиту, а имена на цифры и знаки — в конце (как «#» в Spotify)
function byName(list) {
  const rows = list.map((a) => [/^\p{L}/u.test(a.name) ? 0 : 1, a]);
  rows.sort((x, y) => x[0] - y[0] || coll.compare(x[1].name, y[1].name));
  return rows.map((r) => r[1]);
}
const sortedMemo = new Map();
function memo(key, fn) {
  const k = key + '@' + C.version;
  if (!sortedMemo.has(k)) { if (sortedMemo.size > 8) sortedMemo.clear(); sortedMemo.set(k, fn()); }
  return sortedMemo.get(k);
}
// главная: лента подписок (новое — первым)
// ---------- итоги ----------
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
function fmtListen(sec) {
  const m = Math.round(sec / 60);
  return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '');
}
// на главной: маленькая карточка «Итоги декабря», когда в месяце уже есть что показать
function statsCard() {
  const m = mon[monthKey()];
  if (!m || m.n < 5) return null;
  const w = wrapped('m');
  const top = w.artists[0];
  return h('div', { class: 'stc', onclick: () => go('stats') },
    h('div', { class: 'mid' }, h('div', { class: 'tt' }, '🎧 Итоги: ' + MONTHS[new Date().getMonth()]),
      h('div', { class: 'ts' }, fmtListen(w.sec) + ' · ' + plural(w.plays, 'прослушивание', 'прослушивания', 'прослушиваний') + (top ? ' · чаще всего ' + top[0].name : ''))),
    h('span', { class: 'more-link' }, '›'));
}
function rankTile(a, c, i) {
  return h('div', { class: 'tile', onclick: () => go('artist', { an: a.an }) },
    h('div', { class: 'rk' }, cover(a.albums[0] || a.tracks.find((t) => hasCover(t)) || null, 'big round', a.name), h('b', null, String(i + 1))),
    h('div', { class: 'tt c' }, a.name), h('div', { class: 'ts c' }, plural(c, 'раз', 'раза', 'раз')));
}
// ---------- главная: приветствие и «Моя волна» ----------
function greet() {
  const hr = new Date().getHours();
  return hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
}
// крупная карточка: веер обложек, название и кнопка; по низу бегут волны. Цвет — от обложки того, что играет
// (пока ничего — от первой обложки веера). Волны — один SVG вдвое шире карточки, сдвигается transform'ом (без перерисовки)
const wavePath = (y, a, n) => {
  // целое число периодов на половину ширины (600) — сдвиг на -50% незаметен
  const L = 600 / n; let d = 'M0 ' + y;
  for (let x = 0; x < 1200; x += L) d += 'q' + L / 4 + ' ' + -a + ' ' + L / 2 + ' 0t' + L / 2 + ' 0';
  return d + 'V120H0Z';
};
const WAVE_SVG = [[46, 30, 1], [62, 24, 2], [80, 18, 1]].map(([y, a, n], i) =>
  '<svg class="ww w' + i + '" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true"><path d="' + wavePath(y, a, n) + '"/></svg>').join('');
// оттенок обложки → переменные цвета на элементе (el.dataset.tk — чтобы не красить дважды и не перекрасить чужим)
function tintBy(el, x, set) {
  const k = x ? x.key : '';
  if (!x || el.dataset.tk === k) return;
  el.dataset.tk = k;
  (async () => {
    const u = hasCover(x) ? coverNowUrl(x) || await coverUrl(x) : null;
    const c = u ? await coverColor(u) : null;
    if (el.dataset.tk !== k) return;
    // почти серая обложка — почти серый и цвет, но не грязь: чуть насыщенности всё же оставляем
    if (c) set(c[0], Math.min(0.78, Math.max(0.16, c[1] * 1.2)));
  })().catch(() => {});
}
function waveCard(own, arts, rec) {
  const pics = [];
  for (const a of arts) { const x = a.albums.find(hasCover) || a.tracks.find(hasCover); if (x) pics.push(x); if (pics.length >= 3) break; }
  for (const t of rec) { if (pics.length >= 3) break; if (hasCover(t) && !pics.includes(t.al || t)) pics.push(t.al && hasCover(t.al) ? t.al : t); }
  const idle = (own ? 'ваше и немного нового' : 'под ваш вкус') + ' · без конца';
  // волна уже играет — карточка ставит на паузу и продолжает, а не собирает волну заново
  const w = h('div', { class: 'wave', 'data-idle': idle, onclick: () => {
    haptic('medium');
    if (P.ctx && P.ctx.type === 'wave' && current()) { toggle(); return; }
    playContext({ type: 'wave', title: 'Моя волна' });
  } },
    h('div', { class: 'wave-l' }, h('div', { class: 'wave-p' }, icon('play', 30)),
      h('div', { class: 'wave-tx' }, h('b', null, 'Моя волна'), h('span', { class: 'wave-s' }, idle))),
    h('div', { class: 'wave-f' }, pics.map((x, i) => { const c = cover(x, 'wf' + (2 - i)); return i ? c : bigCover(c, x); })),
    h('div', { class: 'wave-w', html: WAVE_SVG }));
  w._idle = pics[0] || null;
  setTimeout(syncWave, 0);
  return w;
}
// карточка волны следит за плеером: что играет, пауза, впереди — обложка текущего трека
function syncWave() {
  const w = document.querySelector('.wave');
  if (!w) return;
  const t = current();
  const on = !!(t && P.ctx && P.ctx.type === 'wave');
  const playing = on && (!audio.paused || P.loading);
  const st = (on ? t.key : '') + '|' + playing;
  if (w.dataset.st === st) return;
  w.dataset.st = st;
  tintBy(w, on ? (hasCover(t) ? t : t.al || t) : w._idle, (hu, sa) => {
    w.style.setProperty('--w1', hsl(hu, sa, 0.46)); w.style.setProperty('--w2', hsl(hu + 28, sa, 0.3)); w.style.setProperty('--w3', hsl(hu - 24, sa * 0.9, 0.17));
  });
  w.classList.toggle('on', playing);
  w.classList.toggle('cur', on);
  w.querySelector('.wave-p').replaceChildren(icon(playing ? 'pause' : 'play', 30));
  const s = w.querySelector('.wave-s');
  s.textContent = on ? t.t + ' — ' + artName(t) : w.dataset.idle;
  const f = w.querySelector('.wave-f'), old = f.querySelector('.wfn');
  if (on) {
    // та же обложка, что в полном плеере (и та же крупная копия в памяти)
    const x = hasCover(t) ? t : t.al || t;
    if (!old || old.dataset.k !== t.key) { const c = bigCover(cover(x, 'wf2 wfn'), x); c.dataset.k = t.key; if (old) old.replaceWith(c); else f.appendChild(c); }
  } else if (old) old.remove();
}
// под «Моей волной»: больше знакомого / баланс / больше нового. Если волна играет — пересобирается сразу
function waveModes() {
  const M = [['fam', 'Знакомое'], ['bal', 'Баланс'], ['new', 'Новое']];
  const box = h('div', { class: 'chips wmode' });
  const draw = () => fill(box, M.map(([k, n]) => h('button', { class: 'chip' + (waveMode() === k ? ' on' : ''), onclick: () => {
    if (waveMode() === k) return;
    haptic('light'); setWaveMode(k); draw();
    refreshMix();
    toast(k === 'fam' ? 'Волна: больше знакомого' : k === 'new' ? 'Волна: больше нового' : 'Волна: поровну знакомого и нового');
  } }, n)), h('button', { class: 'chip', onclick: () => { haptic('light'); go('onboard'); } }, '⚙ Артисты'));
  draw();
  return box;
}
// новичку: выбрать любимых артистов — с них начнётся волна
// результат переноса: найденное (можно сразу слушать и сохранить) и ненайденное (строками)
function importResult(s) {
  const res = s.res;
  const groups = new Map(); // плейлист в CSV (колонка «Playlist») → найденные треки
  for (const x of res) {
    const g = x.it.list || s.name || 'Перенесённый плейлист';
    if (!groups.has(g)) groups.set(g, []);
    if (x.t && !groups.get(g).includes(x.t)) groups.get(g).push(x.t);
  }
  const all = [...new Set(res.filter((x) => x.t).map((x) => x.t))];
  const miss = res.filter((x) => !x.t);
  const named = [...groups].filter(([, l]) => l.length);
  const save = () => {
    if (s.saved) return;
    const add = named.reduce((n, [, l]) => n + l.length, 0);
    if (JSON.stringify(lib).length + add * 14 > 3e6) { toast('Слишком много треков для облака Telegram — разбейте список на части'); return; }
    let last = null;
    for (const [nm, l] of named) { last = newPlaylist(nm.slice(0, 80)); last.tracks = l.map((t) => t.key); }
    saveLib(); haptic('medium'); s.saved = true;
    toast(named.length > 1 ? 'Сохранено плейлистов: ' + named.length : 'Плейлист «' + last.name + '» сохранён');
    if (named.length === 1) go('coll', { type: 'playlist', id: last.id, title: last.name }); else render();
  };
  const desc = { type: 'list', title: named.length === 1 ? named[0][0] : 'Перенесённое', list: all };
  const missBox = h('div', { class: 'list' });
  const showMiss = (n) => missBox.replaceChildren(...miss.slice(0, n).map((x) => h('div', { class: 'row miss' }, h('div', { class: 'mid' },
    h('div', { class: 'tt' }, x.it.title), h('div', { class: 'ts' }, (x.it.artist || 'исполнитель не указан') + (x.it.album ? ' · ' + x.it.album : ''))))),
    miss.length > n ? h('button', { class: 'btn wide', onclick: () => showMiss(n + 200) }, 'Показать ещё') : '');
  showMiss(50);
  return h('div', { class: 'view' }, header('Перенести плейлист', 'найдено ' + all.length + ' из ' + res.length + (s.cut ? ' · ещё ' + s.cut + ' строк не вошло (за раз — до ' + IMPORT_MAX + ')' : '')),
    h('div', { class: 'pbtns' },
      all.length ? h('button', { class: 'btn pri', onclick: () => { haptic('medium'); playContext(desc, all[0]); } }, icon('play', 20), 'Слушать') : null,
      all.length && !s.saved ? h('button', { class: 'btn', onclick: save }, icon('plus', 18), named.length > 1 ? 'Сохранить ' + named.length + ' плейлиста' : 'Сохранить плейлист') : null,
      h('button', { class: 'btn', onclick: () => { s.res = null; s.saved = false; render(); } }, 'Другой список')),
    all.length ? trackList(all, desc, { limit: 50 }) : h('div', { class: 'empty' }, 'Ничего не нашлось. Проверьте, что в строках есть исполнитель и название через тире.'),
    miss.length ? section('Не нашлось · ' + miss.length, h('div', { class: 'sub' }, 'Этих треков нет в каталоге или они записаны слишком по-другому. Можно поискать вручную в «Поиске».'), missBox) : null);
}
// «О группе»: годы, страна, состав, биография и фото (artinfo.js — MusicBrainz и Википедия; только уверенное совпадение)
function aboutBox(a, heroCov, facts) {
  const box = h('div');
  const draw = (v) => {
    if (!v || v.n || !box.isConnected && !facts.isConnected) return;
    facts.textContent = factsLine(v);
    if (v.wiki && v.wiki.img) { heroCov.dataset.own = '1'; heroCov.style.backgroundImage = 'url("' + v.wiki.img + '")'; heroCov.classList.add('has'); }
    const person = v.type === 'Person';
    const chip = ([name, b, e, ended]) => {
      const x = artistByKey(norm(name));
      const yrs = b || e ? ' ' + (b || '?') + '–' + (ended ? e || '?' : '') : '';
      return h('span', { class: 'chip mem' + (ended ? ' was' : '') + (x && x !== a ? ' link' : ''), onclick: x && x !== a ? () => go('artist', { an: x.an }) : null }, name, yrs ? h('small', null, yrs) : null);
    };
    const bio = v.wiki ? h('p', { class: 'bio', onclick: () => bio.classList.toggle('open') }, v.wiki.text) : null;
    const wurl = v.wiki ? 'https://' + v.wiki.lang + '.wikipedia.org/wiki/' + encodeURIComponent(v.wiki.title.replace(/ /g, '_')) : '';
    const open = (u) => { if (tg && tg.openLink) tg.openLink(u); else window.open(u, '_blank'); };
    if (!bio && !v.members.length && !v.groups.length) return;
    fill(box, section(person ? 'Об исполнителе' : 'О группе',
      bio,
      v.members.length ? h('div', { class: 'mems' }, h('div', { class: 'sub' }, 'Состав'), h('div', { class: 'chips' }, v.members.map(chip))) : null,
      v.groups.length ? h('div', { class: 'mems' }, h('div', { class: 'sub' }, 'Группы'), h('div', { class: 'chips' }, v.groups.map(chip))) : null,
      h('div', { class: 'sub src' }, 'По данным MusicBrainz' + (v.wiki ? ' и ' : ''), v.wiki ? h('a', { href: wurl, onclick: (e) => { e.preventDefault(); open(wurl); } }, 'Википедии') : null)));
  };
  const now = artistInfoNow(a);
  if (now) setTimeout(() => draw(now), 0);
  else setTimeout(() => {
    if (!box.isConnected || !C.full) return;
    artistInfo(a).then(draw).catch((e) => log('об исполнителе «' + a.name + '»: ' + e.message));
  }, 400);
  return box;
}
// ---------- кто просит доступ (владелец) ----------
const askName = (a) => (a.n || 'Без имени') + (a.u ? ' · @' + a.u : '');
async function answer(a, yes, btn) {
  if (!yes && !(await confirmBox('Не пускать «' + (a.n || 'без имени') + '»? Передумать можно в ⚙ → «Семья».'))) return;
  if (btn) btn.disabled = true;
  try { if (yes) await letIn(a.tag, a.n); else await shutOut(a.tag, a.n); toast(yes ? 'Доступ открыт' : 'Запрос отклонён'); }
  catch (e) { if (btn) btn.disabled = false; toast('Не вышло: ' + (e.errorMessage || e.message)); }
}
function askCard() {
  const a = ownerNow() && access.list && access.list.on && access.asks[0];
  if (!a) return null;
  const more = access.asks.length - 1;
  return h('div', { class: 'onb' },
    h('div', { class: 'onb-t' }, h('b', null, askName(a) + ' просит доступ'), h('span', null, 'Знаки на экране у человека: ' + askMark(a.tag) + '. Не узнаёте — не пускайте.' + (more ? ' В очереди ещё ' + more + '.' : ''))),
    h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: (e) => answer(a, true, e.currentTarget) }, 'Пустить'),
      h('button', { class: 'btn', onclick: (e) => answer(a, false, e.currentTarget) }, 'Отклонить')));
}
onAccess(() => { if (top().v === 'home') rerender(false); });
// ⚙ → «Семья»: сам список
let accessDraw = null;
onAccess(() => { if (accessDraw && accessDraw.el.isConnected) accessDraw(); });
function accessBox() {
  const el = h('div', null);
  accessDraw = async () => {
    const l = access.list;
    if (!l) { fill(el, [h('div', { class: 'sub' }, 'Список доступа загрузится через несколько секунд после запуска.')]); return; }
    const row = (name, sub, ...btns) => h('div', { class: 'row' }, h('div', { class: 'mid' }, h('div', { class: 'tt' }, name), sub ? h('div', { class: 'ts' }, sub) : null), ...btns);
    const btn = (label, f, pri) => h('button', { class: 'btn' + (pri ? ' pri' : ''), onclick: async (e) => { e.stopPropagation(); await f(e.currentTarget); } }, label);
    const mine = await Promise.all(l.ok.map((x) => isMe(x[0])));
    const box = h('input', { type: 'checkbox', onchange: async (e) => {
      const on = e.target.checked;
      if (!on && !(await confirmBox('Выключить? Тогда в плеер войдёт любой, у кого есть код.'))) { e.target.checked = true; return; }
      try { await setAccessOn(on); } catch (er) { e.target.checked = !on; toast('Не вышло: ' + (er.errorMessage || er.message)); }
    } });
    box.checked = !!l.on;
    const close = async ([tag, name], b) => {
      if (!(await confirmBox('Закрыть доступ «' + (name || 'без имени') + '»? Плеер у человека закроется, а его вход отключится.'))) return;
      b.disabled = true;
      try { const r = await shutOut(tag, name); toast(r.bad ? 'Доступ закрыт, но вход не отключился — нажмите «Отключить» ниже' : 'Доступ закрыт'); }
      catch (e) { b.disabled = false; toast('Не вышло: ' + (e.errorMessage || e.message)); }
    };
    const sub = (t) => h('div', { class: 'kv', style: { marginTop: '14px', fontWeight: '600' } }, t);
    fill(el, [h('label', { class: 'kv' }, box, ' Пускать только тех, кого я разрешил'),
      ...(l.on ? [
        ...(access.asks.length ? [sub('Просят доступ'), h('div', { class: 'list' }, access.asks.map((a) => row(askName(a), 'знаки ' + askMark(a.tag), btn('Отклонить', (b) => answer(a, false, b)), btn('Пустить', (b) => answer(a, true, b), true))))] : []),
        sub('Кому можно'), h('div', { class: 'list' }, l.ok.map((x, i) => row((x[1] || 'Без имени') + (mine[i] ? ' (вы)' : ''), '', mine[i] ? null : btn('Закрыть', (b) => close(x, b))))),
        ...(l.no.length ? [sub('Доступ закрыт'), h('div', { class: 'list' }, l.no.map((x) => row(x[1] || 'Без имени', '', btn('Пустить', async (b) => { await answer({ tag: x[0], n: x[1] }, true, b); toast('Доступ открыт. Если плеер попросит код — пусть введёт его ещё раз'); }))))] : []),
      ] : [h('div', { class: 'sub' }, 'Сейчас войдёт любой, у кого есть код.')])]);
  };
  accessDraw.el = el; accessDraw();
  return el;
}
// «Продолжить с другого устройства»: что играло на компьютере или телефоне, если там слушали позже, чем здесь
function handoffCard() {
  const hf = getHandoff();
  if (!hf) return null;
  const t = hf.q[0], o = hf.o;
  const ago = Math.round((Date.now() - o.t) / 60000);
  const when = ago < 1 ? 'только что' : ago < 60 ? ago + ' мин назад' : ago < 1440 ? Math.round(ago / 60) + ' ч назад' : Math.round(ago / 1440) + ' дн назад';
  const more = hf.q.length - 1;
  return h('div', { class: 'onb hoff' },
    h('div', { class: 'hoff-r' }, cover(t, 'sm'),
      h('div', { class: 'onb-t' }, h('b', null, 'Продолжить ' + hf.from),
        h('span', null, '«' + t.t + '» — ' + artName(t) + (o.pos ? ' · с ' + fmtDur(o.pos) : '')),
        h('span', null, (o.ctx && o.ctx.title ? o.ctx.title + ' · ' : '') + (more > 0 ? 'ещё ' + plural(more, 'трек', 'трека', 'треков') + ' в очереди · ' : '') + when))),
    h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: () => { haptic('medium'); resumeHandoff(); } }, icon('play', 18), 'Продолжить'),
      h('button', { class: 'btn', onclick: () => { dropHandoff(); } }, 'Скрыть')));
}
onHandoff(() => { if (top().v === 'home') rerender(false); });
// Без сети — вход в скачанное; в приложении с экрана «Домой», пока музыки в нём мало, — что скачать в дорогу
const WAVE_DL = 50;
async function dlWave(btn) {
  if (btn) btn.disabled = true;
  try {
    const l = waveSet(WAVE_DL);
    if (!l.length) { toast('Волна ещё не готова — подождите, пока загрузится каталог'); return false; }
    return await downloadList(l);
  } finally { if (btn) btn.disabled = false; }
}
function offCard(liked) {
  const st = offStats();
  if (noNet()) {
    return h('div', { class: 'onb' },
      h('div', { class: 'onb-t' }, h('b', null, 'Нет сети'), h('span', null, st.n ? 'Играет только скачанное: ' + plural(st.n, 'трек', 'трека', 'треков') + '. Волна и перемешка сами выбирают из него.' : 'Скачанной музыки ещё нет — появится сеть, скачайте что-нибудь в дорогу.')),
      st.n ? h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: () => { haptic('medium'); playContext({ type: 'offline', title: 'Скачанное' }, null, { shuffle: true }); } }, icon('play', 18), 'Слушать'),
        h('button', { class: 'btn', onclick: () => go('coll', { type: 'offline', title: 'Скачанное' }) }, 'Список')) : null);
  }
  if (tg) return null;
  if (canInstall() || (pcNow && APP && offerInstall())) {
    return h('div', { class: 'onb' }, h('div', { class: 'onb-t' }, h('b', null, 'Поставить Vinyl как приложение'), h('span', null, 'Откроется со значка — без интернета и без Telegram')),
      h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: () => pcInstall() }, 'Установить'),
        canInstall() && !pcNow ? null : h('button', { class: 'btn', onclick: () => { hideInstall(); rerender(false); } }, 'Скрыть')));
  }
  if (!APP || st.pn >= 20 || job.active || !C.full || store.get('offcard') === '0') return null;
  const lk = liked.filter((t) => !isPinned(t.key)), after = (ok) => { if (ok) rerender(false); };
  if (pcNow) {
    if (!lk.length || !wideNow) return null;
    return h('div', { class: 'onb' },
      h('div', { class: 'onb-t' }, h('b', null, 'Держать «Любимое» на этом компьютере'), h('span', null, 'Песни включаются сразу и играют без интернета. Займёт ~' + fmtMB(lk.reduce((a, t) => a + (t.s || 3e7), 0)) + ' на диске.')),
      h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: async () => after(await downloadList(liked)) }, 'Скачать · ' + lk.length),
        h('button', { class: 'btn', onclick: () => { store.set('offcard', '0'); rerender(false); } }, 'Скрыть')));
  }
  return h('div', { class: 'onb' },
    h('div', { class: 'onb-t' }, h('b', null, 'Скачайте музыку в дорогу'), h('span', null, 'У приложения своя память — скачанное в Telegram сюда не переходит. Пока качается, держите Vinyl открытым.')),
    h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: async (e) => after(await dlWave(e.currentTarget)) }, WAVE_DL + ' песен волны'),
      lk.length ? h('button', { class: 'btn', onclick: async () => after(await downloadList(liked)) }, 'Любимое (' + lk.length + ')') : null,
      h('button', { class: 'btn', onclick: () => { store.set('offcard', '0'); rerender(false); } }, 'Скрыть')));
}
function pcInstall() {
  if (canInstall()) return install();
  const li = (n, t) => h('div', { class: 'ist' }, h('b', null, n), h('span', null, t)), close = () => $('modal').classList.remove('open');
  const edge = /Edg\//.test(navigator.userAgent), chr = /Chrome\//.test(navigator.userAgent);
  const go1 = h('button', { class: 'btn wide pri', disabled: true, onclick: () => { close(); install(); } }, 'Браузер готовит установку…');
  const box = h('div', { class: 'md' }, h('h2', null, 'Vinyl как программа'),
    chr ? h('div', { class: 'sub' }, 'Кнопка ниже включится сама — обычно в течение минуты. Если нет, то через меню:') : h('div', { class: 'sub' }, 'Этот браузер не умеет ставить сайты. Откройте Vinyl в Chrome или Edge:'),
    chr ? [li('1', edge ? 'Меню «⋯» справа вверху → «Приложения».' : 'Меню «⋮» справа вверху → «Трансляция, сохранение…».'),
      li('2', edge ? '«Установить этот сайт как приложение».' : '«Установить страницу как приложение» → «Установить».')]
      : [li('1', 'Telegram → плеер → ⚙ → «Без интернета» → «Поставить приложение».'), li('2', 'Скопируйте ссылку и вставьте её в Chrome или Edge.')],
    h('div', { class: 'opts' }, chr ? go1 : null, h('button', { class: 'btn wide', onclick: close }, 'Закрыть')));
  onInstall(() => { if (canInstall() && box.isConnected) { go1.disabled = false; go1.textContent = 'Установить'; } });
  $('modal').replaceChildren(box); $('modal').classList.add('open');
}
function onboardCard() {
  return h('div', { class: 'onb' },
    h('div', { class: 'onb-t' }, h('b', null, 'Настройте «Мою волну»'), h('span', null, 'Выберите 3–5 любимых исполнителей — волна сразу начнётся с них и похожих')),
    h('div', { class: 'fbtns l' }, h('button', { class: 'btn pri', onclick: () => go('onboard') }, 'Выбрать'),
      h('button', { class: 'btn', onclick: () => { store.set(ukey('onb'), '1'); rerender(false); } }, 'Не сейчас')));
}
// на главной — только новые релизы у тех, на кого подписаны (если есть); вся лента — по «Все ›»
function followsNew() {
  const feed = followFeed(20).filter((x) => x.isNew);
  if (!feed.length) return null;
  const list = followTracks();
  return h('section', null,
    h('div', { class: 'h2row', onclick: () => go('follows') }, h('h2', null, 'Новое у ваших артистов'), h('span', { class: 'more-link' }, 'Все ›')),
    hscroll(feed.map((x) => feedTile(x, list))));
}
// На компьютере экран большой — под волной не пусто: альбомы, которые недавно играли, и ваши артисты
function pcHome(rec, arts, own) {
  const seen = new Set(), als = [];
  for (const t of recent(60)) { const a = t.al; if (a && !seen.has(a.key)) { seen.add(a.key); als.push(a); if (als.length >= 12) break; } }
  return h('div', null,
    als.length >= 2 ? section('Недавно играло', hscroll(als.map(albumTile))) : rec.length ? section('Недавно играло', hscroll(rec.map((t) => h('div', { class: 'tile', onclick: () => playContext({ type: 'list', title: 'Недавно играло', list: rec }, t) }, cover(t, 'big'), h('div', { class: 'tt' }, t.t), h('div', { class: 'ts' }, artName(t)))))) : null,
    arts.length ? section(own ? 'Ваши артисты' : 'Вы слушаете', hscroll(arts.map(artistTile))) : null);
}
// цветная карточка под волной: значок, название, число треков и наклонённая обложка в углу
function quickCard(title, sub, ic, cls, x, onclick) {
  const el = h('div', { class: 'qc ' + cls, onclick, role: 'button' },
    x ? cover(x, 'qcv') : null,
    h('div', { class: 'qc-i' }, icon(ic, 22)),
    h('div', { class: 'qc-t' }, h('b', null, title), h('span', null, sub)));
  tintBy(el, x, (hu, sa) => { el.style.setProperty('--q1', hsl(hu, sa * 0.85, 0.36)); el.style.setProperty('--q2', hsl(hu + 24, sa * 0.8, 0.2)); });
  return el;
}
// Похожие артисты (общие жанры и подборки) — внизу страницы артиста; считаются после показа, чтобы не тормозить открытие
function simBox(a) {
  const box = h('div');
  setTimeout(() => {
    if (!box.isConnected) return;
    let rel = [];
    try { rel = similar(a.an, 15).map((k) => artistByKey(k)).filter((x) => x && x !== a); } catch (e) {}
    if (rel.length) fill(box, section('Похожие', hscroll(rel.map(artistTile))));
  }, 60);
  return box;
}
// «♥ В любимое» для альбома
function albumLikeBtn(a) {
  const b = h('button', { class: 'ib like' });
  const upd = () => { const on = isSavedAlbum(a.key, a.alt); b.classList.toggle('on', on); b.setAttribute('aria-label', on ? 'Убрать из любимого' : 'В любимое'); fill(b, icon(on ? 'heart' : 'heartO', 28)); };
  b.onclick = () => {
    haptic('light');
    if (isSavedAlbum(a.key, a.alt)) { unsaveAlbum(a.key, a.alt); toast('Альбом убран из любимого'); }
    else {
      if (saveAlbum(a.key) === null) { toast('Любимых альбомов уже ' + ALBUM_MAX + ' — уберите какой-нибудь'); return; }
      toast('Альбом в любимом и в «Моей волне»');
      b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    }
    upd();
  };
  upd();
  return b;
}
// «Лучшее» на странице артиста: хиты по Deezer + ваше; если Deezer ещё не спрашивали — спрашиваем и дорисовываем
function bestBox(a) {
  const box = h('div');
  const draw = () => {
    const best = artistBest(a, 10);
    if (best.length < 3) { box.replaceChildren(); return; } // три и меньше трека — «Лучшее» ничего не добавляет к списку ниже
    const desc = { type: 'best', id: a.an, title: 'Лучшее: ' + a.name };
    fill(box, section('Лучшее', h('div', { class: 'sub' }, bestHasHits(a) ? 'популярное по Deezer и ваше' : 'что вы чаще слушаете и лайкаете'), trackList(best, desc, { numbered: true })));
  };
  draw();
  if (!bestAsked(a) && a.tracks.length > 3) loadBest(a).then(() => { if (box.isConnected) draw(); });
  return box;
}
// ---------- виды ----------
let homeAlbums = null;
let mixWait = 0;
const VIEWS = {
  // Главная — только то, чем пользуются: волна, любимое, вся музыка вперемешку и новое у подписок.
  // Миксы, жанры, «Новое в канале» и прочее — в «Обзоре» (кнопка внизу), плейлисты и темы группы — в «Медиатеке»
  home() {
    const st = indexStats();
    const mine = C.tracks.filter((t) => t.src === 'g');
    const liked = likedTracks();
    const rec = recent(15);
    // у владельца всё строится и по его группе; у родственника — только по тому, что слушает он сам
    const own = ownerNow();
    const ready = mine.length || C.tracks.length;
    const myArtists = ready ? myTopArtists(8) : [];
    const pop = own ? [] : popularTracks();
    const wide = isWide();
    // похожие и хиты из Deezer — заранее, чтобы волна по нажатию уже была с ними (не чаще раза в 10 минут)
    if (ready && C.full) setTimeout(() => warmWave(refreshMix).catch(() => {}), 5000);
    // на двух соседних карточках — обложки разных артистов
    const lc = liked.find(hasCover), oc = (l) => l.find((t) => hasCover(t) && (!lc || t.pa !== lc.pa)) || l.find(hasCover);
    const allCard = own
      ? quickCard('Моя музыка', plural(mine.length, 'трек', 'трека', 'треков'), 'shuffle', 'all', oc(mine), () => { haptic('medium'); playContext({ type: 'all', title: 'Моя музыка' }, null, { shuffle: true }); })
      : quickCard('Популярное', pop.length ? plural(pop.length, 'трек', 'трека', 'треков') : 'загружается', 'shuffle', 'all', oc(pop), () => { if (!pop.length) { toast('Каталог канала ещё загружается'); return; } haptic('medium'); playContext({ type: 'popular', title: 'Популярное' }, null, { shuffle: true }); });
    return h('div', { class: 'view home' },
      header(greet(), C.status.stage || (st.g ? null : 'загружаю каталог…'), ibtn('gear', () => go('settings'), '', 24, 'Настройки'), 'stage'),
      askCard(),
      handoffCard(),
      offCard(liked),
      needsOnboard() ? onboardCard() : null,
      waveCard(own, myArtists, rec),
      waveModes(),
      h('div', { class: 'qk' }, quickCard('Любимое', plural(liked.length, 'трек', 'трека', 'треков'), 'heart', 'fav', lc, () => go('coll', { type: 'likes', title: 'Любимое' })), allCard),
      lib.follows.length ? followsNew() : null,
      wide ? pcHome(rec, myArtists, own) : null,
      h('button', { class: 'expl', onclick: () => go('explore') }, h('span', null, h('b', null, 'Обзор'), h('small', null, 'миксы, жанры, новое в канале')), icon('chevron', 22)),
      st.cDone ? null : h('div', { class: 'note' }, 'Свежие посты канала индексируются в фоне' + (C.status.c ? ': ' + C.status.c : '') + '. Поиск по всему каналу работает через Telegram.'));
  },

  // всё, что раньше было на главной ниже волны
  explore() {
    const mine = C.tracks.filter((t) => t.src === 'g');
    const own = ownerNow();
    const rec = recent(15);
    const ready = mine.length || C.tracks.length;
    // null — каталог ещё читается с диска: показываем заглушки того же размера, чтобы страница не прыгала
    const mixes = ready ? homeMixes() : C.full ? [] : null;
    // миксы ждут жанров каталога (не дольше минуты) — проверим ещё раз сами, даже если каталог молчит
    if (!mixes && C.full) { clearTimeout(mixWait); mixWait = setTimeout(() => { if (top().v === 'explore') rerender(true); }, 5000); }
    const gmixes = ready ? genreMixes() : C.full ? [] : null;
    const fresh = newAlbums(20);
    const forgot = ready ? forgotten() : [];
    const myArtists = ready ? myTopArtists(15) : [];
    const wk = (ready && weekly(() => { if (top().v === 'explore' && !fullOpen && !sheetOpen) rerender(false); })) || [];
    return h('div', { class: 'view' }, header('Обзор'),
      !mixes ? section('Миксы для вас', hscroll(ghostTiles())) : mixes.length || wk.length >= 10 ? section('Миксы для вас', hscroll((wk.length >= 10 ? [weeklyTile(wk)] : []).concat(mixes.map((m) => mixTile(m)))))
        : section('Миксы для вас', h('div', { class: 'sub' }, 'Появятся, когда вы послушаете несколько артистов до конца или поставите ♥. Пока — «Моя волна», жанры и поиск.')),
      fresh.length ? section('Новое в канале', hscroll(fresh.map(albumTile))) : null,
      !gmixes ? section('По жанрам', hscroll(ghostTiles())) : gmixes.length ? section('По жанрам', hscroll(gmixes.map((m) => mixTile(m)))) : null,
      forgot.length >= 10 ? section('Давно не слушали', hscroll([mixTile({ desc: { type: 'forgot', title: 'Давно не слушали' }, title: 'Давно не слушали', sub: plural(forgot.length, 'трек', 'трека', 'треков'), coverOf: forgot[0] })])) : null,
      myArtists.length ? section(own ? 'Ваши артисты' : 'Вы слушаете', hscroll(myArtists.map(artistTile))) : null,
      rec.length ? section('Недавно играло', hscroll(rec.map((t) => h('div', { class: 'tile', onclick: () => playContext({ type: 'list', title: 'Недавно играло', list: rec }, t) }, cover(t, 'big'), h('div', { class: 'tt' }, t.t), h('div', { class: 'ts' }, artName(t)))))) : null,
      statsCard());
  },

  mix(desc) {
    const r = resolveMix(desc) || { list: [] };
    const list = r.list.slice(0, 150);
    return h('div', { class: 'view' }, header(desc.title, desc.sub || null),
      h('div', { class: 'pbtns' },
        h('button', { class: 'btn pri', onclick: () => { haptic('medium'); playContext(desc); } }, icon('play', 20), 'Слушать'),
        h('span', { class: 'sub' }, 'перемешано · ' + plural(r.list.length, 'трек', 'трека', 'треков') + ' в пуле')),
      trackList(list, desc, { limit: 50 }));
  },

  search() {
    if (!searchView) buildSearch();
    runSearch();
    return searchView;
  },

  library(args, s) {
    const seg = s.seg || 'pl';
    const setSeg = (x) => { s.seg = x; render(); };
    const segs = h('div', { class: 'seg' }, [['pl', 'Плейлисты'], ['ar', 'Артисты'], ['al', 'Альбомы']].map(([k, n]) =>
      h('button', { class: seg === k ? 'on' : '', onclick: () => setSeg(k) }, n)));
    const body = h('div', { class: seg === 'pl' ? 'lgrid' : '' });
    if (seg === 'pl') {
      add(body,
        h('div', { class: 'row', onclick: () => createPlaylist() }, h('div', { class: 'cov sm add' }, icon('plus', 22)), h('div', { class: 'mid' }, h('div', { class: 'tt' }, 'Новый плейлист'))),
        ownerNow() ? h('div', { class: 'row', onclick: () => go('addmusic') }, h('div', { class: 'cov sm add' }, icon('note', 22)), h('div', { class: 'mid' }, h('div', { class: 'tt' }, 'Добавить музыку'), h('div', { class: 'ts' }, addJob.active ? 'добавляется: ' + addJob.done + ' из ' + addJob.total : pcNow ? 'перешлите в Telegram или перетащите в окно' : 'перешлите в Telegram или выберите файлы'))) : null,
        h('div', { class: 'row', onclick: () => go('plimport') }, h('div', { class: 'cov sm add' }, icon('dl', 22)), h('div', { class: 'mid' }, h('div', { class: 'tt' }, 'Перенести плейлист'), h('div', { class: 'ts' }, 'из Яндекс Музыки, Spotify и других — списком или файлом'))),
        listRow('Любимое', plural(likedTracks().length, 'трек', 'трека', 'треков'), () => go('coll', { type: 'likes', title: 'Любимое' }), icon('heart', 22)),
        lib.albums.length ? listRow('Любимые альбомы', plural(savedAlbums().length, 'альбом', 'альбома', 'альбомов'), () => go('salbums'), icon('heart', 22)) : null,
        offStats().n ? listRow('Скачанное', plural(offStats().n, 'трек', 'трека', 'треков') + ' · ' + fmtMB(offStats().size) + ' · играет без интернета', () => go('coll', { type: 'offline', title: 'Скачанное' }), icon('dl', 22)) : null,
        // темы группы — подборки владельца; у родственника только его собственные плейлисты
        ...(ownerNow() ? C.topics : []).filter((x) => x !== C.favTopic && x.id !== 1).map((m) => listRow(m.title, 'тема группы · ' + plural(m.tracks.length, 'трек', 'трека', 'треков'), () => go('coll', { type: 'topic', id: m.id, title: m.title }), null, mosaic(m.tracks, 'sm', m.title))),
        ...lib.playlists.map((p) => listRow(p.name, 'плейлист · ' + plural(p.tracks.length, 'трек', 'трека', 'треков'), () => go('coll', { type: 'playlist', id: p.id, title: p.name }), null, plCover(p, 'sm'))));
    } else {
      // «Моя музыка» владельца — его группа; у родственника «Моё» — то, что он сам лайкал, слушал и добавлял в плейлисты
      const own = ownerNow();
      const scope = s.scope && (s.scope === 'all' || s.scope === (own ? 'g' : 'mine')) ? s.scope : own ? 'g' : 'mine';
      const mineLib = scope === 'mine' ? personalLibrary() : null;
      const flt = h('input', { class: 'inp', type: 'search', placeholder: seg === 'ar' ? 'Фильтр артистов' : 'Фильтр альбомов', value: s.f || '' });
      const chips = h('div', { class: 'chips' }, (own ? [['g', 'Моя музыка'], ['all', 'Всё']] : [['mine', 'Моё'], ['all', 'Всё']]).map(([k, n]) => h('button', { class: 'chip' + (scope === k ? ' on' : ''), onclick: () => { s.scope = k; render(); } }, n)));
      const out = h('div', { class: 'lgr' });
      const fillList = () => {
        const f = norm(flt.value); s.f = flt.value;
        let items;
        if (seg === 'ar') {
          // гости фитов (1–2 совместных трека) не засоряют список: они под отдельной кнопкой и находятся фильтром
          const all = mineLib ? byName(mineLib.artists) : memo('ar' + scope, () => byName([...C.artists.values()].filter((a) => scope === 'all' || a.mine)));
          const ff = f ? fold(f) : '';
          // во «Всём» (каналы — это ~80 тыс. имён) сразу видны артисты с альбомом или хотя бы 3 треками;
          // одиночные треки и гости фитов — под кнопкой и через фильтр
          const shown = (a) => a.main && (scope !== 'all' || a.mine || a.albums.length || a.tracks.length >= 3);
          items = f ? all.filter((a) => a.an.includes(f) || (a._f || (a._f = fold(a.an))).includes(ff)) : all.filter((a) => shown(a) || s.guests || mineLib);
          const nGuests = f || s.guests ? 0 : all.length - items.length;
          out.replaceChildren(pager(items, (a) => listRow(a.name, plural(scope === 'g' ? a.mine : a.tracks.length, 'трек', 'трека', 'треков') + (a.albums.length ? ' · ' + plural(a.albums.length, 'альбом', 'альбома', 'альбомов') : '') + (a.main ? '' : ' · гость'), () => go('artist', { an: a.an }), null, a.albums[0] || a.tracks.find(hasCover), true)),
            nGuests ? h('button', { class: 'btn wide', onclick: () => { s.guests = true; fillList(); } }, 'Ещё ' + plural(nGuests, 'артист', 'артиста', 'артистов') + (scope === 'all' ? ' с 1–2 треками и из совместных' : ' из совместных треков')) : '');
        } else {
          const byArtist = (a, b) => coll.compare(a.artist, b.artist) || (a.year || 0) - (b.year || 0);
          items = (mineLib ? mineLib.albums.sort(byArtist) : memo('al' + scope, () => [...C.albums.values()].filter((a) => scope === 'all' || a.src === 'g' || a.mine).sort(byArtist))).filter((a) => !f || (a.an + ' ' + (a.tn || (a.tn = norm(a.title)))).includes(f));
          out.replaceChildren(pager(items, (a) => listRow(a.title, [a.artist, a.year].filter(Boolean).join(' · '), () => go('album', { key: a.key }), null, a)));
        }
        if (mineLib && !items.length && !f) out.replaceChildren(h('div', { class: 'sub' }, 'Здесь появится ваше: что вы лайкаете ♥, дослушиваете и добавляете в плейлисты. Весь каталог — во «Всё».'));
      };
      let ft; flt.addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(fillList, 150); });
      fillList();
      add(body, chips, flt, out);
    }
    return h('div', { class: 'view' }, header('Медиатека', null, h('div', { class: 'fbtns' }, h('button', { class: 'btn', onclick: () => go('stats') }, 'Итоги'), lib.follows.length ? h('button', { class: 'btn', onclick: () => go('follows') }, 'Подписки · ' + lib.follows.length) : null)), segs, body);
  },

  artist({ an }) {
    const a = artistByKey(an);
    if (!a) return h('div', { class: 'view' }, header('Артист не найден'));
    const desc = { type: 'artist', id: an, title: a.name };
    const list = artistTracks(a);
    const heroX = a.albums[0] || a.tracks.find(hasCover) || null;
    const heroCov = bigCover(cover(heroX, 'xl round', a.name), heroX);
    const facts = h('div', { class: 'sub afacts' });
    return h('div', { class: 'view' },
      h('div', { class: 'hero-a' }, heroCov, h('h1', null, a.name),
        h('div', { class: 'sub' }, [a.mine ? 'в группе ' + a.mine : '', a.albums.length ? plural(a.albums.length, 'альбом', 'альбома', 'альбомов') : ''].filter(Boolean).join(' · ')),
        facts,
         h('div', { class: 'fbtns' }, followBtn(a), h('button', { class: 'btn', onclick: () => { haptic('medium'); playContext({ type: 'amix', id: a.an, title: 'Микс: ' + a.name }); } }, icon('radio', 18), 'Микс с похожими'))),
      playButtons(desc, list, { extra: [ibtn('share', () => { const t = a.tracks[0]; if (t) share('a', t.key, a.name); }, 'dim', 24, 'Поделиться')] }),
      bestBox(a),
      a.albums.length ? h('section', null,
        h('div', { class: 'h2row', onclick: () => go('discog', { an }) }, h('h2', null, 'Альбомы'), h('span', { class: 'more-link' }, 'Все ' + a.albums.length + ' ›')),
        hscroll(discog(a).flatMap(([, l]) => l).slice(0, 20).map(albumTile))) : null,
      aboutBox(a, heroCov, facts),
      section('Все треки', trackList(list, desc, { limit: 50 })),
      simBox(a));
  },

  // Быстрый старт: выбрать любимых артистов (станут подписками)
  onboard(args, s) {
    s.sel = s.sel || new Set(lib.follows.map((f) => f.an));
    s.was = s.was || new Set(s.sel); // уже подписан — снятая галочка отписывает
    const base = onboardArtists(60);
    const out = h('div', { class: 'grid pk' });
    const done = h('button', { class: 'btn pri wide onb-done' });
    const upd = () => { done.disabled = !s.sel.size && !s.was.size; fill(done, s.sel.size ? 'Готово · ' + s.sel.size : s.was.size ? 'Готово · отписаться от всех' : 'Выберите хотя бы одного'); };
    const tile = (a) => {
      const el = h('div', { class: 'tile pick' + (s.sel.has(a.an) ? ' sel' : ''), onclick: () => { haptic('light'); s.sel.has(a.an) ? s.sel.delete(a.an) : s.sel.add(a.an); el.classList.toggle('sel', s.sel.has(a.an)); upd(); } },
        cover(a.albums[0] || a.tracks.find((t) => hasCover(t)) || null, 'big round', a.name), h('div', { class: 'tt c' }, a.name));
      return el;
    };
    const flt = h('input', { class: 'inp', type: 'search', placeholder: 'Найти исполнителя', value: s.f || '' });
    const draw = () => {
      const f = norm(flt.value); s.f = flt.value;
      let list = base;
      if (f) {
        const ff = fold(f);
        list = [];
        for (const a of C.artists.values()) if (a.main && a.tracks.length >= 3 && (a.an.includes(f) || (a._f || (a._f = fold(a.an))).includes(ff))) { list.push(a); if (list.length >= 60) break; }
      }
      // выбранные — всегда видны сверху
      const sel = [...s.sel].map((an) => artistByKey(an)).filter((a) => a && !list.includes(a));
      fill(out, sel.concat(list).map(tile));
      if (!list.length && f) out.appendChild(h('div', { class: 'empty' }, 'Не нашлось'));
    };
    let ft; flt.addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(draw, 200); });
    done.onclick = () => {
      if (!s.sel.size && !s.was.size) return;
      haptic('medium');
      let n = 0;
      for (const an of s.sel) { const a = artistByKey(an); if (a && !isFollowed(an) && follow(an, a.name, catalogHi())) n++; }
      for (const an of s.was) if (!s.sel.has(an) && isFollowed(an)) { unfollow(an); n++; }
      refreshMix();
      store.set(ukey('onb'), '1');
      toast(n ? 'Готово: волна начнётся с ваших исполнителей' : 'Готово');
      back();
    };
    draw(); upd();
    return h('div', { class: 'view' }, header('Ваши исполнители', 'Выберите 3–5. Они станут подписками, а «Моя волна» начнётся с них и похожих'),
      flt, out, h('div', { class: 'onb-bar' }, done));
  },

  // Любимые альбомы: последние добавленные сверху
  // Бросил файлы — плеер сам собрал альбомы и отправил в группу (addmusic.js)
  addmusic() {
    const file = h('input', { type: 'file', multiple: true, accept: 'audio/*,.flac,.mp3,.m4a,.wav,.ogg,.opus,image/jpeg,image/png', style: 'display:none' });
    const dir = h('input', { type: 'file', multiple: true, style: 'display:none' }); dir.webkitdirectory = true;
    for (const i of [file, dir]) i.addEventListener('change', () => { takeFiles(picked(i.files)); i.value = ''; });
    const head = h('div', { class: 'am-st' }), bar = h('i'), list = h('div', { class: 'list am' });
    const stop = h('button', { class: 'btn', onclick: () => { stopAdd(); } }, 'Остановить');
    const zone = h('div', { class: 'am-zone', onclick: () => file.click() }, icon('note', 34), h('b', null, pcNow ? 'Перетащите сюда музыку' : 'Выберите музыку'),
      h('small', null, pcNow ? 'файлы или целые папки, хоть вперемешку' : 'FLAC, MP3, M4A — можно сразу много'));
    // пересылка: тема «Разобрать» в группе
    const fwd = h('div', { class: 'am-fwd' });
    const openTg = async () => { const u = await inboxLink(); if (!u) return; if (tg && tg.initData && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u, '_blank'); };
    // попавшее в тему чужого исполнителя — переложить (своими постами плеера, оригиналы в «Разобрать» целы)
    const wrong = () => {
      const l = addJob.active ? [] : misplaced(), n = l.reduce((s, g) => s + g.items.length, 0);
      if (!n) return null;
      const b = h('button', { class: 'btn pri', onclick: async () => {
        b.disabled = true; b.textContent = 'Перекладываю…';
        try { if (!await relocate()) toast('Не нашёл, что можно переложить'); } catch (e) { log('переложить: ' + (e.errorMessage || e.message)); toast('Не вышло: ' + (e.errorMessage || e.message)); }
        fwdDraw();
      } }, 'Переложить ' + plural(n, 'песню', 'песни', 'песен'));
      return h('div', { class: 'am-wrong' }, h('div', { class: 'sub' }, 'Легли не туда: ' + l.map((g) => g.artist + ' — в «' + g.topic.title + '»').join('; ') + '. Плеер уберёт оттуда то, что сам выложил, и разложит заново. Пересланное вами не трогает.'), h('div', { class: 'pbtns' }, b));
    };
    const fwdDraw = () => {
      const t = inboxTopic();
      const go1 = h('button', { class: 'btn pri', onclick: async () => {
        const was = go1.textContent; go1.disabled = true; go1.textContent = t ? 'Смотрю…' : 'Создаю…';
        try {
          if (!t) { if (!await makeInbox()) throw new Error('тема не появилась'); toast('Готово: пересылайте в «Разобрать»'); fwdDraw(); return; }
          if (addJob.active) return;
          if (!await takeInbox(true)) toast(inboxState.checking ? 'Уже смотрю' : 'В «Разобрать» нет ничего нового');
        } catch (e) { const m = e.errorMessage || e.message; log('тема «Разобрать»: ' + m); toast(/ADMIN|FORBIDDEN|RIGHT/.test(m) ? 'Плееру нельзя создавать темы. Создайте в группе тему «Разобрать» сами' : 'Не вышло: ' + m); } finally { go1.disabled = false; go1.textContent = was; }
      } }, t ? 'Разобрать сейчас' : 'Создать тему «Разобрать»');
      fill(fwd, h('b', null, 'Переслать из Telegram'), h('div', { class: 'sub' }, t ? 'Выделите песни в любом чате → «Переслать» → группа «Моя музыка» → тема «Разобрать». Плеер разложит их сам, пока открыт или когда откроете.' : 'Плеер заведёт в группе «Моя музыка» тему «Разобрать»: пересылайте туда песни из любых чатов, он разложит их по альбомам и темам.'),
        wrong(), h('div', { class: 'pbtns' }, go1, t ? h('button', { class: 'btn', onclick: openTg }, 'Открыть тему') : null));
    };
    fwdDraw();
    let rows = [];
    const sub = (g) => plural(g.items.length, 'трек', 'трека', 'треков') + (g.year ? ' · ' + g.year : '') + ' · ' + (g.topic && !g.topic.none ? (g.topic.make ? 'в новую тему «' : 'в «') + g.topic.title + '»' : 'в общую тему') + (g.st === 'up' ? ' · ' + g.sent + ' из ' + g.items.length : g.st === 'ok' ? ' · готово' : g.st === 'err' ? ' · не всё: ' + g.sent + ' из ' + g.items.length : '');
    const upd = (big) => {
      const j = addJob, pc = j.total ? Math.min(100, ((j.done + j.failed + j.frac) / j.total) * 100) : 0;
      const tail = [j.dup ? 'уже были: ' + j.dup : '', j.failed + j.bad ? 'не вышло: ' + (j.failed + j.bad) : ''].filter(Boolean).join(' · ');
      const what = j.err ? 'Остановлено: ' + j.err : j.active && j.stop ? 'Останавливаю…' : j.active && !j.total ? 'Читаю файлы: ' + j.readN + ' из ' + (j.readN + j.reading)
        : j.active ? (j.done >= j.total && j.cur ? 'Почти готово: ' + j.cur : 'Добавляю ' + Math.min(j.total, j.done + j.failed + 1) + ' из ' + j.total + (j.cur ? ': ' + j.cur : '')) : j.readN ? (j.done ? 'Добавлено: ' + plural(j.done, 'трек', 'трека', 'треков') : 'Ничего нового') : '';
      fill(head, what ? h('div', { class: 'am-w' }, what) : null, tail ? h('div', { class: 'sub' }, tail) : null, j.active ? h('div', { class: 'am-bar' }, bar) : null,
        j.active && j.inbox ? h('div', { class: 'sub' }, 'Закроете плеер — продолжит, когда откроете') : j.active ? h('div', { class: 'sub' }, 'Плеер можно свернуть или слушать дальше, но не закрывать. Закроете — бросьте то же ещё раз: готовое он пропустит') : null);
      bar.style.width = pc + '%'; stop.style.display = j.active && !j.stop ? '' : 'none';
      if (big || rows.length !== j.groups.length) {
        rows = j.groups.map((g) => h('div', { class: 'row', onclick: () => { const a = artistByKey(norm(g.artist)); if (g.sent && !j.active && a) go('artist', { an: a.an }); } },
          h('div', { class: 'cov sm add' }, icon(g.st === 'ok' ? 'check' : g.album ? 'disc' : 'note', 20)), h('div', { class: 'mid' }, h('div', { class: 'tt' }, g.album ? g.artist + ' — ' + g.album : g.artist), h('div', { class: 'ts' }))));
        list.replaceChildren(...rows);
      }
      rows.forEach((r, i) => { const e = r.querySelector('.ts'), s = sub(j.groups[i]); if (e.textContent !== s) e.textContent = s; });
    };
    let seen = false, was = addJob.active;
    const off = onAdd((big) => { if (zone.isConnected) seen = true; else if (seen) { off(); return; } upd(big); if (was !== addJob.active) { was = addJob.active; fwdDraw(); } });
    upd(true);
    return h('div', { class: 'view' }, header('Добавить музыку', 'в группу «Моя музыка»'), head, list, fwd, zone, file, dir,
      h('div', { class: 'pbtns' }, h('button', { class: 'btn pri', onclick: () => file.click() }, 'Выбрать файлы'), pcNow ? h('button', { class: 'btn', onclick: () => dir.click() }, 'Папка') : null, stop),
      h('div', { class: 'sub imp-hint' }, 'Исполнителя, альбом, порядок и обложку берёт из самих файлов, а если там пусто — из имён файлов и папки. Тему — этого исполнителя, а если её нет, заведёт новую или положит туда, где он у вас уже лежит. Что уже есть в группе, второй раз не добавляет.'));
  },

  // Перенос плейлистов из других сервисов (plimport.js): вставить список или открыть файл → найти в каталоге → сохранить
  plimport(args, s) {
    if (s.res) return importResult(s);
    const ta = h('textarea', { class: 'inp imp', rows: '9', placeholder: 'Кино — Группа крови\nСплин — Выхода нет\nRadiohead - Creep\n…', value: s.text || '' });
    const name = h('input', { class: 'inp', type: 'text', placeholder: 'Название плейлиста', value: s.name || '' });
    const prog = h('div', { class: 'sub' });
    const file = h('input', { type: 'file', accept: '.txt,.csv,.tsv,.m3u,.m3u8,text/plain,text/csv', style: 'display:none' });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 5e6) { toast('Файл больше 5 МБ — это не похоже на плейлист'); return; }
      ta.value = await f.text();
      if (!name.value) name.value = f.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').slice(0, 60);
      toast('Файл «' + f.name + '» загружен');
    });
    const run = async (btn) => {
      s.text = ta.value; s.name = name.value.trim();
      const pl = parseList(ta.value);
      if (!pl.items.length) { toast('Не нашёл ни одной строки с треком'); return; }
      if (!C.full) { toast('Каталог ещё загружается — попробуйте через минуту'); return; }
      btn.disabled = true;
      const t0 = performance.now();
      const own = ownerNow();
      const res = await matchAll(pl.items, C.artists.values(), { search: (q) => searchLocal(q).tracks, pref: own ? (t) => t.src === 'g' : null },
        (i, n) => { prog.textContent = 'Ищу в каталоге: ' + i + ' из ' + n; });
      const found = res.filter((x) => x.t).length;
      log('перенос плейлиста: строк ' + pl.items.length + (pl.csv ? ' (CSV)' : '') + ', найдено ' + found + ', не нашлось ' + (res.length - found) + (pl.cut ? ', отброшено сверх ' + IMPORT_MAX + ': ' + pl.cut : '') + ' за ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с');
      s.res = res; s.cut = pl.cut;
      render();
    };
    const btn = h('button', { class: 'btn pri', onclick: () => run(btn) }, 'Найти в каталоге');
    return h('div', { class: 'view' }, header('Перенести плейлист', 'из другого сервиса'),
      h('div', { class: 'sub imp-hint' }, 'Вставьте список — по строке на трек: «Исполнитель — Название». Подойдёт и файл: CSV от сервисов переноса (TuneMyMusic, Soundiiz — умеют выгружать плейлисты Яндекс Музыки; Exportify — Spotify), M3U или текстовый.'),
      ta, name,
      h('div', { class: 'pbtns' }, btn, h('button', { class: 'btn', onclick: () => file.click() }, 'Открыть файл'), file),
      prog);
  },

  salbums() {
    const als = savedAlbums();
    if (!als.length) return h('div', { class: 'view' }, header('Любимые альбомы'), h('div', { class: 'empty' }, 'Здесь пусто. Откройте альбом и нажмите «♥ В любимое» — он появится здесь и попадёт в «Мою волну».'));
    return h('div', { class: 'view' }, header('Любимые альбомы', plural(als.length, 'альбом', 'альбома', 'альбомов') + ' · попадают в «Мою волну»'),
      h('div', { class: 'grid' }, als.map(albumTile)));
  },

  // Подписки: лента новых альбомов и треков артистов, на которых подписаны
  follows() {
    const feed = followFeed(150);
    const nNew = feed.filter((x) => x.isNew).length;
    const arts = lib.follows.map((f) => artistByKey(f.an)).filter(Boolean);
    const list = followTracks();
    const desc = { type: 'follows', title: 'Новинки подписок' };
    // то, что сейчас на экране, — «увидено»: на главной метка «новое» с них снимется
    if (nNew) setTimeout(() => markFollowsSeen(catalogHi()), 1500);
    if (!arts.length) return h('div', { class: 'view' }, header('Подписки'),
      h('div', { class: 'empty' }, 'Вы ещё ни на кого не подписаны. Откройте артиста и нажмите «Подписаться» — его новые альбомы появятся здесь и на главной.'));
    const fresh = feed.filter((x) => x.isNew), rest = feed.filter((x) => !x.isNew);
    return h('div', { class: 'view' }, header('Подписки', plural(arts.length, 'артист', 'артиста', 'артистов') + (nNew ? ' · новых релизов: ' + nNew : '')),
      playButtons(desc, list),
      section('Артисты', hscroll(arts.map(artistTile))),
      fresh.length ? section('Новое', h('div', { class: 'grid' }, fresh.map((x) => feedTile(x, list)))) : null,
      rest.length ? section(fresh.length ? 'Раньше' : 'Релизы', h('div', { class: 'grid' }, rest.map((x) => feedTile(x, list)))) : null);
  },

  stats(args, s) {
    const per = s.per || 'm';
    const now = new Date();
    const names = { m: MONTHS[now.getMonth()], pm: MONTHS[(now.getMonth() + 11) % 12], y: String(now.getFullYear()), all: 'всё время' };
    const segs = h('div', { class: 'seg' }, [['m', 'Месяц'], ['pm', 'Прошлый'], ['y', 'Год'], ['all', 'Всё время']].map(([k, n]) =>
      h('button', { class: per === k ? 'on' : '', onclick: () => { s.per = k; render(); } }, n)));
    const w = wrapped(per);
    const since = w.since ? new Date(w.since * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '';
    const sub = 'Минуты и счёт считаются' + (since ? ' с ' + since : ' с первого прослушивания') + (w.devs ? ' · вместе с другими вашими устройствами (' + w.devs + ')' : '');
    const histLink = h('div', { class: 'kv lk', onclick: () => go('history') }, 'История прослушиваний ›');
    if (!w.tracks.length) return h('div', { class: 'view' }, header('Итоги'), segs, h('div', { class: 'empty' }, 'За ' + (per === 'all' ? 'всё время' : per === 'y' ? names.y + ' год' : names[per]) + ' пока пусто. Трек считается, когда его слушали дольше 30 секунд.'), histLink);
    const list = w.tracks.slice(0, 50).map((x) => x[0]);
    const desc = { type: 'list', title: 'Мой топ: ' + names[per], list };
    return h('div', { class: 'view' }, header('Итоги', names[per][0].toUpperCase() + names[per].slice(1)), segs,
      h('div', { class: 'stn' },
        per === 'all' && !w.sec ? null : h('div', null, h('b', null, String(Math.round(w.sec / 60))), h('span', null, plural(Math.round(w.sec / 60), 'минута', 'минуты', 'минут').replace(/^\d+ /, ''))),
        h('div', null, h('b', null, String(Math.max(w.plays, per === 'all' ? w.tracks.reduce((a, x) => a + x[1], 0) : 0))), h('span', null, 'прослушиваний')),
        h('div', null, h('b', null, String(w.artists.length)), h('span', null, 'артистов'))),
      w.artists.length ? section('Чаще всего', hscroll(w.artists.slice(0, 10).map(([a, c], i) => rankTile(a, c, i)))) : null,
      section('Топ треков'), playButtons(desc, list), trackList(list, desc, { numbered: true, limit: 50 }),
      h('div', { class: 'note' }, sub), histLink);
  },
  history(args, s) {
    const n = s.n || 150;
    const items = [];
    for (let i = hist.length - 1; i >= 0 && items.length < n; i--) { const t = trackByKey(hist[i]); if (t) items.push([t, histT[i - (hist.length - histT.length)] || 0]); }
    if (!items.length) return h('div', { class: 'view' }, header('История'), h('div', { class: 'empty' }, 'Здесь появится то, что вы слушали дольше 30 секунд.'));
    const day = (ts) => {
      if (!ts) return 'Раньше';
      const d = new Date(ts * 1000), t0 = new Date(); t0.setHours(0, 0, 0, 0);
      const diff = Math.floor((t0 - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
      return diff <= 0 ? 'Сегодня' : diff === 1 ? 'Вчера' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' });
    };
    const list = items.map((x) => x[0]);
    const desc = { type: 'list', title: 'История', list };
    const box = h('div', { class: 'list' });
    let last = null;
    items.forEach(([t, ts]) => {
      const dl = day(ts);
      if (dl !== last) { box.append(h('h2', { class: 'hday' }, dl)); last = dl; }
      const row = trackRow(t, desc);
      if (ts) { const tm = new Date(ts * 1000); row.querySelector('.dur').textContent = String(tm.getHours()).padStart(2, '0') + ':' + String(tm.getMinutes()).padStart(2, '0'); }
      box.append(row);
    });
    const total = hist.length;
    return h('div', { class: 'view' }, header('История', plural(Math.min(total, 1500), 'прослушивание', 'прослушивания', 'прослушиваний') + ' · на этом устройстве'),
      box, items.length < total && n < 1500 ? h('button', { class: 'btn wide', onclick: () => { s.n = n + 150; render(); } }, 'Показать ещё') : null);
  },
  banned() {
    const arts = lib.ban.a.slice().reverse(), trs = lib.ban.t.slice().reverse();
    if (!arts.length && !trs.length) return h('div', { class: 'view' }, header('Не нравится'), h('div', { class: 'empty' }, 'Здесь пусто. Скрытые треки и артисты не попадают в «Мою волну», миксы и радио.'));
    const back = (fn, msg) => (e) => { e.stopPropagation(); fn(); toast(msg); rerender(false); };
    const arow = (x) => { const a = artistByKey(x.an); return h('div', { class: 'row' }, cover(a ? (a.albums[0] || a.tracks.find(hasCover) || null) : null, 'sm round', x.name),
      h('div', { class: 'mid', onclick: () => a && go('artist', { an: x.an }) }, h('div', { class: 'tt' }, x.name), h('div', { class: 'ts' }, 'артист')),
      h('button', { class: 'btn', onclick: back(() => unbanArtist(x.an), x.name + ' — снова в миксах') }, 'Вернуть')); };
    const trow = (k) => { const t = trackByKey(k); return h('div', { class: 'row' }, cover(t, 'sm'),
      h('div', { class: 'mid' }, h('div', { class: 'tt' }, t ? t.t : 'нет в каталоге'), h('div', { class: 'ts' }, t ? artName(t) : '')),
      h('button', { class: 'btn', onclick: back(() => unbanTrack(k), 'Трек вернулся в миксы') }, 'Вернуть')); };
    return h('div', { class: 'view' }, header('Не нравится', 'не попадает в «Мою волну», миксы и радио'),
      arts.length ? section('Артисты', h('div', { class: 'list' }, arts.map(arow))) : null,
      trs.length ? section('Треки', pager(trs, trow)) : null);
  },

  // Дискография списком, как в Spotify: свои альбомы (новые сверху), потом сборники, где он есть
  discog({ an }) {
    const a = artistByKey(an);
    if (!a) return h('div', { class: 'view' }, header('Артист не найден'));
    const row = (al) => listRow(al.title, [al.year, RT_NAME[al.rt || 0], plural(al.tracks.length, 'трек', 'трека', 'треков'), isComp(al) ? al.artist : ''].filter(Boolean).join(' · '), () => go('album', { key: al.key }), null, al);
    return h('div', { class: 'view' }, header(a.name, 'Дискография'),
      ...discog(a).map(([name, l]) => section(name, pager(l, row))));
  },

  album({ key }) {
    const a = C.albums.get(key);
    if (!a) return h('div', { class: 'view' }, header('Альбом не найден'));
    try { albumReport(a); } catch (e) {}
    const desc = { type: 'album', id: key, title: a.title };
    return h('div', { class: 'view alb' },
      h('div', { class: 'hero-a' }, bigCover(cover(a, 'xl'), a), h('h1', null, a.title),
        artistByKey(a.ark) ? h('div', { class: 'sub link', onclick: () => go('artist', { an: a.ark }) }, a.artist) : h('div', { class: 'sub' }, a.artist),
        h('div', { class: 'sub' }, [a.year, RT_NAME[a.rt || 0], lenInfo(a.tracks), ...a.genres.map((g) => '#' + g)].filter(Boolean).join(' · '))),
      playButtons(desc, a.tracks, { info: false, extra: [albumLikeBtn(a), ibtn('share', () => share('al', key, a.artist + ' — «' + a.title + '»' + (a.year ? ' (' + a.year + ')' : '')), 'dim', 24, 'Поделиться')] }),
      pcNow && a.tracks.length > 1 ? h('button', { class: 'ev-go', title: 'Клавиша V', onclick: () => openEve(a) }, icon('vinyl', 26), h('span', null, h('b', null, 'Вечер с альбомом'), h('small', null, 'Пластинка, стороны и история'))) : null,
      trackList(a.tracks, desc, { numbered: true }));
  },

  // плейлист, которым поделились: послушать или сохранить к себе
  shpl({ name, keys }) {
    const list = keys.map((k) => trackByKey(k)).filter(Boolean);
    const desc = { type: 'list', title: name, list };
    const mine = lib.playlists.find((p) => p.name === name && p.tracks.length === list.length && p.tracks.every((k, i) => k === list[i].key));
    return h('div', { class: 'view' }, header(name, 'Вам прислали плейлист · ' + plural(list.length, 'трек', 'трека', 'треков') + (list.length < keys.length ? ' (ещё ' + (keys.length - list.length) + ' нет в каталоге)' : '')),
      h('div', { class: 'hero-a' }, mosaic(list, 'xl', name)),
      playButtons(desc, list),
      h('div', { class: 'fbtns l' }, mine ? h('button', { class: 'btn', onclick: () => go('coll', { type: 'playlist', id: mine.id, title: mine.name }) }, '✓ Уже в медиатеке') :
        h('button', { class: 'btn', onclick: () => { const p = newPlaylist(name); p.tracks = list.map((t) => t.key); saveLib(); haptic('medium'); toast('Сохранено в медиатеку'); rerender(false); } }, icon('plus', 18), 'Сохранить к себе')),
      trackList(list, desc, { numbered: true }));
  },

  coll(desc) {
    let list = [], extra = null, onMore = null;
    if (desc.type === 'likes') list = likedTracks();
    else if (desc.type === 'offline') list = ctxList(desc);
    else if (desc.type === 'topic') {
      const x = C.topics.find((z) => String(z.id) === String(desc.id)); list = x ? x.tracks : [];
      if (list.length) extra = ibtn('share', () => shareList(desc.title || (x && x.title) || 'Плейлист', list.map((t) => t.key)), '', 24, 'Поделиться');
    }
    else if (desc.type === 'weekly') {
      list = weekly() || [];
      return h('div', { class: 'view' }, header(desc.title, 'Новое для вас: похожие артисты, которых вы ещё не слушали. Обновляется каждый понедельник.'), playButtons(desc, list),
        trackList(list, desc, { numbered: true, empty: 'Пока не из чего собрать — послушайте несколько артистов до конца или поставьте ♥.' }));
    }
    else if (desc.type === 'playlist') {
      const p = lib.playlists.find((z) => z.id === desc.id);
      if (!p) return h('div', { class: 'view' }, header('Плейлист удалён'));
      desc.title = p.name;
      list = p.tracks.map((k) => trackByKey(k)).filter(Boolean);
      extra = ibtn('more', () => playlistMenu(p), '', 26, 'Меню плейлиста');
      onMore = (t, d) => trackMenu(t, d, p);
    }
    const reorder = desc.type === 'playlist' && list.length > 1 ? (from, to) => {
      const p = lib.playlists.find((z) => z.id === desc.id);
      if (!p) return;
      const keys = list.map((t) => t.key);
      keys.splice(to, 0, keys.splice(from, 1)[0]);
      p.tracks = keys.concat(p.tracks.filter((k) => !keys.includes(k)));
      saveLib(); rerender(false);
    } : null;
    const pl = desc.type === 'playlist' ? lib.playlists.find((z) => z.id === desc.id) : null;
    const hero = pl ? h('div', { class: 'hero-a pl-hero' }, h('div', { class: 'pl-cv', onclick: () => pickCover(pl) }, plCover(pl, 'xl'), h('span', { class: 'pl-cvb' }, pl.cv ? 'Сменить' : 'Обложка'))) : null;
    return h('div', { class: 'view' }, header(desc.title, null, extra), hero, playButtons(desc, list),
      trackList(list, desc, { onMore, reorder, limit: reorder ? 1000 : undefined, empty: desc.type === 'playlist' ? 'Добавляйте треки через ⋯ → «В плейлист»' : 'Пусто' }));
  },

  filter() {
    const f = Object.assign({ src: 'all', genres: [], dec: [], fresh: false }, store.json(ukey('flt'), {}));
    if (f.src === 'g' && !ownerNow()) f.src = 'all'; // группа — музыка владельца, у родственника такого выбора нет
    let list = [], gq = '', showAll = false;
    const countEl = h('div', { class: 'sub flt-count' });
    const body = h('div');
    const tog = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };
    const chip = (label, on, fn) => h('button', { class: 'chip' + (on ? ' on' : ''), onclick: () => { haptic('light'); fn(); upd(); } }, label);
    const descOf = () => ({ type: 'filter', id: JSON.stringify(f), title: filterTitle(f) });
    let tmr = 0;
    const upd = () => {
      store.setJson(ukey('flt'), f);
      draw();
      countEl.textContent = 'Считаю…';
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        list = filterTracks(f);
        countEl.textContent = list.length ? 'Подходит: ' + plural(list.length, 'трек', 'трека', 'треков') + ' · ' + fmtDur(list.reduce((s, t) => s + t.d, 0)) : 'Ничего не подходит — ослабьте фильтр';
      }, 60);
    };
    // разделы строятся один раз, перерисовываются только кнопки — чтобы поле поиска жанра не теряло фокус
    const srcBox = h('div', { class: 'chips wrap' });
    const gBox = h('div', { class: 'chips wrap' });
    const gHead = h('h2');
    const gMore = h('div');
    const decBox = h('div', { class: 'chips wrap' });
    const moreBox = h('div', { class: 'chips wrap' });
    const gIn = h('input', { class: 'inp', placeholder: 'Найти жанр…', oninput: (e) => { gq = e.target.value; draw(); } });
    const draw = () => {
      fill(srcBox, (ownerNow() ? [['all', 'Всё'], ['g', 'Моя музыка'], ['c', 'Каналы']] : [['all', 'Всё'], ['c', 'Каналы']]).map(([k, n]) => chip(n, f.src === k, () => { f.src = k; })));
      const all = [...C.genres.entries()].sort((x, y) => y[1].albums.length - x[1].albums.length);
      const q = norm(gq);
      let gl = q ? all.filter(([, g]) => norm(g.name).includes(q)) : all;
      gl = gl.slice(0, showAll || q ? 300 : 40);
      for (const k of f.genres) if (!gl.some((x) => x[0] === k) && C.genres.has(k)) gl.unshift([k, C.genres.get(k)]);
      gHead.textContent = 'Жанры' + (f.genres.length ? ' · выбрано ' + f.genres.length : '');
      fill(gBox, gl.length ? gl.map(([k, g]) => chip('#' + g.name, f.genres.includes(k), () => tog(f.genres, k))) : h('div', { class: 'sub' }, C.genres.size ? 'Такого жанра нет' : 'Жанры появятся, когда загрузится каталог канала'));
      fill(gMore,
        !q && !showAll && all.length > 40 ? h('button', { class: 'btn', onclick: () => { showAll = true; draw(); } }, 'Все жанры (' + all.length + ')') : null,
        f.genres.length ? h('button', { class: 'btn', onclick: () => { f.genres = []; upd(); } }, 'Сбросить жанры') : null);
      fill(decBox, [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((d) => chip((d >= 2000 ? d : d % 100) + '-е', f.dec.includes(d), () => tog(f.dec, d))));
      fill(moreBox, chip('Только непрослушанное', f.fresh, () => { f.fresh = !f.fresh; }));
    };
    fill(body,
      section('Откуда', srcBox),
      h('section', null, gHead, h('div', { class: 'sub' }, 'Любой из выбранных. У «Моей музыки» жанр берётся по исполнителю.'), gIn, gBox, gMore),
      section('Десятилетие', h('div', { class: 'sub' }, 'Год есть только у альбомов канала.'), decBox),
      section('Ещё', moreBox));
    const go2 = () => {
      if (!list.length) { toast('Ничего не подходит'); return; }
      haptic('medium');
      playContext(descOf(), null, { shuffle: true });
      toast('Случайно: ' + filterTitle(f));
    };
    const savePl = async () => {
      if (!list.length) { toast('Ничего не подходит'); return; }
      const name = await prompt('Сохранить как плейлист', 'До 300 случайных треков из подходящих', filterTitle(f));
      if (!name) return;
      const pool = list.slice();
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const pl = newPlaylist(name);
      pl.tracks = pool.slice(0, 300).map((t) => t.key);
      saveLib();
      toast('Плейлист «' + name + '»: ' + plural(pl.tracks.length, 'трек', 'трека', 'треков'));
    };
    upd();
    return h('div', { class: 'view' }, header('Фильтр', 'выберите и нажмите «Случайно»'),
      h('div', { class: 'flt-bar' },
        h('button', { class: 'btn pri', onclick: go2 }, icon('shuffle', 20), 'Случайно'),
        h('button', { class: 'btn', onclick: savePl }, 'В плейлист'),
        countEl),
      body);
  },

  genre({ id }) {
    const g = C.genres.get(id);
    if (!g) return h('div', { class: 'view' }, header('Жанр'));
    const desc = { type: 'genre', id, title: '#' + g.name };
    const list = g.albums.flatMap((a) => a.tracks);
    return h('div', { class: 'view' }, header('#' + g.name, plural(g.albums.length, 'альбом', 'альбома', 'альбомов')), playButtons(desc, list),
      h('div', { class: 'grid' }, g.albums.slice(0, 120).map(albumTile)));
  },

  settings() {
    const st = indexStats();
    const thr = h('input', { class: 'inp small', type: 'number', min: 1, max: 32, value: store.get('threads') || '12', onchange: (e) => store.set('threads', String(e.target.value)) });
    const pre = h('input', { type: 'checkbox', onchange: (e) => store.set('prefetch', e.target.checked ? '1' : '0') });
    pre.checked = store.get('prefetch') !== '0';
    const quick = h('input', { type: 'checkbox', onchange: (e) => store.set('quick', e.target.checked ? '1' : '0') });
    const eco = h('input', { type: 'checkbox', onchange: (e) => store.set('pace', e.target.checked ? '1' : '0') });
    eco.checked = store.get('pace') !== '0';
    quick.checked = store.get('quick') !== '0';
    const aheadSel = h('select', { class: 'inp small', onchange: (e) => store.set('ahead', e.target.value) }, ['1', '2', '3', '4', '5'].map((v) => h('option', { value: v }, v)));
    aheadSel.value = store.get('ahead') || '2';
    const fsBox = h('input', { type: 'checkbox', onchange: (e) => {
      store.set('fullscreen', e.target.checked ? '1' : '0');
      try { if (e.target.checked) tg.requestFullscreen(); else tg.exitFullscreen(); } catch (err) { log('экран: ' + err.message); }
    } });
    fsBox.checked = fsOn();
    const logEl = h('pre', { class: 'log' });
    attachLog(logEl);
    // у родственников технические настройки и лог — под «Дополнительно», чтобы не пугать
    const own = ownerNow();
    const rebuildBtn = h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Пересобрать индекс с нуля? Канал будет индексироваться заново.')) { await resetIndex(); sync(); } } }, 'Пересобрать индекс');
    const loadSec = section('Загрузка',
      h('label', { class: 'kv' }, 'Потоков загрузки ', thr),
      h('label', { class: 'kv' }, pre, ' Предзагружать следующий трек'),
      h('label', { class: 'kv' }, quick, ' Быстрый старт (играть, пока докачивается)'),
      h('label', { class: 'kv' }, eco, ' Экономная загрузка', h('div', { class: 'sub' }, 'Запас следующих песен качается ровным темпом — у Telegram остаётся скорость на песню, которую включили. Без Premium он иначе заставляет ждать 9–16 с.')),
      h('label', { class: 'kv' }, 'Треков в запасе ', aheadSel, h('div', { class: 'sub' }, 'Скачаны заранее — музыка не прервётся в тоннеле. 1 трек ≈ 30 МБ памяти.')));
    const rl = h('input', { type: 'checkbox', onchange: (e) => store.set('rlog', e.target.checked ? '1' : '0') });
    rl.checked = remoteLogOn();
    const logSec = section('Лог', logEl,
      h('label', { class: 'kv' }, rl, own ? ' Сохранять мой лог в «Логи семьи»' : ' Отправлять лог владельцу', h('div', { class: 'sub' }, 'Чтобы можно было понять, что пошло не так. Хранится 14 дней в закрытом канале плеера.')),
      h('div', { class: 'pbtns' },
        own ? h('button', { class: 'btn pri', onclick: () => familyLogs() }, 'Логи семьи') : null,
        h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(logText()); toast('Лог скопирован'); } catch (e) { toast('Не удалось скопировать'); } } }, 'Копировать лог'),
        h('button', { class: 'btn', onclick: () => { try { waveProbe(); toast('Проба волны — в логе'); } catch (e) { toast('Ошибка: ' + e.message); } } }, 'Проба волны'),
        h('button', { class: 'btn', onclick: (e) => speedCheck(e.currentTarget, false) }, 'Проверить скорость'),
        h('button', { class: 'btn', onclick: (e) => speedCheck(e.currentTarget, true) }, 'Проверить экономный режим'),
        own ? h('button', { class: 'btn', onclick: () => { try { artistReport(); toast('Отчёт об артистах — в логе'); } catch (e) { toast('Ошибка: ' + e.message); } } }, 'Отчёт об артистах') : null,
        h('button', { class: 'btn', onclick: async () => { if (await confirmBox(own ? 'Выйти из аккаунта твинка? Нужно будет войти заново.' : 'Выйти? Чтобы вернуться, понадобится код от владельца.')) { backend.logout(); location.reload(); } } }, 'Выйти')));
    return h('div', { class: 'view' }, header('Настройки'),
      section('Каталог',
        h('div', { class: 'kv' }, 'Группа: ' + plural(st.g, 'трек', 'трека', 'треков')),
        catalogBuilt()
          ? h('div', { class: 'kv' }, 'Канал: ' + plural(st.c, 'трек', 'трека', 'треков') + ' — весь канал (каталог от ' + new Date(catalogBuilt() * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + ', новое добирается само)')
          : h('div', { class: 'kv' }, 'Канал: ' + plural(st.c, 'трек', 'трека', 'треков') + ' из свежих ' + st.cSeen + ' постов' + (st.cTotal ? ' (всего в канале ~' + st.cTotal + ')' : '') + (st.cDone ? '' : ' — индексируется')),
        st.m ? h('div', { class: 'kv' }, 'MusicBox: ' + plural(st.m, 'трек', 'трека', 'треков') + ' — весь канал') : null,
        st.a ? h('div', { class: 'kv' }, 'Архивы из чата: ' + plural(st.aNew, 'трек', 'трека', 'треков') + ', которых нет в каналах') : null,
        st.h ? h('div', { class: 'kv' }, 'Чат канала: ' + plural(st.hNew, 'трек', 'трека', 'треков') + ', которых нет в каналах — только lossless') : null,
        catalogBuilt() ? null : h('div', { class: 'kv sub' }, 'Старые посты канала ищутся через поиск Telegram. Весь канал появится, когда индексатор соберёт каталог.'),
        h('div', { class: 'kv' }, 'Артистов: ' + st.artists + ', альбомов: ' + st.albums),
        own ? rebuildBtn : null),
      own ? loadSec : null,
      soundSection(),
      pcNow ? keysSection() : null,
      noNetSection(),
      offlineSection(),
      section('Экран',
        tg && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0') ? h('label', { class: 'kv' }, fsBox, ' На весь экран') : null,
        tg ? h('label', { class: 'kv' }, themeBox(), ' Цвета как в Telegram (иначе — чёрная тема)') : null,
        glassBox()),
      section('Моя волна', h('div', { class: 'kv lk', onclick: () => go('onboard') }, (lib.follows.length ? 'Ваши исполнители: ' + lib.follows.length : 'Исполнители не выбраны') + ' — выбрать заново ›')),
      section('Не нравится', h('div', { class: 'kv lk', onclick: () => go('banned') }, lib.ban.t.length || lib.ban.a.length
        ? plural(lib.ban.t.length, 'трек', 'трека', 'треков') + ', ' + plural(lib.ban.a.length, 'артист', 'артиста', 'артистов') + ' — посмотреть и вернуть ›'
        : 'Пока ничего. В меню трека «🚫 Не нравится» — он и не попадётся в миксах и радио.')),
      familySection(),
      own ? indexerSection() : null,
      own ? logSec : h('details', { class: 'more' }, h('summary', null, 'Дополнительно'), loadSec, h('div', { class: 'pbtns' }, rebuildBtn), logSec),
      h('div', { class: 'note' }, 'версия ' + (window.APP_VER || '?')));
  },
};

// ---------- звук ----------
function soundSection() {
  const ap = h('input', { type: 'checkbox', onchange: (e) => store.set(ukey('autoplay'), e.target.checked ? '1' : '0') });
  ap.checked = autoplayOn();
  const lv = h('input', { type: 'checkbox', onchange: (e) => { store.set('level2', e.target.checked ? '1' : '0'); toast(e.target.checked ? 'Включено — со следующего трека' : 'Выключено — со следующего трека'); } });
  lv.checked = levelOn();
  const cl = h('input', { type: 'checkbox', onchange: (e) => carLyrSet(e.target.checked) });
  cl.checked = carLyrOn();
  const sm = h('input', { type: 'checkbox', onchange: (e) => { store.set('seam', e.target.checked ? '1' : '0'); toast(e.target.checked ? 'Включено — со следующего трека' : 'Выключено — со следующего трека'); } });
  sm.checked = seamOn();
  return section('Звук',
    canSeam() ? h('label', { class: 'kv' }, sm, ' Без пауз между песнями') : null,
    h('label', { class: 'kv' }, lv, ' Все треки одной громкости'),
    h('div', { class: 'kv', style: { color: 'var(--mut)', fontSize: '13px' } }, 'Тихие записи становятся громче, громкие — тише. Громкость меряется по всему треку и запоминается.'),
    h('label', { class: 'kv' }, ap, ' Продолжать радио, когда альбом или плейлист закончился'),
    h('label', { class: 'kv' }, cl, ' Текст песни на экране блокировки и в CarPlay'),
    h('div', { class: 'kv', style: { color: 'var(--mut)', fontSize: '13px' } }, 'Под названием трека бежит строчка, которая сейчас звучит. Если слов нет — показывается исполнитель.'));
}

// ---------- клавиши (компьютер) ----------
function keysSection() {
  const K = [['Пробел', 'играть и пауза'], ['← →', 'перемотка на 10 секунд'], ['Shift + ← →', 'предыдущая и следующая песня'], ['↑ ↓', 'громкость'], ['M', 'без звука'], ['L', 'в любимое'],
    ['Ctrl + F  или  /', 'поиск'], ['Alt + ←  или боковая кнопка мыши', 'назад'], ['F', 'живая сцена'], ['V', 'вечер с альбомом'], ['W', 'виджет поверх окон'], ['Правая кнопка на песне', 'меню песни']];
  return section('Клавиши', h('div', { class: 'keys' }, K.flatMap(([k, t]) => [h('b', null, k), h('span', null, t)])));
}

// ---------- без интернета ----------
function noNetSection() {
  const st = offStats();
  return section('Без интернета',
    h('div', { class: 'kv' }, st.pn ? 'Скачано в дорогу: ' + plural(st.pn, 'трек', 'трека', 'треков') : 'В дорогу пока ничего не скачано'),
    h('div', { class: 'pbtns' }, h('button', { class: 'btn' + (tg ? '' : ' pri'), onclick: (e) => dlWave(e.currentTarget) }, 'Скачать ' + WAVE_DL + ' песен волны'),
      !tg && (canInstall() || (pcNow && !isStandalone())) ? h('button', { class: 'btn', onclick: () => pcInstall() }, 'Установить приложение') : null),
    tg ? [h('div', { class: 'sub' }, 'Сам Telegram без интернета плеер не открывает: адрес он каждый раз спрашивает у своего сервера. Vinyl можно поставить отдельным приложением на экран «Домой» — оно откроется и в самолёте. Лайки и плейлисты будут общие, а музыку в дорогу скачайте уже в нём: память у него своя.'),
      h('div', { class: 'pbtns' }, h('button', { class: 'btn pri', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; toast('Готовлю код…');
        try {
          const code = await backend.appLink(await personTag(), ownerNow(), () => prompt('Облачный пароль твинка', 'Нужен один раз, чтобы создать вход для приложения. Приложение его не сохраняет.', '', true));
          enableLibSync(backend).catch((er) => log('сверка лайков: ' + er.message));
          showApp(code);
        } catch (er) { log('приложение: ' + (er.errorMessage || er.message)); toast('Не вышло: ' + (er.errorMessage || er.message)); }
        b.disabled = false;
      } }, 'Поставить приложение'))]
      : h('div', { class: 'sub' }, (APP ? 'Лайки и плейлисты — общие с плеером в Telegram: сверяются, когда есть сеть. ' : '') + 'Скачать можно и альбом, и плейлист, и «Любимое» — кнопкой со стрелкой на их страницах.'));
}
function showApp(code) {
  const url = appUrl(code), ios = isIOS || (tg && tg.platform === 'ios');
  const copy = async (v, what) => { if (await copyText(v)) toast(what + ' — в буфере'); else prompt(what, 'Скопируйте вручную', v); };
  const li = (n, t) => h('div', { class: 'ist' }, h('b', null, n), h('span', null, t));
  $('modal').replaceChildren(h('div', { class: 'md' }, h('h2', null, 'Vinyl на экран «Домой»'),
    ios ? [li('1', 'Скопируйте ссылку, откройте Safari и вставьте её в адресную строку.'),
      li('2', '«Поделиться» (квадрат со стрелкой, бывает под «⋯») → «На экран „Домой“» → «Добавить».'),
      li('3', 'Откройте Vinyl с экрана «Домой». Если попросит — введите код:')]
      : [li('1', 'Откройте ссылку в браузере (Chrome, Edge).'), li('2', 'Нажмите «Установить» на главной Vinyl.'), li('3', 'Если попросит код — вот он:')],
    h('div', { class: 'invcode' }, prettyCode(code)),
    h('div', { class: 'sub' }, 'Этот код — только ваш: по нему открываются ваши лайки и плейлисты. Родным его не давайте — каждый берёт свой в своём плеере: ⚙ → «Без интернета». Действует сутки.'),
    h('div', { class: 'opts' },
      h('button', { class: 'btn wide pri', onclick: () => copy(url, 'Ссылка') }, 'Скопировать ссылку'),
      ios ? null : h('button', { class: 'btn wide', onclick: () => { if (tg && tg.openLink) tg.openLink(url); else window.open(url, '_blank'); } }, 'Открыть в браузере'),
      h('button', { class: 'btn wide', onclick: () => copy(prettyCode(code), 'Код') }, 'Скопировать код'),
      h('button', { class: 'btn wide', onclick: () => $('modal').classList.remove('open') }, 'Готово'))));
  $('modal').classList.add('open');
}

// ---------- память телефона ----------
function offlineSection() {
  const info = h('div');
  const lim = h('select', { class: 'inp', style: { width: 'auto' }, onchange: (e) => { store.set('cacheMB', e.target.value); toast('Сохранено'); } },
    [['0', 'не хранить'], ['500', '500 МБ'], ['1000', '1 ГБ'], ['2000', '2 ГБ'], ['5000', '5 ГБ'], ['10000', '10 ГБ']].concat(pcNow || limitMB() > 10000 ? [['20000', '20 ГБ'], ['50000', '50 ГБ'], ['100000', '100 ГБ']] : []).map(([v, n]) => h('option', { value: v }, n)));
  lim.value = String(limitMB());
  let seen = false;
  const upd = () => {
    if (info.isConnected) seen = true; else if (seen) return false;
    const st = offStats();
    fill(info,
      h('div', { class: 'kv' }, 'Музыка: ' + plural(st.n, 'трек', 'трека', 'треков') + ', ' + fmtMB(st.size) + ' из ' + fmtMB(limitMB() * 1048576) + (st.pn ? ' (скачано кнопкой: ' + st.pn + ')' : '')),
      job.active ? h('div', { class: 'kv' }, 'Скачиваю: ' + job.done + ' из ' + job.total + (job.failed ? ', ошибок ' + job.failed : '') + ' ',
        h('button', { class: 'btn', onclick: () => cancelJob() }, 'Стоп')) : null);
    return true;
  };
  const un = onOffline(() => { if (!upd()) un(); });
  upd();
  const cv = covStats();
  const total = h('div', { class: 'kv' });
  try { navigator.storage.estimate().then((e) => fill(total, 'Всего плеер занимает ~' + fmtMB(e.usage || 0))); } catch (e) {}
  return section(pcNow ? 'Память компьютера' : 'Память телефона', info,
    h('div', { class: 'kv' }, 'Обложки: ' + fmtMB(cv.size) + ' (не больше 100 МБ, давние удаляются сами)'),
    catalogBytes() ? h('div', { class: 'kv' }, 'Каталог канала: ' + fmtMB(catalogBytes())) : null,
    total,
    h('label', { class: 'kv' }, 'Музыка — не больше: ', lim),
    h('div', { class: 'sub' }, 'В этот лимит входит всё: и прослушанное, и скачанное кнопкой «Скачать». Прослушанное удаляется само, начиная с давнего, когда место кончается. Скачанное кнопкой само не удаляется — если не влезает, плеер предложит поднять лимит.'),
    h('div', { class: 'pbtns' },
      h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Удалить обложки из памяти? Они скачаются заново, когда понадобятся.')) { await clearCovers(); toast('Обложки удалены'); } } }, 'Очистить обложки'),
      h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Очистить кеш прослушанного? Скачанное кнопкой останется.')) { await clearOffline(false); toast('Очищено'); } } }, 'Очистить кеш'),
      h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Удалить всё, включая скачанные альбомы?')) { await clearOffline(true); toast('Удалено'); } } }, 'Удалить всё')));
}

function themeBox() {
  const b = h('input', { type: 'checkbox' });
  b.checked = store.get('theme') === 'tg';
  b.addEventListener('change', () => { store.set('theme', b.checked ? 'tg' : 'dark'); location.reload(); });
  return b;
}
// ---------- семья ----------
const BOT = 'vinyl_tg_bot';
// ---------- индексатор всего канала (только владелец) ----------
function indexerSection() {
  const st = h('div', { class: 'sub' }, 'Проверяю…');
  backend.indexerStatus().then((x) => fill(st, [x ? 'Индексатор подключён, последний раз работал ' + new Date(x.active * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : 'Индексатор ещё не подключён.'])).catch(() => fill(st, ['']));
  return section('Весь канал',
    h('div', { class: 'sub' }, 'Каталог всего канала собирает компьютер и кладёт его в закрытый канал твинка «Vinyl · каталог». Для этого нужен ключ: нажмите кнопку, скопируйте ключ и вставьте его в файл keys.txt на компьютере в строку TG_INDEXER=. Новый ключ отключает старый.'),
    st,
    h('div', { class: 'pbtns' }, h('button', { class: 'btn', onclick: async () => {
      if (!(await confirmBox('Сделать новый ключ для индексатора? Старый перестанет работать.'))) return;
      toast('Создаю ключ…');
      try {
        showKey(await backend.indexerKey());
      } catch (e) { toast('Не вышло: ' + (e.errorMessage || e.message)); }
    } }, 'Ключ для индексатора')));
}

// Ключ показываем в окне с кнопкой: на iPhone копировать можно только прямо по нажатию
function copyText(v) {
  try { if (navigator.clipboard) return navigator.clipboard.writeText(v).then(() => true, () => copyOld(v)); } catch (e) {}
  return Promise.resolve(copyOld(v));
}
function copyOld(v) {
  const ta = h('textarea', { readonly: '' });
  ta.value = v; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, v.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove();
  return ok;
}
function showKey(code) {
  const box = h('textarea', { class: 'keybox', readonly: '', rows: '4' });
  box.value = code;
  $('modal').replaceChildren(h('div', { class: 'md' }, h('h2', null, 'Ключ для индексатора'),
    h('div', { class: 'sub' }, '1. Скопируйте ключ. 2. На компьютере откройте keys.txt и вставьте его после TG_INDEXER=. Никому его не отправляйте.'),
    box,
    h('div', { class: 'opts' },
      h('button', { class: 'btn wide pri', onclick: async () => {
        if (await copyText(code)) toast('Ключ скопирован'); else { box.focus(); box.select(); toast('Выделил — нажмите «Скопировать»'); }
      } }, 'Скопировать ключ'),
      h('button', { class: 'btn wide', onclick: () => $('modal').classList.remove('open') }, 'Готово'))));
  $('modal').classList.add('open');
}

// Проверка скорости Telegram (30 с): результат — в тост и в лог, лог сразу уходит владельцу
let speedBusy = false;
// Экономный режим: 3 минуты ровным темпом, как плеер качает запас (~67 МБ — больше порции Telegram в ~40 МБ).
// Без просьб подождать — экономный темп Telegram устраивает
async function speedCheck(btn, eco) {
  if (speedBusy) return;
  const t = current();
  if (!t || !t.src) { toast('Сначала включите любую песню — на ней и проверим'); return; }
  const secs = eco ? 180 : 30, label = btn.textContent, rate = eco ? 384 * 1024 : 0;
  speedBusy = true; btn.disabled = true; btn.textContent = 'Проверяю… ' + (eco ? '3 мин' : '30 с');
  const name = eco ? 'проверка экономного режима' : 'проверка скорости';
  log(name + ': начало' + (eco ? ' (' + Math.round(rate / 1024) + ' КБ/с, 3 мин)' : '') + ' (сеть: ' + ((navigator.connection && navigator.connection.type) || 'неизвестно') + ')');
  try {
    const r = await backend.speedTest(t.src, t.id, secs, 8, rate);
    const sp = r.mb / r.secs;
    const line = name + ': ' + r.mb.toFixed(1) + ' МБ за ' + r.secs.toFixed(1) + ' с = ' + sp.toFixed(2) + ' МБ/с' + (eco ? '' : ' (одна песня ≈ ' + Math.round(30 / Math.max(sp, 0.01)) + ' с)') + ', первый кусок через ' + (r.first == null ? '—' : r.first.toFixed(1) + ' с') +
      ', потоков ' + r.threads + '; Telegram просил подождать: ' + r.floods + ' раз' + (r.floods ? ' (из них «без Premium»: ' + r.prem + '), в сумме ' + r.wait + ' с, первый раз — после ' + (r.floodAt ? r.floodAt.mb.toFixed(1) + ' МБ, на ' + r.floodAt.s.toFixed(0) + ' с' : '?') : '') + (r.err ? '; ошибка: ' + r.err : '');
    log(line);
    toast(sp.toFixed(1) + ' МБ/с' + (r.floods ? ', Telegram просил подождать ' + r.floods + ' раз' : ', без ожиданий'));
  } catch (e) { log(name + ': ошибка ' + (e.errorMessage || e.message)); toast('Не вышло: ' + (e.errorMessage || e.message)); }
  finally { speedBusy = false; btn.disabled = false; btn.textContent = label; flushNow().catch(() => {}); }
}

// Логи семьи: запуски плееров всех родственников, новые сверху; ⚠ — был сбой или обрыв
async function familyLogs() {
  const md = h('div', { class: 'md' }, h('h2', null, 'Логи семьи'), h('div', { class: 'sub' }, 'Загружаю…'));
  const close = h('button', { class: 'btn wide', onclick: () => $('modal').classList.remove('open') }, 'Закрыть');
  $('modal').replaceChildren(md); $('modal').classList.add('open');
  let runs;
  try { await flushNow(); runs = groupLogs(await backend.logRead(400)); }
  catch (e) { md.replaceChildren(h('h2', null, 'Логи семьи'), h('div', { class: 'sub' }, 'Не загрузились: ' + (e.errorMessage || e.message)), close); return; }
  const when = (t) => new Date(t * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const list = () => md.replaceChildren(h('h2', null, 'Логи семьи'),
    h('div', { class: 'sub' }, runs.length ? 'Запуски плеера за 14 дней. ⚠ — был сбой или плеер оборвался.' : 'Пока пусто: логи появятся, когда родственники откроют новую версию плеера.'),
    h('div', { class: 'list loglist' }, runs.map((r) => h('div', { class: 'row', onclick: () => one(r) },
      h('div', { class: 'mid' }, h('div', { class: 'tt' }, (r.warn ? '⚠ ' : '') + r.who + (r.cut ? ' — оборвавшийся запуск' : '')),
        h('div', { class: 'ts' }, when(r.from) + (r.to - r.from > 60 ? ' – ' + when(r.to) : '') + ' · ' + r.plat + ' · v' + r.ver))))),
    close);
  const one = (r) => {
    const pre = h('pre', { class: 'log' }, r.text);
    const all = r.who + ' · v' + r.ver + ' · ' + r.plat + ' · ' + when(r.from) + '\n' + r.text;
    md.replaceChildren(h('h2', null, (r.warn ? '⚠ ' : '') + r.who), h('div', { class: 'sub' }, when(r.from) + ' · v' + r.ver), pre,
      h('div', { class: 'opts' },
        h('button', { class: 'btn wide pri', onclick: async () => { toast((await copyText(all)) ? 'Лог скопирован' : 'Не удалось скопировать'); } }, 'Скопировать'),
        h('button', { class: 'btn wide', onclick: list }, 'Назад')));
    pre.scrollTop = pre.scrollHeight;
  };
  list();
}

function familySection() {
  const listEl = h('div', { class: 'list' });
  const refresh = async () => {
    try {
      const fam = await backend.familyList();
      const when = (t) => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      // два входа с одним именем: показываем, когда и откуда каждый создан — чтобы понять, какой лишний
      const twin = (f) => fam.filter((x) => x.name === f.name).length > 1;
      fill(listEl, fam.length ? fam.map((f) => h('div', { class: 'row' },
        h('div', { class: 'mid' }, h('div', { class: 'tt' }, f.name + (f.current ? ' (это устройство)' : '')),
          h('div', { class: 'ts' }, 'был(а) ' + when(f.active) + (twin(f) ? ' · вход создан ' + when(f.created) + (f.where ? ' · ' + f.where : '') : ''))),
        f.current ? null : h('button', { class: 'btn', onclick: async (e) => {
          e.stopPropagation();
          if (!(await confirmBox('Отключить «' + f.name + '»? Музыка у него перестанет работать, пока не дадите ему код снова.'))) return;
          try { await backend.familyRevoke(f.hash); toast('Отключено'); } catch (er) { toast('Не вышло: ' + (er.errorMessage || er.message)); }
          refresh();
        } }, 'Отключить'))) : [h('div', { class: 'sub' }, 'Пока никого')]);
    } catch (e) { fill(listEl, [h('div', { class: 'sub' }, 'Список не загрузился: ' + (e.errorMessage || e.message))]); }
  };
  const owner = ownerNow();
  if (owner) refresh();
  return section('Семья',
    h('div', { class: 'kv' }, 'Вы: ' + (UNAME || 'неизвестно') + '. Лайки, плейлисты, история и подборки — только ваши.'),
    owner ? [
      h('div', { class: 'sub' }, 'Один код на всю семью: дайте его кому хотите. Человек открывает @' + BOT + ', жмёт «Плеер», вводит код — вам приходит запрос. Нажмёте «Пустить» — человек слушает, со своими лайками и плейлистами. Каждый появится ниже под своим именем, отключить можно любого.'),
      h('div', { class: 'pbtns' },
        h('button', { class: 'btn pri', onclick: async () => {
          toast('Готовлю код…');
          try {
            const r = await backend.familyInvite(() => prompt('Облачный пароль твинка', 'На твинке ещё включён облачный пароль. Лучше отключите его (Telegram твинка → Настройки → Конфиденциальность → Облачный пароль), тогда этот вопрос пропадёт. Или введите его — один раз, приложение его не сохраняет.', '', true));
            if (!r.short) throw new Error('код не получился (подробности в логе)');
            showInvite(r.short);
          } catch (e) { toast('Не вышло: ' + (e.errorMessage || e.message)); }
        } }, 'Пригласить'),
        h('button', { class: 'btn', onclick: async () => {
          if (!(await confirmBox('Сменить код? Старый перестанет работать. Кто уже подключён — продолжит слушать.'))) return;
          try { await backend.familyResetLink(); toast('Старый код отключён. Новый — по кнопке «Пригласить»'); } catch (e) { toast('Не вышло: ' + (e.errorMessage || e.message)); }
        } }, 'Сменить код')),
      accessBox(),
      h('div', { class: 'kv', style: { marginTop: '14px', fontWeight: '600' } }, 'Подключённые устройства'), listEl,
    ] : h('div', { class: 'sub' }, 'Музыка идёт из общей базы владельца.'));
}
function showInvite(code) {
  const pc = prettyCode(code);
  const copy = async (v) => {
    try { await navigator.clipboard.writeText(v); toast('Код скопирован'); }
    catch (e) { prompt('Код', 'Скопируйте вручную', v); }
  };
  const text = 'Музыка 🎧 Открой бота, нажми «Плеер» и введи код: ' + pc;
  $('modal').replaceChildren(h('div', { class: 'md' }, h('h2', null, 'Код для семьи'),
    h('div', { class: 'invcode' }, pc),
    h('div', { class: 'sub' }, 'Один код на всех. Человек открывает @' + BOT + ', жмёт «Плеер» и вводит код, а вы на главной нажимаете «Пустить». Давайте только своим: по коду слушают через ваш общий аккаунт.'),
    h('div', { class: 'opts' },
      h('button', { class: 'btn wide pri', onclick: () => {
        const u = 'https://t.me/share/url?url=' + encodeURIComponent('https://t.me/' + BOT) + '&text=' + encodeURIComponent(text);
        if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u);
      } }, 'Отправить в Telegram'),
      h('button', { class: 'btn wide', onclick: () => copy(pc) }, 'Скопировать код'),
      h('button', { class: 'btn wide', onclick: () => $('modal').classList.remove('open') }, 'Готово'))));
  $('modal').classList.add('open');
}

function listRow(title, sub, onclick, glyph, x, round) {
  return h('div', { class: 'row', onclick },
    x instanceof Node ? x : x || !glyph ? cover(x || null, 'sm' + (round ? ' round' : ''), title) : h('div', { class: 'cov sm glyph' }, glyph),
    h('div', { class: 'mid' }, h('div', { class: 'tt' }, title), sub ? h('div', { class: 'ts' }, sub) : null));
}
function pager(items, mk, step = 150) {
  const box = h('div', { class: 'list' });
  let shown = 0;
  const more = h('button', { class: 'btn wide', onclick: () => add() }, 'Показать ещё');
  box.appendChild(more);
  function add() {
    items.slice(shown, shown + step).forEach((x) => box.insertBefore(mk(x), more));
    shown = Math.min(items.length, shown + step);
    if (shown >= items.length) more.remove();
  }
  add();
  if (!items.length) box.appendChild(h('div', { class: 'empty' }, 'Ничего не найдено'));
  return box;
}

// ---------- поиск ----------
let searchView, searchInput, searchOut, searchTimer, serverTimer, lastQ = '', serverRes = null, serverQ = '';
const rsOn = (el, k, id) => { el.addEventListener('click', () => rsAdd(k, id), true); return el; };
function buildSearch() {
  searchInput = h('input', { class: 'inp big srch', type: 'search', placeholder: 'Артист, альбом, песня', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'search' });
  // большой каталог: ищем, когда человек сделал паузу в наборе, а не на каждую букву
  searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, C.tracks.length > 100000 ? 300 : 120); });
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { searchInput.blur(); runSearch(); } });
  searchOut = h('div');
  // включили трек из результатов (не из меню ⋯) — в недавние
  searchOut.addEventListener('click', (e) => {
    if (!searchInput.value.trim() || e.target.closest('.more')) return;
    const row = e.target.closest('.row[data-k]');
    if (row) rsAdd('t', row.dataset.k);
  }, true);
  searchView = h('div', { class: 'view' }, h('div', { class: 'sticky' }, searchInput), searchOut);
}
// карточка жанра: свой цвет и наклонённая обложка альбома этого жанра в углу
const GCOL = ['#e13300', '#1e3264', '#8d67ab', '#e8115b', '#148a08', '#bc5900', '#509bf5', '#27856a', '#dc148c', '#477d95', '#ba5d07', '#e91429', '#0d73ec', '#8c1932', '#503750', '#af2896', '#a56752', '#2d46b9'];
function genreCard(g) {
  const al = g.albums.slice(0, 60).find(hasCover) || null;
  return h('div', { class: 'gcard', style: { background: GCOL[hash(norm(g.name)) % GCOL.length] }, onclick: () => go('genre', { id: g.name.toLowerCase() }) },
    h('b', null, g.name), al ? cover(al, 'gc') : null);
}
// Недавние поиски: что открывали или включали из результатов поиска — как в Spotify.
// localStorage `rsearch` (на человека): до 15 записей [тип, ключ], свежие первыми (см. CACHE.md)
const RS_MAX = 15;
const rsGet = () => { const x = store.json(ukey('rsearch'), []); return Array.isArray(x) ? x : []; };
function rsAdd(k, id) {
  if (!id) return;
  const l = rsGet().filter((x) => !(x[0] === k && x[1] === id));
  l.unshift([k, id]);
  store.setJson(ukey('rsearch'), l.slice(0, RS_MAX));
}
function rsDel(k, id) { store.setJson(ukey('rsearch'), rsGet().filter((x) => !(x[0] === k && x[1] === id))); runSearch(); }
let rsAll = false;
function recentSearches() {
  const items = [];
  for (const [k, id] of rsGet()) {
    const x = rsDel.bind(null, k, id);
    const del = ibtn('x', (e) => { e.stopPropagation(); haptic('light'); x(); }, 'more', 20, 'Убрать');
    if (k === 'a') { const a = artistByKey(id); if (a) items.push(h('div', { class: 'row', onclick: () => { rsAdd(k, id); go('artist', { an: id }); } }, cover(a.albums[0] || a.tracks.find(hasCover) || null, 'sm round', a.name), h('div', { class: 'mid' }, h('div', { class: 'tt' }, a.name), h('div', { class: 'ts' }, 'Артист')), del)); }
    else if (k === 'al') { const a = C.albums.get(id); if (a) items.push(h('div', { class: 'row', onclick: () => { rsAdd(k, id); go('album', { key: id }); } }, cover(a, 'sm'), h('div', { class: 'mid' }, h('div', { class: 'tt' }, a.title), h('div', { class: 'ts' }, ['Альбом', a.artist].filter(Boolean).join(' · '))), del)); }
    else if (k === 't') { const t = trackByKey(id); if (t) items.push(h('div', { class: 'row', 'data-k': t.key, onclick: () => { haptic('light'); rsAdd(k, id); playContext({ type: 'list', title: t.t, list: [t] }, t); } }, cover(t, 'sm'), h('div', { class: 'mid' }, h('div', { class: 'tt' }, t.t), h('div', { class: 'ts' }, 'Трек · ' + artName(t))), del)); }
  }
  if (!items.length) return null;
  const head = h('div', { class: 'h2row' }, h('h2', null, 'Недавние поиски'), h('span', { class: 'more-link', onclick: () => { store.setJson(ukey('rsearch'), []); rsAll = false; runSearch(); } }, 'Очистить'));
  const shown = rsAll ? items : items.slice(0, 5);
  return h('section', null, head, h('div', { class: 'list' }, shown),
    items.length > 5 && !rsAll ? h('button', { class: 'btn wide', onclick: () => { rsAll = true; runSearch(); } }, 'Все недавние · ' + items.length) : null);
}
let lastSearchPartial = false;
function runSearch() {
  const q = searchInput.value.trim();
  if (!q) {
    // сначала ваши жанры (по прослушиваниям), потом самые большие в каталоге
    let mine = [];
    try { mine = topGenres(6).map((k) => C.genres.get(k)).filter(Boolean); } catch (e) {}
    const gs = [...new Set(mine.concat([...C.genres.values()].sort((a, b) => b.albums.length - a.albums.length)))].slice(0, 40);
    fill(searchOut,
      indexStats().cDone ? null : h('div', { class: 'note' }, h('div', null, 'Каталог ещё загружается. Жанры и остальные песни появятся здесь сами.'), h('div', { class: 'sub', 'data-sub': 'stage' }, C.status.stage || '')),
      h('button', { class: 'btn wide flt-open', onclick: () => go('filter') }, icon('shuffle', 20), 'Фильтр и «Случайно»'),
      recentSearches(),
      gs.length ? section('Жанры', h('div', { class: 'gcards' }, gs.slice(0, 12).map(genreCard)),
        gs.length > 12 ? h('div', { class: 'chips wrap' }, gs.slice(12).map((g) => h('button', { class: 'chip', onclick: () => go('genre', { id: g.name.toLowerCase() }) }, '#' + g.name))) : null) : null,
      section('Часто слушаете', trackList(topPlayed(20), { type: 'list', title: 'Часто слушаете', list: topPlayed(20) }, { empty: 'Здесь появятся треки, которые вы дослушиваете' })) || '');
    return;
  }
  const r = searchLocal(q);
  lastSearchPartial = !!r.partial;
  const desc = { type: 'list', title: 'Поиск: ' + q, list: r.tracks };
  const serverBox = h('div');
  fill(searchOut,
    // сразу после запуска часть названий ещё не подготовлена для поиска: результаты неполные, поиск повторится сам
    r.partial ? h('div', { class: 'sub partial' }, '⏳ Каталог ещё готовится — показаны не все результаты, список дополнится сам') : null,
    r.artists.length ? section('Артисты', hscroll(r.artists.map((a) => rsOn(artistTile(a), 'a', a.an)))) : null,
    r.albums.length ? section('Альбомы', hscroll(r.albums.map((a) => rsOn(albumTile(a), 'al', a.key)))) : null,
    section('Треки', trackList(r.tracks, desc, { limit: 60, empty: r.partial ? 'Каталог ещё готовится — ищу…' : channelComplete() ? 'Ничего не найдено' : 'В индексе нет — ищу в канале…' })),
    serverBox);
  // Пока канал не проиндексирован целиком — дополнительно ищем на сервере Telegram
  if (!channelComplete() && q.length >= 2) {
    // (не называть fill: перекроет общую fill() и уйдёт в бесконечную рекурсию — так iOS ронял плеер)
    const showExtra = () => {
      const local = new Set(r.tracks.map((t) => t.key));
      const extra = serverRes.filter((t) => !local.has(t.key));
      fill(serverBox, extra.length ? section('Ещё в канале', trackList(extra, { type: 'list', title: 'Поиск: ' + q, list: extra }, { limit: 60 })) : null);
    };
    if (serverQ === q && serverRes) showExtra();
    else {
      clearTimeout(serverTimer);
      serverTimer = setTimeout(async () => {
        try { const res = await searchServer(q); if (searchInput.value.trim() !== q) return; serverQ = q; serverRes = res; showExtra(); }
        catch (e) { log('поиск в канале: ' + (e.errorMessage || e.message)); }
      }, 450);
    }
  }
  lastQ = q;
}

// ---------- меню трека ----------
let sheetOpen = false;
// title: строка или трек ({t, a} — шапка с обложкой; sub — строчка над названием).
// Пункт: [текст, действие, класс, иконка]. Иконка по умолчанию — по знаку в начале текста или по самому тексту.
const SH_ICON = [[/^📻\s*/, 'radio'], [/^▶\s*/, 'play'], [/^♥\s*/, 'heart'], [/^⬇️?\s*/, 'dl'], [/^↗\s*/, 'share'], [/^🚫\s*/, 'ban'], [/^🖼\s*/, 'pic'], [/^\+\s*/, 'plus']];
function shIcon(label, ic, cls) {
  for (const [re, n] of SH_ICON) if (re.test(label)) return [n, label.replace(re, '')];
  if (ic) return [ic, label];
  if (/^Играть следующим/.test(label)) return ['next', label];
  if (/очередь/.test(label)) return ['list', label];
  if (/^В плейлист/.test(label)) return ['plus', label];
  if (/^Артист: /.test(label)) return ['user', label.slice(8)];
  if (/^Альбом: /.test(label)) return ['disc', label.slice(8)];
  if (/любимо/.test(label)) return ['heart', label];
  if (/^(Вернуть|Не включать)/.test(label)) return ['ban', label];
  if (/^Переименовать/.test(label)) return ['edit', label];
  if (/^(Удалить|Убрать)/.test(label)) return ['trash', label];
  if (/таймер/i.test(label)) return ['x', label];
  return [null, label];
}
function sheet(title, items, sub) {
  const el = $('sheet');
  const rows = items.filter(Boolean).map(([label, fn, cls, ic]) => [shIcon(label, ic, cls), fn, cls]);
  const anyIc = rows.some(([[n]]) => n);
  let head = null;
  if (title && typeof title === 'object') {
    head = h('div', { class: 'sh-h sh-ht' }, cover(title, 'sh-cov'),
      h('div', { class: 'sh-hx' }, sub ? h('div', { class: 'sh-sub' }, sub) : null, h('div', { class: 'sh-tt' }, title.t), h('div', { class: 'sh-ta' }, title.a)));
  } else if (title) head = h('div', { class: 'sh-h' }, sub ? h('div', { class: 'sh-sub' }, sub) : null, h('div', { class: 'sh-tt' }, title));
  fill(el, h('div', { class: 'sh-bg', onclick: closeSheet }),
    h('div', { class: 'sh-wrap' },
      h('div', { class: 'sh' }, h('div', { class: 'sh-grab' }), head,
        rows.map(([[ic, label], fn, cls]) => h('button', { class: 'sh-i ' + (cls || ''), onclick: () => { closeSheet(); fn && fn(); } },
          anyIc ? h('span', { class: 'sh-ic' }, ic ? icon(ic, 22) : null) : null, h('span', { class: 'sh-l' }, label)))),
      h('button', { class: 'sh-x', onclick: closeSheet }, 'Отмена')));
  el.classList.toggle('pop', pcNow);
  if (pcNow) { // компьютер: меню — у курсора, а не шторкой снизу
    const w = el.querySelector('.sh-wrap'), W = w.offsetWidth, H = w.offsetHeight, iw = window.innerWidth, ih = window.innerHeight;
    w.style.left = Math.max(8, Math.min(ptX + 2, iw - W - 8)) + 'px';
    w.style.top = Math.max(8, Math.min(ptY + 4, ih - H - 8)) + 'px';
  }
  el.classList.add('open');
  sheetOpen = true; updateBack();
}
let ptX = window.innerWidth / 2, ptY = window.innerHeight / 3;
if (pcNow) {
  document.addEventListener('pointerdown', (e) => { ptX = e.clientX; ptY = e.clientY; }, true);
  // правая кнопка на треке — его меню; мимо открытого меню — закрыть
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest('#sheet')) { e.preventDefault(); if (e.target.closest('.sh-bg')) closeSheet(); return; }
    if (e.target.closest('input, textarea, .log')) return;
    const b = e.target.closest('.row[data-k]') && e.target.closest('.row[data-k]').querySelector('.more');
    if (b) { e.preventDefault(); b.click(); return; }
    if (current() && (e.target.closest('#mini') || e.target.closest('#full .fp-cov, #full .fp-meta'))) { e.preventDefault(); fullMenu(current()); }
  });
}
function closeSheet() { $('sheet').classList.remove('open'); sheetOpen = false; updateBack(); }

function toggleLike(t) {
  if (isLiked(t)) {
    lib.likes = lib.likes.filter((k) => k !== t.key);
    if (C.favTopic && t.tps && t.tps.has(C.favTopic.id) && !lib.unlikes.includes(t.key)) lib.unlikes.push(t.key);
    toast('Убрано из любимого');
  } else {
    lib.unlikes = lib.unlikes.filter((k) => k !== t.key);
    lib.likes.push(t.key);
    toast('Добавлено в любимое');
  }
  feedback(t, isLiked(t));
  haptic('light');
  saveLib();
  syncLikes(t);
}
function trackMenu(t, desc, playlist) {
  sheet(t, [
    ['📻 Радио по треку', () => { playContext({ type: 'radio', id: t.key, title: 'Радио: ' + t.t }); toast('Радио: ' + t.t); }],
    ['Играть следующим', () => { playNext(t); toast('Сыграет следующим'); }],
    ['Добавить в очередь', () => { addToQueue(t); toast('Добавлено в очередь'); }],
    [isLiked(t) ? 'Убрать из любимого' : '♥ В любимое', () => toggleLike(t)],
    ['В плейлист…', () => choosePlaylist(t)],
    tg ? ['⬇️ Скачать файлом', () => sendFile(t)] : null,
    ['↗ Поделиться', () => share('t', t.key, '«' + t.t + '» — ' + artName(t))],
    ...banItems(t),
    playlist ? ['Убрать из этого плейлиста', () => { removeFromPlaylist(playlist, t.key); toast('Убрано'); }, 'danger'] : null,
    ...(t.ars || [t.an]).slice(0, 4).map((k) => C.artists.has(k) ? ['Артист: ' + C.artists.get(k).name, () => go('artist', { an: k })] : null),
    pcNow && t.al && t.al.tracks.length > 1 ? ['Вечер с альбомом', () => openEve(t.al), '', 'vinyl'] : null,
    t.al ? ['Альбом: ' + t.al.title, () => go('album', { key: t.al.key })] : null,
  ]);
}
// ---------- «Не нравится» ----------
// Скрытое не попадает в «Мою волну», миксы, радио и перемешку; в альбоме по порядку перешагивается.
// Сам выбрал — играет. Вернуть: «Настройки → Не нравится».
function banItems(t) {
  const ar = artistByKey(t.pa || t.an);
  return [
    isBannedTrack(t.key) ? ['Вернуть трек (сейчас «Не нравится»)', () => { unbanTrack(t.key); toast('Трек вернулся в миксы'); }]
      : ['🚫 Не нравится', () => banT(t)],
    ar ? (isBannedArtist(ar.an) ? ['Вернуть артиста ' + ar.name, () => { unbanArtist(ar.an); toast(ar.name + ' — снова в миксах'); }]
      : ['🚫 Не включать ' + ar.name, () => banA(ar, t)]) : null,
  ];
}
function banT(t) {
  haptic('medium'); banTrack(t.key);
  toast('Больше не попадётся в миксах и радио');
  onBanned(t, current() === t);
  renderFull(true);
}
function banA(ar, t) {
  haptic('medium'); banArtist(ar.an, ar.name);
  toast(ar.name + ' — больше не в миксах и радио');
  const c = current();
  onBanned(t, !!c && isBanned(c));
  renderFull(true);
}
// ---------- поделиться ----------
// Ссылка t.me/<бот>?startapp=<что>: t_<ключ трека>, al_<ключ альбома>, a_<ключ трека этого артиста>.
// Telegram передаёт это плееру (start_param), только если в @BotFather включено основное мини-приложение (Main App).
// Запасной путь — ссылка ?start=<что>: бот отвечает кнопкой на плеер с ?share=<что> (tgcloud/handlers/message.js),
// но он работает только после перезапуска бота. Старые ссылки ar_<имя в base64url> по-прежнему понимаются.
const unb64u8 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
function share(kind, id, text) {
  haptic('light');
  const p = kind + '_' + id;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(p)) { toast('Этим не поделиться: ссылка не получается'); log('поделиться: не вышло — ' + kind); return; }
  const link = 'https://t.me/' + BOT + '?startapp=' + p;
  const u = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('🎧 ' + text);
  if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u);
}
// открыли по такой ссылке: ждём, пока каталог прочитается (до 2 минут), и открываем
export async function openShared(sp) {
  const pm = /^pl_([A-Za-z0-9_-]+)$/.exec(sp || '');
  if (pm) {
    let d; try { d = decodePlaylist(pm[1]); } catch (e) { log('ссылка на плейлист не читается: ' + e.message); toast('Ссылка на плейлист повреждена'); return true; }
    const found = () => d.keys.filter((k) => trackByKey(k)).length;
    for (let i = 0; i < 120 && found() < d.keys.length && !(C.full && i > 5); i++) await new Promise((r) => setTimeout(r, 1000));
    log('ссылка на плейлист: ' + found() + ' из ' + d.keys.length + ' треков нашлись');
    go('shpl', { name: d.name, keys: d.keys });
    return true;
  }
  const m = /^(t|al|ar|a)_([A-Za-z0-9_-]+)$/.exec(sp || '');
  if (!m) return false;
  let id = m[2];
  if (m[1] === 'ar') { try { id = unb64u8(id); } catch (e) { return false; } }
  const artOf = (t) => t && (artistByKey(t.pa) || artistByKey(t.an));
  const find = () => (m[1] === 't' ? trackByKey(id) : m[1] === 'al' ? C.albums.get(id) : m[1] === 'a' ? artOf(trackByKey(id)) : artistByKey(id));
  for (let i = 0; i < 120 && !find(); i++) await new Promise((r) => setTimeout(r, 1000));
  const x = find();
  log('ссылка «поделиться» (' + m[1] + '): ' + (x ? 'открываю' : 'не нашёл в каталоге'));
  if (!x) { toast('Не нашёл в каталоге то, чем поделились'); return true; }
  if (m[1] === 'al') go('album', { key: id });
  else if (m[1] === 'ar' || m[1] === 'a') go('artist', { an: x.an });
  else {
    if (x.al) go('album', { key: x.al.key });
    sheet(x, [
      ['▶ Слушать', () => playContext({ type: 'list', title: 'Прислали', list: [x] }, x)],
      ['📻 Радио по треку', () => playContext({ type: 'radio', id: x.key, title: 'Радио: ' + x.t })],
    ], 'Вам прислали');
  }
  return true;
}
async function sendFile(t) {
  toast('Отправляю файл…');
  try {
    const who = await backend.sendToMe(t.src, t.id, t.a + ' — ' + t.t);
    toast('Файл в Telegram — в чате с «' + (who || 'аккаунтом плеера') + '»');
  } catch (e) { toast('Не вышло: ' + (e.errorMessage || e.message)); }
}
function choosePlaylist(t) {
  sheet('Добавить в плейлист', [
    ['+ Новый плейлист', async () => { const p = await createPlaylist(); if (p) { addToPlaylist(p, t.key); toast('Добавлено в «' + p.name + '»'); } }],
    ...lib.playlists.map((p) => [p.name + ' (' + p.tracks.length + ')', () => { toast(addToPlaylist(p, t.key) ? 'Добавлено в «' + p.name + '»' : 'Уже есть в «' + p.name + '»'); }, '', 'list']),
  ]);
}
async function createPlaylist() {
  const name = await prompt('Новый плейлист', 'Название', '');
  if (!name) return null;
  const p = newPlaylist(name);
  toast('Плейлист создан');
  return p;
}
function playlistMenu(p) {
  sheet(p.name, [
    ['↗ Поделиться', () => sharePlaylist(p)],
    ['🖼 ' + (p.cv ? 'Сменить обложку' : 'Своя обложка (фото)'), () => pickCover(p)],
    p.cv ? ['Убрать свою обложку', () => { p.cv = 0; saveLib(); dropCover(p.id); rerender(false); }] : null,
    ['Переименовать', async () => { const n = await prompt('Переименовать', 'Название', p.name); if (n) renamePlaylist(p, n); }],
    ['Удалить плейлист', async () => { if (await confirmBox('Удалить «' + p.name + '»?')) { if (p.cv) dropCover(p.id); deletePlaylist(p); back(); } }, 'danger'],
  ]);
}
// Плейлист — целиком в ссылке (без сервера): pl_<base64url>. Внутри: имя и ключи треков
// (источник + номер поста, номера — разностью от предыдущего того же источника, переменной длины).
// Telegram пропускает до 512 символов — это ~80–200 треков; если не влезло, делимся первыми.
const PL_BYTES = 375; // ≈ 500 символов base64 + «pl_»
function varint(out, n) { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); }
function encodePlaylist(name, keys) {
  const nb = [...new TextEncoder().encode(name)].slice(0, 60);
  const srcs = [], last = {}, body = [];
  let n = 0;
  for (const k of keys) {
    const m = /^([a-z]{1,4})(\d+)$/.exec(k);
    if (!m) continue;
    let si = srcs.indexOf(m[1]), added = false;
    if (si < 0) { if (srcs.length >= 8) continue; si = srcs.push(m[1]) - 1; added = true; }
    const id = +m[2], d = id - (last[m[1]] || 0), z = d >= 0 ? d * 2 : -d * 2 - 1;
    const part = []; varint(part, z * 8 + si);
    const head = 3 + nb.length + srcs.reduce((a, x) => a + 1 + x.length, 0);
    if (head + body.length + part.length > PL_BYTES) { if (added) srcs.pop(); break; }
    last[m[1]] = id; body.push(...part); n++;
  }
  const out = [1, nb.length, ...nb, srcs.length];
  for (const x of srcs) out.push(x.length, ...[...x].map((c) => c.charCodeAt(0)));
  out.push(...body);
  const b64 = btoa(String.fromCharCode(...out)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { param: 'pl_' + b64, n };
}
function decodePlaylist(b64) {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const b = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  let i = 0;
  if (b[i++] !== 1) throw new Error('версия');
  const nl = b[i++]; const name = new TextDecoder().decode(b.slice(i, i + nl)); i += nl;
  const sc = b[i++], srcs = [];
  for (let j = 0; j < sc; j++) { const l = b[i++]; srcs.push(String.fromCharCode(...b.slice(i, i + l))); i += l; }
  const last = {}, keys = [];
  while (i < b.length) {
    let v = 0, mul = 1, c;
    do { c = b[i++]; v += (c & 127) * mul; mul *= 128; } while (c & 128 && i < b.length);
    const si = v % 8, z = Math.floor(v / 8), d = z % 2 ? -(z + 1) / 2 : z / 2;
    const s = srcs[si]; if (!s) break;
    last[s] = (last[s] || 0) + d; keys.push(s + last[s]);
  }
  return { name, keys };
}
function sharePlaylist(p) { shareList(p.name, p.tracks); }
// плейлист, раздел группы — одной ссылкой со списком треков
function shareList(name, all) {
  const keys = all.filter((k) => trackByKey(k));
  if (!keys.length) { toast('Плейлист пустой'); return; }
  const p = { name };
  const { param, n } = encodePlaylist(p.name, keys);
  if (n < keys.length) toast('В ссылку влезли первые ' + n + ' из ' + keys.length + ' треков');
  log('поделиться плейлистом: ' + n + ' из ' + keys.length + ' треков, ссылка ' + param.length + ' символов');
  haptic('light');
  const link = 'https://t.me/' + BOT + '?startapp=' + param;
  const u = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('🎧 Плейлист «' + p.name + '» · ' + plural(n, 'трек', 'трека', 'треков'));
  if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u);
}

// ---------- модальные окна ----------
export function prompt(title, hint, value, secret = false, cancellable = true) {
  return new Promise((resolve) => {
    const inp = h('input', { class: 'inp big', type: secret ? 'password' : 'text', value: value || '', autocomplete: 'off', autocapitalize: 'off', placeholder: hint || '' });
    const done = (v) => { $('modal').classList.remove('open'); resolve(v); };
    const ok = () => { const v = inp.value.trim(); if (v) done(v); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
    $('modal').replaceChildren(h('div', { class: 'md' }, h('h2', null, title), hint ? h('div', { class: 'sub' }, hint) : null, inp,
      h('div', { class: 'pbtns' }, cancellable ? h('button', { class: 'btn', onclick: () => done(null) }, 'Отмена') : null, h('button', { class: 'btn pri', onclick: ok }, 'Готово'))));
    $('modal').classList.add('open');
    setTimeout(() => inp.focus(), 50);
  });
}
export function choose(title, hint, options) {
  return new Promise((resolve) => {
    $('modal').replaceChildren(h('div', { class: 'md' }, h('h2', null, title), hint ? h('div', { class: 'sub' }, hint) : null,
      h('div', { class: 'opts' }, options.map(([v, label]) => h('button', { class: 'btn wide', onclick: () => { $('modal').classList.remove('open'); resolve(v); } }, label)))));
    $('modal').classList.add('open');
  });
}
let qrOpen = false;
export function showQr(url, hint) {
  const q = qrcode(0, 'M');
  q.addData(url); q.make();
  const img = h('div', { class: 'qr', html: q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }) });
  $('modal').replaceChildren(h('div', { class: 'md' }, h('h2', null, 'Вход по QR-коду'), img, h('div', { class: 'sub' }, hint)));
  $('modal').classList.add('open');
  qrOpen = true;
}
export function hideQr() { if (qrOpen) { qrOpen = false; $('modal').classList.remove('open'); } }
function confirmBox(text) {
  if (tg && tg.showConfirm && tg.isVersionAtLeast && tg.isVersionAtLeast('6.2')) return new Promise((r) => tg.showConfirm(text, r));
  return Promise.resolve(window.confirm(text));
}
let toastT;
export function toast(text) {
  const el = $('toast');
  el.textContent = text; el.classList.add('open');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('open'), 1800);
}

// ---------- громкость (компьютер) ----------
function volBox(cls) {
  const r = h('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Громкость' });
  const b = h('button', { class: 'ib', 'aria-label': 'Без звука', onclick: (e) => { e.stopPropagation(); toggleMute(); } });
  const show = (v) => { r.value = String(Math.round(v * 100)); b.replaceChildren(icon(v > 0 ? 'vol' : 'mute', 22)); r.style.setProperty('--p', Math.round(v * 100) + '%'); };
  r.addEventListener('input', () => setVolume(r.value / 100));
  r.addEventListener('click', (e) => e.stopPropagation());
  // колёсико мыши громкость не трогает: прокрутка страницы над мини-плеером незаметно её убавляла
  const box = h('div', { class: 'vol ' + cls }, b, r);
  show(getVolumeNow());
  const un = onVolume((v) => { if (!box.isConnected) { un(); return; } show(v); });
  return box;
}
// В полном плеере громкость — кнопка в верхнем ряду и всплывающая плашка с ползунком (полоса под кнопками
// мешала). Плашка закрывается кликом мимо, Esc, сворачиванием плеера и сама — через 3 с без движения.
// Колёсико над плашкой меняет громкость (над мини-плеером — нет: там оно прокручивало страницу).
let vpop = null, vpopT = null, vpopBtn = null;
function volPop(id = 'fpVol', sz = 26) {
  const b = h('button', { class: 'ib', id, 'aria-label': 'Громкость', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); if (vpop && vpop.classList.contains('open')) closeVolPop(); else openVolPop(b); } });
  const show = (v) => b.replaceChildren(icon(v > 0 ? 'vol' : 'mute', sz));
  b.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); setVolume(getVolumeNow() + (e.deltaY < 0 ? 0.05 : -0.05)); openVolPop(b, true); }, { passive: false });
  show(getVolumeNow());
  const un = onVolume((v) => { if (!b.isConnected) { un(); return; } show(v); });
  return b;
}
function openVolPop(anchor, auto) {
  if (!vpop) {
    const r = h('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Громкость' });
    const m = h('button', { class: 'ib', 'aria-label': 'Без звука', onclick: (e) => { e.stopPropagation(); toggleMute(); } });
    const pct = h('span', { class: 'pct' });
    const show = (v) => { r.value = String(Math.round(v * 100)); m.replaceChildren(icon(v > 0 ? 'vol' : 'mute', 22)); r.style.setProperty('--p', Math.round(v * 100) + '%'); pct.textContent = Math.round(v * 100) + '%'; };
    r.addEventListener('input', () => { setVolume(r.value / 100); armVolPop(); });
    vpop = h('div', { class: 'volpop', onpointerdown: (e) => e.stopPropagation() }, m, r, pct);
    vpop.addEventListener('wheel', (e) => { e.preventDefault(); setVolume(getVolumeNow() + (e.deltaY < 0 ? 0.05 : -0.05)); armVolPop(); }, { passive: false });
    vpop.addEventListener('pointermove', armVolPop);
    document.body.append(vpop);
    show(getVolumeNow()); onVolume(show);
    document.addEventListener('pointerdown', () => closeVolPop());
    document.addEventListener('keydown', (e) => { if (e.code === 'Escape') closeVolPop(); });
    window.addEventListener('resize', () => closeVolPop());
  }
  vpopBtn = anchor;
  const k = anchor.getBoundingClientRect(), W = Math.min(260, window.innerWidth - 16);
  vpop.style.width = W + 'px';
  vpop.style.left = Math.max(8, Math.min(window.innerWidth - W - 8, k.right - W + 6)) + 'px';
  // кнопка внизу экрана (нижний ряд полного плеера) — плашка над ней, иначе под ней
  const up = k.top > window.innerHeight / 2;
  vpop.style.top = (up ? k.top - 6 - (vpop.offsetHeight || 52) : k.bottom + 6) + 'px';
  vpop.classList.toggle('up', up);
  vpop.classList.add('open'); anchor.classList.add('acc');
  armVolPop(auto ? 1500 : 3000);
}
function armVolPop(ms) { clearTimeout(vpopT); vpopT = setTimeout(closeVolPop, typeof ms === 'number' ? ms : 3000); }
function closeVolPop() { clearTimeout(vpopT); if (vpop) vpop.classList.remove('open'); if (vpopBtn) vpopBtn.classList.remove('acc'); vpopBtn = null; }
// клавиши на компьютере: пробел — пауза, ↑/↓ — громкость, ←/→ — перемотка на 10 с,
// Shift+←/→ — предыдущий/следующий трек, L — лайк, M — без звука, Esc — свернуть плеер
document.addEventListener('keydown', (e) => {
  if (!canVolume() || e.ctrlKey || e.metaKey || e.altKey || !current()) return;
  const tag = (e.target && e.target.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag) && !(e.target.type === 'range')) return;
  if (e.shiftKey && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) { e.preventDefault(); if (e.code === 'ArrowRight') { swipeDir = 'l'; next(); } else { swipeDir = 'r'; if (!prevTrack()) seek(0); } return; }
  if (e.code === 'KeyL') { e.preventDefault(); toggleLike(current()); return; }
  if (e.code === 'KeyM') { e.preventDefault(); toggleMute(); return; }
  if (e.code === 'Escape' && sheetOpen) { closeSheet(); return; }
  if (e.code === 'KeyW' && pcNow) { e.preventDefault(); widgetToggle(); return; }
  if (e.code === 'KeyV' && pcNow) { e.preventDefault(); if (eveOn) eveClose(); else openEve(current().al); return; }
  if (e.code === 'KeyF' && pcNow) { e.preventDefault(); if (eveOn) eveClose(); if (sceneOn) sceneClose(); else openScene(); return; }
  if (e.code === 'Escape' && eveOn && !(vpop && vpop.classList.contains('open'))) { eveClose(); return; }
  if (e.code === 'Escape' && sceneOn && !(vpop && vpop.classList.contains('open'))) { sceneClose(); return; }
  if (e.code === 'Escape' && fullOpen && !sheetOpen && !(vpop && vpop.classList.contains('open'))) { closeFull(); return; }
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    e.preventDefault(); setVolume(getVolumeNow() + (e.code === 'ArrowUp' ? 0.05 : -0.05));
    const fb = $(eveOn ? 'evVol' : sceneOn ? 'scVol' : fullOpen ? 'fpVol' : 'mnVol'); if (fb) openVolPop(fb, true); // видно, на сколько поставили
  }
  else if (e.code === 'ArrowRight' && e.target.type !== 'range') { e.preventDefault(); seek(posNow() + 10); }
  else if (e.code === 'ArrowLeft' && e.target.type !== 'range') { e.preventDefault(); seek(posNow() - 10); }
});

// ---------- мини-плеер и полный плеер ----------
let fullOpen = false, pane = ''; // pane: '' — обложка, 'q' — очередь, 'ly' — текст (телефон и узкое окно)
let wpane = store.get('wpane') === 'q' ? 'q' : 'ly'; // широкое окно: справа всегда текст или очередь
let shownPane = ''; // что сейчас на экране полного плеера
let swipeDir = ''; // откуда въедет следующая обложка: 'l' — следующий (уехала влево), 'r' — предыдущий
// широкое окно (компьютер): боковое меню, нижняя панель плеера, полный плеер в две колонки
const isWide = () => window.innerWidth >= 900 && window.innerHeight >= 520;
let wideNow = false, winMode = null; // winMode: 'w' — широкое, 's' — маленькое окно компьютера, '' — телефон
function wideCheck() {
  const w = isWide(), m = w ? 'w' : pcNow ? 's' : '';
  if (m === winMode) return;
  const first = winMode === null;
  winMode = m; wideNow = w;
  const c = document.documentElement.classList;
  c.toggle('wide', w); c.toggle('pcs', m === 's'); c.toggle('pc', pcNow);
  if (first) return;
  closeVolPop(); renderMini(true); renderFull(true); side();
  if (top().v === 'home') rerender(false); // на широкой главной блоков больше
}
const likeIcon = (t, size) => icon(isLiked(t) ? 'heart' : 'heartO', size);
function likeBtn(t, size, cls = '') {
  const b = h('button', { class: 'ib like ' + cls + (isLiked(t) ? ' on' : ''), 'aria-label': 'Любимое', onclick: (e) => {
    e.stopPropagation(); toggleLike(t);
    b.classList.remove('pop'); void b.offsetWidth; if (isLiked(t)) b.classList.add('pop');
  } }, likeIcon(t, size));
  b.dataset.k = t.key;
  return b;
}
// лайк поставили в одном месте — сердечки этого трека в мини-плеере, полном плеере и строках списков меняются сразу
function syncLikes(t) {
  document.querySelectorAll('.ib.like').forEach((b) => {
    if (b.dataset.k !== t.key) return;
    const on = isLiked(t);
    if (b.classList.contains('on') === on) return;
    const sv = b.querySelector('svg');
    b.classList.toggle('on', on); b.replaceChildren(likeIcon(t, sv ? +sv.getAttribute('width') : 24));
  });
}
// Полоса перемотки: тонкая, при касании толще; нажать в любое место — перемотать туда, вести пальцем — двигать
let seeking = false;
function seekBar() {
  const bar = h('div', { class: 'sk', role: 'slider', 'aria-label': 'Перемотка' }, h('div', { class: 'sk-tr' }, h('div', { class: 'sk-b' }), h('div', { class: 'sk-f' })), h('div', { class: 'sk-th' }));
  bar.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || !current()) return;
    e.preventDefault(); e.stopPropagation();
    const t = current();
    const r = bar.getBoundingClientRect();
    const dur = () => audio.duration || t.d || 0;
    let f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const show = () => { setSeekP(f); document.querySelectorAll('.skc').forEach((x) => { x.textContent = fmtDur(f * dur()); }); };
    seeking = true; bar.classList.add('on'); show();
    const mv = (ev) => { if (ev.pointerId !== e.pointerId) return; f = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)); show(); };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      bar.classList.remove('on');
      if (ev.type === 'pointerup' && current() === t) { seek(f * dur()); haptic('light'); }
      seeking = false; tick();
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
  return bar;
}
function setSeekP(f) { const p = (Math.min(1, Math.max(0, f)) * 100).toFixed(2) + '%'; document.querySelectorAll('.sk').forEach((b) => b.style.setProperty('--p', p)); }
const seekRow = (cls) => h('div', { class: cls }, h('span', { class: 'skc' }, '0:00'), seekBar(), h('span', { class: 'skd' }, '0:00'));
// откуда играет: подпись и переход туда (альбом, плейлист, артист, любимое)
function ctxInfo() {
  const c = P.ctx;
  if (!c) return { title: '', go: null };
  const title = c.title || (c.type === 'wave' ? 'Моя волна' : '');
  let to = null;
  if (c.type === 'album' && C.albums.has(c.id)) to = () => go('album', { key: c.id });
  else if (c.type === 'playlist' && lib.playlists.some((p) => p.id === c.id)) to = () => go('coll', { type: 'playlist', id: c.id, title: c.title });
  else if (c.type === 'artist' && artistByKey(c.id)) to = () => go('artist', { an: c.id });
  else if (c.type === 'likes') to = () => go('coll', { type: 'likes', title: 'Любимое' });
  return { title, go: to };
}
const ctxLabel = () => ({ album: 'Из альбома', playlist: 'Из плейлиста', artist: 'Исполнитель', likes: 'Из любимого', radio: 'Радио', wave: 'Играет', amix: 'Микс' }[P.ctx && P.ctx.type] || 'Играет из');
// Смахнуть мини-плеер в сторону — следующий/предыдущий, вверх — открыть плеер (только палец)
function miniSwipe(box) {
  let st = null, blockTill = 0;
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button,.sk,.vol')) return;
    st = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, ax: '' };
  });
  box.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!st.ax && Math.hypot(dx, dy) > 8) st.ax = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (st.ax === 'x') { box.style.transition = 'none'; box.style.transform = 'translateX(' + dx + 'px)'; box.style.opacity = String(1 - Math.min(0.6, Math.abs(dx) / box.offsetWidth)); }
    else if (st.ax === 'y' && dy < 0) { box.style.transition = 'none'; box.style.transform = 'translateY(' + Math.max(-30, dy / 3) + 'px)'; }
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y, dt = performance.now() - st.t, ax = st.ax;
    st = null;
    if (ax) blockTill = Date.now() + 400; // это был жест — «клик» после него не открывает плеер
    box.style.transition = ''; box.style.transform = ''; box.style.opacity = '';
    if (e.type !== 'pointerup' || !ax) return;
    const fast = Math.abs(ax === 'x' ? dx : dy) / Math.max(1, dt) > 0.5;
    if (ax === 'x' && (Math.abs(dx) > box.offsetWidth * 0.28 || (fast && Math.abs(dx) > 30))) { haptic('light'); if (dx < 0) { swipeDir = 'l'; next(); } else { swipeDir = 'r'; prevTrack(); } }
    else if (ax === 'y' && (dy < -40 || (fast && dy < -20))) openFull();
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('click', (e) => { if (Date.now() < blockTill) { e.stopPropagation(); e.preventDefault(); } }, true);
}
// что показать в боковом меню компьютера
function sideLists() {
  const own = ownerNow(), st = offStats(), tr = (n) => plural(n, 'трек', 'трека', 'треков');
  const mine = [{ name: 'Любимое', sub: tr(likedTracks().length), icon: 'heart', cls: 'fv', v: 'coll', args: { type: 'likes', title: 'Любимое' } }];
  if (lib.albums.length) mine.push({ name: 'Любимые альбомы', sub: plural(savedAlbums().length, 'альбом', 'альбома', 'альбомов'), icon: 'disc', v: 'salbums' });
  if (lib.follows.length) mine.push({ name: 'Подписки', sub: plural(lib.follows.length, 'исполнитель', 'исполнителя', 'исполнителей'), icon: 'user', v: 'follows' });
  if (st.pn) mine.push({ name: 'Скачанное', sub: tr(st.n), icon: 'dl', v: 'coll', args: { type: 'offline', title: 'Скачанное' } });
  const pls = lib.playlists.map((p) => ({ name: p.name, sub: tr(p.tracks.length), ck: p.id + ':' + (p.tracks[0] || ''), cov: () => plCover(p, 'sm'), v: 'coll', args: { type: 'playlist', id: p.id, title: p.name } }));
  const tps = (own ? C.topics : []).filter((x) => x !== C.favTopic && x.id !== 1 && x.tracks.length).map((m) => ({ name: m.title, sub: tr(m.tracks.length), ck: m.id, cov: () => mosaic(m.tracks, 'sm', m.title), v: 'coll', args: { type: 'topic', id: m.id, title: m.title } }));
  return [{ title: 'Моё', items: mine }, { title: 'Плейлисты', items: pls, add: () => createPlaylist(), addName: 'Новый плейлист' }, { title: 'Темы группы', items: tps }];
}
function renderMini(force) {
  const t = current();
  const el = $('mini');
  winTitle(t, t && artName(t));
  if (!t) { el.classList.remove('show'); return; }
  el.classList.add('show');
  const wide = wideNow;
  if (force || el.dataset.k !== t.key || el.dataset.w !== winMode) {
    const changed = el.dataset.k !== t.key;
    el.dataset.k = t.key; el.dataset.w = winMode;
    if (changed) applyTint(t);
    const ar = artistByKey(t.pa || t.an);
    if (wide) {
      // компьютер: панель как в настольных плеерах — трек слева, кнопки и перемотка по центру, громкость справа
      fill(el, h('div', { class: 'mb' },
        h('div', { class: 'mb-l' }, h('div', { class: 'mb-cv', onclick: openFull, title: 'Открыть плеер' }, cover(t, 'sm')),
          h('div', { class: 'mid' }, h('div', { class: 'tt', onclick: openFull }, t.t),
            h('div', { class: 'ts' + (ar ? ' a' : ''), onclick: ar ? () => go('artist', { an: ar.an }) : null }, artName(t))),
          likeBtn(t, 22)),
        h('div', { class: 'mb-c' },
          h('div', { class: 'mb-ctl' },
            ibtn('shuffle', () => { setShuffle(!P.shuffle); renderMini(true); renderFull(true); }, 'mbs ' + (P.shuffle ? 'acc' : 'dim'), 20, 'Перемешка'),
            ibtn('prev', () => { swipeDir = 'r'; prev(); }, '', 26, 'Назад'),
            h('button', { class: 'ib mbp', id: 'miniPlay', 'aria-label': 'Играть/пауза', onclick: toggle }),
            ibtn('next', () => { swipeDir = 'l'; next(); }, '', 26, 'Вперёд'),
            h('button', { class: 'ib mbr ' + (P.repeat !== 'off' ? 'acc' : 'dim'), 'aria-label': 'Повтор', onclick: () => { cycleRepeat(); renderMini(true); renderFull(true); } }, icon('repeat', 20), P.repeat === 'one' ? h('small', null, '1') : null)),
          seekRow('mb-sk')),
        h('div', { class: 'mb-r' },
          ibtn('lyr', () => { wpane = 'ly'; store.set('wpane', 'ly'); openFull(); }, 'dim', 22, 'Текст песни'),
          ibtn('list', () => { wpane = 'q'; store.set('wpane', 'q'); openFull(); }, 'dim', 22, 'Очередь'),
          canVolume() ? volBox('mini-vol') : null,
          pipBtn('dim', 22), ibtn('up', openFull, 'dim', 22, 'Открыть плеер'))));
    } else if (winMode === 's') {
      // маленькое окно компьютера: место — названию, громкость — кнопкой (плашка, колёсико), полоса сверху — перемотка
      fill(el, seekBar(), h('div', { class: 'mini-in', onclick: openFull, title: 'Открыть плеер' }, cover(t, 'sm'),
        h('div', { class: 'mid' }, h('div', { class: 'tt' }, t.t),
          h('div', { class: 'ts' }, h('span', { class: ar ? 'a' : '', onclick: ar ? (e) => { e.stopPropagation(); go('artist', { an: ar.an }); } : null }, artName(t)))),
        likeBtn(t, 20, 'mlike'),
        h('button', { class: 'ib mbp', id: 'miniPlay', 'aria-label': 'Играть/пауза', onclick: (e) => { e.stopPropagation(); toggle(); } }),
        ibtn('next', (e) => { e.stopPropagation(); swipeDir = 'l'; next(); }, '', 24, 'Следующий'),
        volPop('mnVol', 20)));
    } else {
      const inner = h('div', { class: 'mini-in', onclick: openFull }, cover(t, 'sm'),
        h('div', { class: 'mid' }, h('div', { class: 'tt' }, t.t), h('div', { class: 'ts' }, artName(t))),
        likeBtn(t, 24, 'mlike'),
        h('button', { class: 'ib', id: 'miniPlay', 'aria-label': 'Играть/пауза', onclick: (e) => { e.stopPropagation(); toggle(); } }),
        ibtn('next', (e) => { e.stopPropagation(); swipeDir = 'l'; next(); }, '', 26, 'Следующий'),
        canVolume() ? volBox('mini-vol') : null);
      miniSwipe(inner);
      fill(el, inner, h('div', { class: 'mini-bar' }, h('div', { id: 'miniFill' })));
      if (changed && swipeDir) { inner.classList.add('in-' + swipeDir); }
    }
    tick();
  }
  $('miniPlay').replaceChildren(P.loading ? h('div', { class: 'spin' }) : icon(audio.paused ? 'play' : 'pause', wide ? 22 : winMode === 's' ? 20 : 28));
}
// Цвет песни: фон полноэкранного плеера — её обложка, размытая во весь экран и подкрашенная её цветом;
// мини-плеер — тем же цветом (в светлой теме — светлым оттенком). Без обложки — цвет по имени артиста.
const darkUI = () => { const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(document.body).backgroundColor); return !m || (+m[1] + +m[2] + +m[3]) / 3 < 128; };
function applyTint(t) {
  wake();
  const key = t.key;
  (async () => {
    const u = hasCover(t) ? coverNowUrl(t) || await coverUrl(t) : null;
    const [c, bl] = u ? await Promise.all([coverColor(u), coverBlur(u)]) : [null, null];
    const cur = current();
    if (!cur || cur.key !== key) return;
    const hu = c ? c[0] : hash(norm(t.a || '?')) % 360, sa = c ? Math.min(0.75, c[1] * 1.15) : 0.45;
    const f = $('full');
    f.style.setProperty('--cov', bl ? 'url("' + bl.f + '")' : 'none');
    f.style.setProperty('--cc', hsl(hu, sa, 0.3));
    f.classList.add('cc');
    barsFull = [hslHex(hu, sa * 0.8, 0.2), hslHex(hu, sa * 0.6, 0.06)]; paintBars();
    const m = $('mini');
    m.style.setProperty('--ct', hsl(hu, sa * 0.7, darkUI() ? 0.2 : 0.88));
    m.classList.add('ct');
  })().catch(() => {});
  ambient();
}
// Компьютер: шапка и низ окна Telegram — в цвет того, что под ними, иначе сверху и снизу торчат чёрные полосы.
// Край страницы плавно переходит в тот же цвет (--h1/--h2, --f1/--f2 в app.html), поэтому шва не видно.
let barsApp = null, barsFull = null, barsScene = null, barsT = null, barsWas = '';
function paintBars() {
  if (!pcNow) return;
  const r = document.documentElement.style;
  if (barsApp) { r.setProperty('--h1', barsApp[0]); r.setProperty('--h2', barsApp[1]); }
  if (barsFull) { r.setProperty('--f1', barsFull[0]); r.setProperty('--f2', barsFull[1]); }
  clearTimeout(barsT);
  barsT = setTimeout(() => {
    const b = ((sceneOn || eveOn) && barsScene) || (fullOpen && barsFull) || barsApp;
    if (!b || b.join() === barsWas) return;
    barsWas = b.join();
    if (!tg) { frame(b[0]); return; }
    if (!tg.initData) return;
    try { if (tg.isVersionAtLeast('6.9')) tg.setHeaderColor(b[0]); if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor(b[1]); } catch (e) { log('цвет шапки: ' + e.message); }
  }, 60);
}
// Фон всего приложения: на странице артиста или альбома — его обложка, иначе — текущая песня.
// Обложка размыта во весь верх экрана, под ней свечение её оттенка. Без обложки оттенок по имени,
// без песни — цвета приложения. Смена — плавная, через два слоя.
let ambKey = null, ambLayer = 0;
function ambSrc() {
  const s = top();
  if (s.v === 'artist') { const a = artistByKey(s.args.an); if (a) return [a.albums[0] || a.tracks.find(hasCover) || null, a.name]; }
  if (s.v === 'album') { const a = C.albums.get(s.args.key); if (a) return [a, a.artist]; }
  const t = current();
  return t ? [t, t.a] : [null, ''];
}
function ambient() {
  const [x, name] = ambSrc();
  const key = (x && x.key) || name || '';
  if (key === ambKey) return;
  ambKey = key;
  (async () => {
    const u = x && hasCover(x) ? coverNowUrl(x) || await coverUrl(x) : null;
    const [c, bl] = u ? await Promise.all([coverColor(u), coverBlur(u)]) : [null, null];
    if (ambKey !== key) return;
    const el = $('amb');
    if (!el) return;
    let hu = 212, sa = 0.75;
    if (c) { hu = c[0]; sa = Math.min(0.85, Math.max(0.3, c[1] * 1.25)); } else if (name) { hu = hash(norm(name)) % 360; sa = 0.55; }
    const dk = darkUI();
    el.style.setProperty('--a1', hsl(hu, sa, dk ? 0.34 : 0.82));
    el.style.setProperty('--a2', hsl(hu + 35, sa * 0.9, dk ? 0.24 : 0.88));
    el.style.setProperty('--a3', hsl(hu - 20, sa * 0.8, dk ? 0.13 : 0.92));
    el.style.setProperty('--ao', dk ? '.55' : '.35');
    barsApp = [hslHex(hu + 8, sa * 0.75, dk ? 0.19 : 0.88), hslHex(hu - 20, sa * 0.8, dk ? 0.08 : 0.93)]; paintBars();
    if (el.children.length < 2) el.replaceChildren(h('i'), h('i'));
    const [a, b] = ambLayer ? [el.children[1], el.children[0]] : [el.children[0], el.children[1]];
    b.style.backgroundImage = bl ? 'url("' + bl.a + '")' : 'none';
    b.classList.toggle('on', !!bl); a.classList.remove('on');
    ambLayer ^= 1;
  })().catch(() => {});
}
function openFull() { if (fullOpen) return; fullOpen = true; document.documentElement.classList.add('fullon'); const el = $('full'); el.style.transform = ''; el.classList.add('open'); renderFull(true); updateBack(); haptic('light'); paintBars(); }
function closeFull() { if (sceneOn) sceneClose(); if (!fullOpen) return; fullOpen = false; setQueueDepth(false); document.documentElement.classList.remove('fullon'); closeVolPop(); const el = $('full'); el.style.transition = ''; el.style.transform = ''; el.classList.remove('open'); updateBack(); paintBars(); }
// Жесты полного плеера (палец): вниз — свернуть, обложку влево/вправо — следующий/предыдущий.
// Текст песни и очередь листаются как обычно — жесты там не ловим.
function fullGestures(el) {
  let st = null, blockTill = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !fullOpen || e.target.closest('.sk,.queue,.lyr,input,.volpop')) return;
    const cw = e.target.closest('.fp-cw');
    st = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, ax: '', cw };
  });
  el.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!st.ax && Math.hypot(dx, dy) > 8) st.ax = Math.abs(dx) > Math.abs(dy) ? (st.cw ? 'x' : '-') : dy > 0 ? 'y' : '-';
    if (st.ax === 'x') { st.cw.style.transition = 'none'; st.cw.style.transform = 'translateX(' + dx + 'px) rotate(' + dx / 40 + 'deg)'; st.cw.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 600)); }
    else if (st.ax === 'y') { document.documentElement.classList.remove('fullon'); el.style.transition = 'none'; el.style.transform = 'translateY(' + Math.max(0, dy) + 'px)'; }
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y, dt = Math.max(1, performance.now() - st.t), s = st;
    st = null;
    if (s.ax === 'x' || s.ax === 'y') blockTill = Date.now() + 400; // после жеста кнопка под пальцем не нажимается
    if (s.ax === 'x') {
      const w = s.cw.offsetWidth, ok = e.type === 'pointerup' && (Math.abs(dx) > w * 0.25 || (Math.abs(dx) / dt > 0.5 && Math.abs(dx) > 40));
      s.cw.style.transition = 'transform .18s ease-in, opacity .18s';
      if (ok && dx > 0 && P.qi <= 0) { s.cw.style.transform = ''; s.cw.style.opacity = ''; return; }
      if (ok) {
        haptic('light');
        s.cw.style.transform = 'translateX(' + (dx < 0 ? -1 : 1) * (w + 60) + 'px) rotate(' + (dx < 0 ? -8 : 8) + 'deg)'; s.cw.style.opacity = '0';
        setTimeout(() => { if (dx < 0) { swipeDir = 'l'; next(); } else { swipeDir = 'r'; if (!prevTrack()) renderFull(true); } }, 150);
      } else { s.cw.style.transform = ''; s.cw.style.opacity = ''; }
    } else if (s.ax === 'y') {
      el.style.transition = '';
      if (e.type === 'pointerup' && (dy > 140 || (dy / dt > 0.6 && dy > 50))) { haptic('light'); closeFull(); }
      else { el.style.transform = ''; document.documentElement.classList.add('fullon'); }
    }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('click', (e) => { if (Date.now() < blockTill) { e.stopPropagation(); e.preventDefault(); } }, true);
}
// «⋯» полного плеера: всё, что раньше теснилось рядом с названием и наверху
function fullMenu(t) {
  haptic('light');
  const l = sleepLeft();
  sheet(t, [
    ['📻 Радио по треку', () => { playContext({ type: 'radio', id: t.key, title: 'Радио: ' + t.t }); toast('Радио: ' + t.t); }],
    ['В плейлист…', () => choosePlaylist(t)],
    ['↗ Поделиться', () => share('t', t.key, '«' + t.t + '» — ' + artName(t))],
    tg ? ['⬇️ Скачать файлом', () => sendFile(t)] : null,
    [l > 0 ? 'Таймер сна: ' + Math.ceil(l / 60000) + ' мин' : l === -1 ? 'Таймер сна: в конце трека' : 'Таймер сна…', sleepMenu, '', 'timer'],
    ...banItems(t),
    ...(t.ars || [t.an]).slice(0, 4).map((k) => C.artists.has(k) ? ['Артист: ' + C.artists.get(k).name, () => go('artist', { an: k })] : null),
    t.al ? ['Альбом: ' + t.al.title, () => go('album', { key: t.al.key })] : null,
  ], 'Сейчас играет');
}
// Название, которое не влезает, медленно проезжает туда-обратно
function marquee(box) {
  requestAnimationFrame(() => {
    const s = box.firstChild;
    if (!s || !box.isConnected) return;
    const over = s.scrollWidth - box.clientWidth;
    box.classList.toggle('mq', over > 4);
    if (over > 4) { box.style.setProperty('--mq', -over + 'px'); box.style.setProperty('--mqt', Math.max(6, over / 18 + 4) + 's'); }
  });
}
// крупная обложка поверх обычной — как придёт (обычная видна сразу)
function bigCover(el, x) {
  if (!x || !hasCover(x)) return el;
  coverBigUrl(x).then((u) => { if (u && el.isConnected && !el.dataset.own) { el.style.backgroundImage = 'url(' + u + ')'; el.classList.add('has'); } });
  return el;
}
function renderFull(force) {
  if (!fullOpen) return;
  const t = current();
  if (!t) return closeFull();
  const el = $('full');
  const wide = wideNow;
  const pn = wide ? wpane : pane;
  setQueueDepth(pn === 'q');
  if (force || el.dataset.k !== t.key || el.dataset.q !== pn || el.dataset.w !== winMode) {
    const changed = !!el.dataset.k && el.dataset.k !== t.key;
    // очередь перерисовывается целиком (перетащили, убрали трек) — прокрутку сохраняем, иначе список прыгает наверх
    const oq = pn === 'q' && el.dataset.q === 'q' ? el.querySelector('.queue') : null, qTop = oq ? oq.scrollTop : 0;
    el.dataset.k = t.key; el.dataset.q = pn; el.dataset.w = winMode;
    shownPane = pn;
    el.classList.toggle('wide', wide); el.classList.toggle('pn', !wide && !!pn);
    const ci = ctxInfo();
    const ar = artistByKey(t.pa || t.an);
    const setPane = (p) => () => {
      haptic('light');
      if (wide) { wpane = p; store.set('wpane', p); } else pane = pane === p ? '' : p;
      renderFull(true);
    };
    const cw = h('div', { class: 'fp-cw' + (changed ? ' in-' + (swipeDir || 'f') : '') }, bigCover(cover(t, 'fp-cov'), t));
    const meta = h('div', { class: 'fp-meta' },
      h('div', { class: 'mid' }, h('div', { class: 'fp-t' }, h('span', null, t.t)),
        h('div', { class: 'fp-a' },
          h('span', { class: ar ? 'a' : '', onclick: ar ? () => go('artist', { an: ar.an }) : null }, artName(t)),
          t.al ? h('span', { class: 'al', onclick: () => go('album', { key: t.al.key }) }, ' · ' + t.al.title) : null)),
      likeBtn(t, 30, 'fp-like'));
    const ctl = h('div', { class: 'fp-ctl' },
      ibtn('shuffle', () => { setShuffle(!P.shuffle); haptic('light'); renderFull(true); renderMini(true); }, P.shuffle ? 'acc' : 'dim', 26, 'Перемешка'),
      ibtn('prev', () => { swipeDir = 'r'; prev(); }, '', 40, 'Назад'),
      h('button', { class: 'ib big', id: 'fpPlay', 'aria-label': 'Играть/пауза', onclick: toggle }),
      ibtn('next', () => { swipeDir = 'l'; next(); }, '', 40, 'Вперёд'),
      h('button', { class: 'ib ' + (P.repeat !== 'off' ? 'acc' : 'dim'), 'aria-label': 'Повтор', onclick: () => { cycleRepeat(); renderFull(true); renderMini(true); } }, icon('repeat', 26), P.repeat === 'one' ? h('small', null, '1') : null));
    const bot = h('div', { class: 'fp-bot' },
      ibtn('lyr', setPane('ly'), pn === 'ly' ? 'acc' : 'dim', 24, 'Текст песни'),
      h('div', { class: 'fp-bc' }, h('button', { class: 'ib sleepb dim', id: 'fpSleep', 'aria-label': 'Таймер сна', onclick: sleepMenu }), canVolume() ? volPop() : null),
      ibtn('list', setPane('q'), pn === 'q' ? 'acc' : 'dim', 24, 'Очередь'));
    const sk = h('div', { class: 'fp-seek' }, seekBar(), h('div', { class: 'fp-times' }, h('span', { class: 'skc' }, '0:00'), h('span', { class: 'fp-load', id: 'fpLoad' }), h('span', { class: 'skd' }, fmtDur(t.d))));
    const topBar = h('div', { class: 'fp-top' }, ibtn('down', closeFull, '', 30, 'Свернуть'), pcNow ? pipBtn() : null,
      h('div', { class: 'fp-ctx' + (ci.go ? ' go' : ''), onclick: ci.go }, h('div', { class: 'ts' }, ctxLabel()), h('b', null, ci.title)),
      pcNow ? ibtn('scene', openScene, 'fp-sc', 24, 'Живая сцена (клавиша F)') : null,
      ibtn('more', () => fullMenu(t), '', 26, 'Ещё'));
    const paneEl = pn === 'q' ? queueView() : pn === 'ly' ? lyricsView(t) : null;
    if (wide) fill(el, topBar, h('div', { class: 'fp-cols' }, h('div', { class: 'fp-l' }, cw, meta, sk, ctl, bot), h('div', { class: 'fp-r' }, paneEl)));
    else fill(el, topBar, paneEl || cw, meta, sk, ctl, bot);
    marquee(el.querySelector('.fp-t'));
    closeVolPop();
    if (qTop) { const nq = el.querySelector('.queue'); if (nq) nq.scrollTop = qTop; }
    tick();
  }
  sleepIcon();
  el.classList.toggle('paused', audio.paused && !P.loading);
  $('fpPlay').replaceChildren(P.loading ? h('div', { class: 'spin big' }) : icon(audio.paused ? 'play' : 'pause', 44));
  $('fpLoad').textContent = P.loading ? (P.lvl ? 'Выравниваю громкость ' : 'Загрузка ') + Math.round(P.progress * 100) + '%' : P.partial ? 'докачивается ' + Math.round(P.progress * 100) + '%' : '';
}
// живая сцена (scene.js) — поверх полного плеера
function openScene() { if (!current()) return; if (!fullOpen) openFull(); closeVolPop(); sceneOpen(); }
// «Вечер с альбомом» (evening.js): поверх всего, с пластинкой
function openEve(a) { if (!pcNow) return; if (!a || !a.tracks || !a.tracks.length) { toast('Эта песня не из альбома'); return; } closeVolPop(); closeSheet(); if (sceneOn) sceneClose(); eveOpen(a); }
if (pcNow) eveInit({
  icon, ibtn, likeBtn, seekBar, volPop, cover, bigCover, openUrl: (u) => { if (tg && tg.openLink) tg.openLink(u); else window.open(u, '_blank'); },
  busy: () => !!(vpop && vpop.classList.contains('open')) || sheetOpen,
  onToggle: () => { closeVolPop(); paintBars(); tick(); },
  tint: (hu, sa) => { const c = hslHex(hu, sa * 0.5, 0.085); barsScene = [c, hslHex(hu, sa * 0.4, 0.05)]; paintBars(); },
});
if (pcNow) sceneInit({
  icon, ibtn, likeBtn, seekBar, volPop, cover, bigCover, pipBtn,
  ctx: () => ctxInfo().title, busy: () => !!(vpop && vpop.classList.contains('open')) || sheetOpen,
  onToggle: () => { closeVolPop(); paintBars(); tick(); },
  tint: (hu, sa) => { const c = hslHex(hu, sa * 0.6, 0.12), d = hslHex(hu, sa * 0.5, 0.06); barsScene = [c, d]; document.documentElement.style.setProperty('--s1', c); paintBars(); },
});
// виджет поверх всех окон (widget.js)
function pipBtn(cls = '', sz = 24) { return ibtn('pip', () => widgetToggle(), 'pipb ' + cls + (widgetOn() ? ' acc' : ''), sz, 'Виджет поверх окон (клавиша W)'); }
if (pcNow) widgetInit({
  icon, like: toggleLike, open: () => { if (!fullOpen) openFull(); },
  onToggle: (on) => document.querySelectorAll('.pipb').forEach((b) => b.classList.toggle('acc', on)),
  again: () => toast('Нажмите ещё раз — откроется другим способом'),
  fail: () => toast(ownApp || !tg ? 'Этот браузер не умеет окошко поверх других. Попробуйте Edge или Chrome' : 'Внутри Telegram не вышло. В Vinyl, установленном на компьютер, виджет работает'),
});
// таймер сна: луна в полноэкранном плеере, рядом — сколько осталось
function sleepIcon() {
  const b = $('fpSleep');
  if (!b) return;
  const l = sleepLeft();
  b.classList.toggle('acc', l !== 0); b.classList.toggle('dim', l === 0);
  fill(b, icon('moon', 24), l > 0 ? h('small', null, String(Math.ceil(l / 60000))) : l === -1 ? h('small', null, '♪') : null);
}
function sleepMenu() {
  haptic('light');
  const l = sleepLeft();
  const set = (m, txt) => () => { setSleep(m); toast(txt); };
  sheet(l > 0 ? 'Таймер сна: осталось ' + Math.ceil(l / 60000) + ' мин' : l === -1 ? 'Таймер сна: в конце трека' : 'Таймер сна', [
    ...[15, 30, 45, 60, 90].map((m) => [m + ' минут', set(m, 'Пауза через ' + m + ' мин'), '', 'timer']),
    ['В конце трека', set(-1, 'Пауза в конце этого трека'), '', 'disc'],
    l !== 0 ? ['Выключить таймер', set(0, 'Таймер сна выключен'), 'danger'] : null,
  ]);
}
setInterval(() => { if (fullOpen) sleepIcon(); }, 15000);
onSleep(sleepIcon);
// Компьютер: музыку можно бросить в любое место окна
function takeFiles(files) {
  if (!C.full) { toast('Каталог ещё открывается — бросьте через пару секунд'); return; }
  const n = addFiles(files);
  if (n < 0) { toast('Останавливаю прошлое — ещё пару секунд'); return; }
  if (!n) { toast('Здесь нет музыки: нужны FLAC, MP3, M4A'); return; }
  haptic('medium');
  if (top().v !== 'addmusic') go('addmusic');
}
function dropZone() {
  let el = null, n = 0;
  const has = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const hide = () => { n = 0; if (el) { el.remove(); el = null; } };
  addEventListener('dragenter', (e) => { if (!has(e) || !ownerNow()) return; e.preventDefault(); n++; if (!el) { el = h('div', { class: 'am-over' }, h('div', null, icon('note', 44), h('b', null, 'Отпустите — добавлю в вашу музыку'))); document.body.appendChild(el); } });
  addEventListener('dragover', (e) => { if (!has(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = ownerNow() ? 'copy' : 'none'; });
  addEventListener('dragleave', (e) => { if (has(e) && --n <= 0) hide(); });
  addEventListener('drop', (e) => { if (!has(e)) return; e.preventDefault(); hide(); if (ownerNow()) dropped(e.dataTransfer).then(takeFiles); });
}
dropZone();
// закрывают плеер посреди добавления — переспросить
let addAsk = false;
onAdd(() => {
  if (addAsk === addJob.active) return;
  addAsk = addJob.active && !addJob.inbox; if (addJob.active && !addAsk) { addAsk = true; if (top().v !== 'addmusic') toast('Раскладываю пересланное: ' + plural(addJob.reading, 'песня', 'песни', 'песен')); return; }
  try { if (tg && tg.initData && tg.isVersionAtLeast('6.2')) { if (addAsk) tg.enableClosingConfirmation(); else tg.disableClosingConfirmation(); } } catch (e) {}
  if (!addAsk && addJob.done && top().v !== 'addmusic') toast('Добавлено: ' + plural(addJob.done, 'трек', 'трека', 'треков'));
});
addEventListener('beforeunload', (e) => { if (addJob.active && !addJob.inbox) e.preventDefault(); });
function queueView() {
  const box = h('div', { class: 'queue' });
  const nowT = current();
  box.append(h('h2', null, 'Сейчас'), trackRowQ(nowT, P.qi, true));
  const up = P.queue.slice(P.qi + 1, P.qi + 60);
  const man = up.filter((x) => x.manual).length;
  if (man) box.append(h('h2', null, 'В очереди'));
  up.forEach((x, j) => {
    const i = P.qi + 1 + j;
    if (j === man) box.append(h('h2', null, 'Далее' + (P.ctx ? ': ' + (P.ctx.title || '') : '') + (P.shuffle ? ' (перемешка)' : '')));
    box.append(trackRowQ(x.t, i));
  });
  // строки «далее» — с ручкой; индексы строк с ручкой = P.qi+1+номер
  return dragRows(box, (from, to) => { moveInQueue(P.qi + 1 + from, P.qi + 1 + to); renderFull(true); });
}
// ---------- текст песни ----------
// Синхронный текст: звучащая строка подсвечена и сама уезжает в середину; нажатие на строку — перемотка к ней.
// Если человек сам листает текст, автопрокрутка ждёт 4 с.
onLyrics((k) => { if (lyr && lyr.key === k && lyr.again) lyr.again(); });
let lyr = null; // { key, lines, els, on, box, touched }
function lyricsView(t) {
  const box = h('div', { class: 'lyr' }, h('div', { class: 'lyr-msg' }, h('div', { class: 'spin' }), 'Ищу текст…'));
  lyr = { key: t.key, lines: null, els: null, on: -2, box, touched: 0 };
  const st = lyr;
  const mark = () => { st.touched = Date.now(); };
  box.addEventListener('touchstart', mark, { passive: true }); box.addEventListener('wheel', mark, { passive: true });
  const ar = artistByKey(t.pa || t.an);
  const names = [...new Set([t.a, ar && ar.name].filter(Boolean))];
  const foot = (ai) => h('div', { class: 'lyr-src' }, ai === 2 ? 'Слова и время записал компьютер на слух' : ai ? 'Текст: LRCLIB · время строк расставил компьютер' : 'Тексты: LRCLIB');
  const show = () => getLyrics(t, names).then((v) => {
    if (lyr !== st || !box.isConnected) return;
    if (v.s && v.s.length) {
      st.lines = v.s;
      st.els = v.s.map(([sec, txt], i) => h('div', { class: 'ln' + (txt ? '' : ' gap'), onclick: () => { haptic('light'); seek(sec); if (audio.paused && !P.loading) toggle(); st.touched = 0; lyrTick(true); } }, txt || '♪'));
      fill(box, h('div', { class: 'lyr-pad' }), v.ai === 2 ? h('div', { class: 'lyr-ear' }, 'Распознано на слух — возможны ошибки') : null, st.els, h('div', { class: 'lyr-pad' }), foot(v.ai));
      lyrTick(true);
    } else if (v.p) fill(box, h('div', { class: 'lyr-plain' }, v.p), h('div', { class: 'lyr-note' }, 'Текст без разметки по времени — листайте сами'), foot());
    else if (wideNow) { // компьютер: обложка и так слева — вместо пустой половины экрана показываем, что дальше
      const q = queueView();
      q.prepend(h('div', { class: 'lyr-none' }, v.i ? 'Инструментал — без слов' : 'Текст этой песни не нашёлся'));
      box.replaceWith(q);
    } else fill(box, h('div', { class: 'lyr-msg' }, cover(t, 'lyr-cov'), v.i ? '🎼 Инструментал — без слов' : 'Текст этой песни не нашёлся'), foot());
  }, (e) => {
    if (lyr !== st || !box.isConnected) return;
    log('текст: не загрузился — ' + (e && e.message));
    fill(box, h('div', { class: 'lyr-msg' }, 'Не удалось загрузить текст. Нет сети?', h('button', { class: 'btn', onclick: () => { fill(box, h('div', { class: 'lyr-msg' }, h('div', { class: 'spin' }), 'Ищу текст…')); show(); } }, 'Ещё раз')));
  });
  st.again = show;
  show();
  return box;
}
function lyrTick(force) {
  const st = lyr;
  if (!st || !st.lines || !fullOpen || shownPane !== 'ly' || !st.box.isConnected) return;
  const i = lineAt(st.lines, posNow() + 0.25);
  if (i === st.on && !force) return;
  if (st.els[st.on]) st.els[st.on].classList.remove('on');
  st.on = i;
  st.els.forEach((e, j) => e.classList.toggle('past', j < i));
  const el = st.els[i];
  // ещё до первой строки (начало трека, повтор, «назад») — текст к началу, а не застрявший на середине
  if (!el) { if (force || Date.now() - st.touched > 4000) st.box.scrollTo({ top: 0, behavior: force ? 'auto' : 'smooth' }); return; }
  el.classList.add('on');
  if (Date.now() - st.touched > 4000) st.box.scrollTo({ top: el.offsetTop - st.box.clientHeight * 0.38, behavior: force ? 'auto' : 'smooth' });
}
function trackRowQ(t, i, isNow) {
  return h('div', { class: 'row' + (isNow ? ' on' : ''), onclick: () => { if (!isNow) playAt(i); } }, cover(t, 'sm'),
    h('div', { class: 'mid' }, h('div', { class: 'tt' }, t.t), h('div', { class: 'ts' }, artName(t))),
    isNow ? null : ibtn('x', (e) => { e.stopPropagation(); removeFromQueue(i); renderFull(true); }, 'more', 20, 'Убрать'),
    isNow ? null : gripEl());
}
function tick() {
  const t = current();
  const d = audio.duration || (t ? t.d : 0);
  const f = $('miniFill');
  if (f) f.style.width = (d ? (posNow() / d) * 100 : 0) + '%';
  if (!seeking && (fullOpen || winMode)) {
    setSeekP(d ? posNow() / d : 0);
    const cur = fmtDur(posNow()), dd = fmtDur(d);
    document.querySelectorAll('.skc').forEach((x) => { if (x.textContent !== cur) x.textContent = cur; });
    document.querySelectorAll('.skd').forEach((x) => { if (x.textContent !== dd) x.textContent = dd; });
    // сколько файла уже есть, пока он качается
    const b = P.loading || P.partial ? Math.round(P.progress * 100) + '%' : '0%';
    document.querySelectorAll('.sk').forEach((x) => x.style.setProperty('--b', b));
  }
  lyrTick();
}
// Играющая строка: название цветом и «эквалайзер» вместо номера или поверх обложки (пляшет, пока играет)
const eqEl = () => h('i', { class: 'eq' }, h('b'), h('b'), h('b'));
function markPlaying() {
  const t = current();
  document.querySelectorAll('#views .row.on').forEach((r) => { r.classList.remove('on'); const q = r.querySelector('.eq'); if (q) q.remove(); });
  if (t) document.querySelectorAll('#views .row[data-k="' + t.key + '"]').forEach((r) => { r.classList.add('on'); const c = r.firstElementChild; if (c && (c.classList.contains('num') || c.classList.contains('cov'))) c.append(eqEl()); });
}

// ---------- стекло и нагрев ----------
// Настоящее размытие (backdrop-filter) — только у неподвижных небольших панелей: нижняя, строка поиска, меню ⋯.
// Содержимое проезжает под нижней панелью, поэтому списку нужен отступ снизу на её высоту (--dk).
let dockH = 0;
const glassOn = () => store.get('glass') !== '0';
function glassApply(slow) { document.documentElement.classList.toggle('noglass', !glassOn() || !!slow); }
function watchDock() {
  const d = $('dock');
  if (!d) return;
  const upd = () => {
    const bar = wideNow ? $('mini') : d;
    dockH = bar.offsetHeight ? Math.ceil(viewsEl.getBoundingClientRect().bottom - bar.getBoundingClientRect().top) : 0;
    viewsEl.style.setProperty('--dk', dockH + 'px');
  };
  const ro = new ResizeObserver(upd);
  ro.observe(d); ro.observe($('mini')); ro.observe(viewsEl);
  upd();
}
// Экран не трогают 25 с — бегущие волны и «эквалайзеры» замирают: музыка играет, а экрану рисовать нечего.
// Касание или новая песня — снова движутся
let idleT = 0;
function wake() {
  const c = document.documentElement.classList;
  if (c.contains('idle')) c.remove('idle');
  clearTimeout(idleT); idleT = setTimeout(() => c.add('idle'), 25000);
}
// Режим энергосбережения iPhone ограничивает страницу 30 кадрами в секунду. Меряем во время прокрутки (не чаще раза
// в минуту): два раза подряд медленно — размытие выключаем до следующего быстрого замера
let fpsAt = 0, slowN = 0;
function fpsProbe() {
  if (!glassOn() || Date.now() - fpsAt < (slowN === 1 ? 5000 : 60000)) return;
  fpsAt = Date.now();
  const d = []; let p = 0;
  const f = (t) => {
    if (p) d.push(t - p);
    p = t;
    if (d.length < 40) { requestAnimationFrame(f); return; }
    const m = d.sort((a, b) => a - b)[20];
    if (m > 1000) return; // свернули посреди замера
    const was = slowN;
    slowN = m > 28 ? Math.min(2, slowN + 1) : 0;
    if (slowN === 2 && was < 2) log('стекло: экран рисуется ' + Math.round(1000 / m) + ' к/с (энергосбережение?) — размытие выключено');
    else if (was === 2 && !slowN) log('стекло: снова ' + Math.round(1000 / m) + ' к/с — размытие включено');
    glassApply(slowN === 2);
  };
  requestAnimationFrame(f);
}
function glassBox() {
  const b = h('input', { type: 'checkbox', onchange: (e) => { store.set('glass', e.target.checked ? '1' : '0'); slowN = 0; glassApply(false); } });
  b.checked = glassOn();
  return h('label', { class: 'kv' }, b, ' Стеклянные панели (размытие)');
}

// ---------- запуск ----------
let backend = null, wideT = null;
export function startUI(b) {
  backend = b;
  viewsEl = $('views');
  viewsEl.addEventListener('scroll', () => { const on = viewsEl.scrollTop > 4; if (on !== viewsEl.classList.contains('scr')) viewsEl.classList.toggle('scr', on); fpsProbe(); }, { passive: true });
  glassApply(false); watchDock(); wake();
  for (const ev of ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'keydown']) window.addEventListener(ev, wake, { capture: true, passive: true });
  $('tabs').replaceChildren(...[['home', 'home', 'Главная'], ['search', 'search', 'Поиск'], ['library', 'lib', 'Медиатека']].map(([t, ic, n]) =>
    h('button', { 'data-t': t, onclick: () => switchTab(t) }, icon(ic, 24), h('span', null, n))));
  if (pcNow) deskInit({
    wide: () => wideNow, where: top, ibtn, icon, back,
    open: (v, args) => { if (v === 'settings' && top().v === 'settings') return; if (tab !== 'library' && v !== 'settings') { top().scroll = viewsEl.scrollTop; tab = 'library'; } if (v !== 'settings') stacks[tab].length = 1; go(v, args); },
    search: () => { closeFull(); if (tab !== 'search' || stacks.search.length > 1) { stacks.search.length = 1; switchTab('search'); } setTimeout(() => { searchInput.focus(); searchInput.select(); }, 60); },
    launch: (g) => {
      if (g === 'search') { switchTab('search'); setTimeout(() => searchInput.focus(), 60); }
      else if (g === 'wave') { if (P.ctx && P.ctx.type === 'wave' && current()) { if (audio.paused) toggle(); } else playContext({ type: 'wave', title: 'Моя волна' }); }
      else if (likedTracks().length) playContext({ type: 'likes', title: 'Любимое' }, null, { shuffle: true });
    },
    lists: sideLists,
  });
  if (tg && tg.BackButton) tg.BackButton.onClick(back);
  if (ownApp) edgeBack();
  onNotice(toast);
  onInstall(() => { if (top().v === 'home') rerender(false); });
  for (const ev of ['online', 'offline']) window.addEventListener(ev, () => { if (top().v === 'home' && !fullOpen && !sheetOpen) rerender(false); });
  let pend = null;
  onCatalog(() => { clearTimeout(pend); pend = setTimeout(() => { rerender(true); side(); }, 150); });
  if (pcNow) onOffline(() => side());
  onStage((text) => { const el = viewsEl.querySelector('[data-sub="stage"]'); if (el) el.textContent = text; });
  // латиница для поиска досчиталась — повторяем поиск, если он был неполным
  onWarm(() => { if (top().v === 'search' && lastSearchPartial && searchInput && searchInput.value.trim()) runSearch(); });
  onLib(() => { clearTimeout(pend); pend = setTimeout(() => { rerender(false); side(); }, 50); });
  let lastMark = null;
  onPlayer(() => {
    renderMini(); renderFull(); sceneTrack(); eveTrack(); widgetTick();
    const c = current(); if (c !== lastMark) { lastMark = c; markPlaying(); swipeDir = ''; }
    document.documentElement.classList.toggle('playing', !!c && !audio.paused && !P.loading);
    syncPlayBtns(); syncWave();
  });
  wideCheck();
  window.addEventListener('resize', () => { clearTimeout(wideT); wideT = setTimeout(wideCheck, 120); });
  fullGestures($('full'));
  audio.addEventListener('timeupdate', tick);
  // iOS: после того как клавиатура спряталась, страница иногда остаётся сдвинутой или не перерисованной
  // (виден пустой экран) — возвращаем на место и заставляем перерисовать
  if (window.visualViewport) {
    let vh = window.visualViewport.height;
    window.visualViewport.addEventListener('resize', () => {
      const nh = window.visualViewport.height;
      if (nh > vh + 80) {
        setTimeout(() => {
          window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0;
          const app = $('app'); app.style.transform = 'translateZ(0)';
          requestAnimationFrame(() => { app.style.transform = ''; });
        }, 60);
      }
      vh = nh;
    });
  }
  render();
}
