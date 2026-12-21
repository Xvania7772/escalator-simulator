// Статистика прослушиваний: нужна и плееру (умная перемешка), и подборкам
import { store, ukey } from './util.js';

export const hist = store.json(ukey('hist'), []);        // последние сыгранные ключи (дослушаны ≥30 с)
export const skips = store.json(ukey('skips'), {});      // ключ -> сколько раз пропущен в первые 30 с
export const plays = store.json(ukey('plays'), {});      // ключ -> сколько раз дослушан до конца
export const lastPlayed = store.json(ukey('lastp'), {}); // ключ -> когда последний раз играл (unix, с)
export const histT = store.json(ukey('histT'), []);     // когда (unix, с) — по тем же местам, что hist (у старых записей нет)
// Итоги по месяцам: {'2026-12': {s: секунд слушали, n: прослушиваний, t: {ключ трека: раз}, a: {артист: раз}}, _s: с какого времени считаем}
export const mon = store.json(ukey('mon'), {});
export const statsVer = { v: 0 };
const MON_KEEP = 24, MON_T = 300, MON_A = 150;  // ≤ 24 месяца, в месяце ≤ 300 треков и 150 артистов (~10 КБ на месяц)
export const monthKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
function trim(o, max) {
  const ks = Object.keys(o);
  if (ks.length <= max + max / 5) return;
  ks.sort((x, y) => o[y] - o[x]).slice(max).forEach((k) => delete o[k]);
}
function monPrune() {
  const ms = Object.keys(mon).filter((k) => k[0] !== '_').sort();
  while (ms.length > MON_KEEP) delete mon[ms.shift()];
  for (const k of ms) { trim(mon[k].t, MON_T); trim(mon[k].a, MON_A); }
}
const monNow = () => { const k = monthKey(); if (!mon._s) mon._s = Math.floor(Date.now() / 1000); return mon[k] || (mon[k] = { s: 0, n: 0, t: {}, a: {} }); };
// секунды слушания копятся в памяти и пишутся вместе с остальным (или раз в минуту музыки)
let secAcc = 0;
export function addListenSec(sec) {
  if (!(sec > 0 && sec < 5)) return;
  secAcc += sec;
  if (secAcc >= 60) flushSec();
}
export function flushSec() {
  if (secAcc < 1) return;
  monNow().s += Math.round(secAcc); secAcc = 0;
  store.setJson(ukey('mon'), mon);
}

// localStorage маленький (~5 МБ): помним только последние 5000 треков, иначе он переполнится и всё перестанет сохраняться
const KEEP = 5000;
function prune() {
  const keys = Object.keys(lastPlayed);
  if (keys.length > KEEP + 500) {
    const keep = new Set(keys.sort((a, b) => lastPlayed[b] - lastPlayed[a]).slice(0, KEEP));
    for (const o of [plays, lastPlayed]) for (const k of Object.keys(o)) if (!keep.has(k)) delete o[k];
  }
  const sk = Object.keys(skips);
  if (sk.length > KEEP + 500) { // пропуски без даты: оставляем самые частые
    const keep = new Set(sk.sort((a, b) => skips[b] - skips[a]).slice(0, KEEP));
    for (const k of sk) if (!keep.has(k)) delete skips[k];
  }
}
export function saveStats() {
  if (hist.length > 1500) hist.splice(0, hist.length - 1500);
  if (histT.length > hist.length) histT.splice(0, histT.length - hist.length);
  prune();
  store.setJson(ukey('hist'), hist); store.setJson(ukey('skips'), skips); store.setJson(ukey('plays'), plays); store.setJson(ukey('lastp'), lastPlayed);
  monPrune(); if (secAcc >= 1) { monNow().s += Math.round(secAcc); secAcc = 0; } store.setJson(ukey('histT'), histT); store.setJson(ukey('mon'), mon);
  statsVer.v++;
}
// общая история с другими устройствами человека (libsync.js, statmerge.js)
export function statSnapshot() {
  const t = {}, add = (o, i) => { for (const k of Object.keys(o)) (t[k] || (t[k] = [0, 0, 0]))[i] = o[k]; };
  add(plays, 0); add(lastPlayed, 1); add(skips, 2);
  const off = hist.length - histT.length;
  return { t, h: hist.map((k, i) => [k, i >= off ? histT[i - off] || 0 : 0]) };
}
export function replaceStats(s) {
  const put = (o, i) => { for (const [k, v] of Object.entries(s.t)) if (v[i]) o[k] = v[i]; };
  put(plays, 0); put(lastPlayed, 1); put(skips, 2);
  hist.length = 0; histT.length = 0;
  for (const [k, t] of s.h.slice(-1500)) { hist.push(k); histT.push(t); }
  saveStats();
}
export function markListened(key, artists) {
  const now = Math.floor(Date.now() / 1000);
  // у старых записей истории нет времени — выравниваем, чтобы histT[i] относилось к hist[i]
  while (histT.length < hist.length) histT.unshift(0);
  hist.push(key); histT.push(now); lastPlayed[key] = now;
  const m = monNow(); m.n++; m.t[key] = (m.t[key] || 0) + 1;
  for (const a of artists || []) m.a[a] = (m.a[a] || 0) + 1;
  saveStats();
}
export function markFinished(key) { plays[key] = (plays[key] || 0) + 1; lastPlayed[key] = Math.floor(Date.now() / 1000); saveStats(); }
export function markSkipped(key) { skips[key] = (skips[key] || 0) + 1; saveStats(); }

// «Моя волна» по частям («группа», «♥», «подписки», «похожее», «новое»…): сколько треков части дослушали (≥30 с)
// и сколько пропустили в первые 30 с. Старое плавно забывается (×0.97 на каждый трек части — весят ~последние 30–60),
// чтобы доли волны подстраивались под то, что человек слушает сейчас. ~10 частей по два числа (~200 байт)
export const wstat = store.json(ukey('wstat'), {});
export function markPart(part, ok) {
  if (!part) return;
  const x = wstat[part] || (wstat[part] = { ok: 0, sk: 0 });
  x.ok = Math.round(x.ok * 97) / 100; x.sk = Math.round(x.sk * 97) / 100;
  if (ok) x.ok++; else x.sk++;
  store.setJson(ukey('wstat'), wstat);
}
