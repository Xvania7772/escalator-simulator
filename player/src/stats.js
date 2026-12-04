// Статистика прослушиваний: нужна и плееру (умная перемешка), и подборкам
import { store, ukey } from './util.js';

export const hist = store.json(ukey('hist'), []);        // последние сыгранные ключи (дослушаны ≥30 с)
export const skips = store.json(ukey('skips'), {});      // ключ -> сколько раз пропущен в первые 30 с
export const plays = store.json(ukey('plays'), {});      // ключ -> сколько раз дослушан до конца
export const lastPlayed = store.json(ukey('lastp'), {}); // ключ -> когда последний раз играл (unix, с)
export const statsVer = { v: 0 };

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
  prune();
  store.setJson(ukey('hist'), hist); store.setJson(ukey('skips'), skips); store.setJson(ukey('plays'), plays); store.setJson(ukey('lastp'), lastPlayed);
  statsVer.v++;
}
export function markListened(key) { hist.push(key); lastPlayed[key] = Math.floor(Date.now() / 1000); saveStats(); }
export function markFinished(key) { plays[key] = (plays[key] || 0) + 1; lastPlayed[key] = Math.floor(Date.now() / 1000); saveStats(); }
export function markSkipped(key) { skips[key] = (skips[key] || 0) + 1; saveStats(); }
