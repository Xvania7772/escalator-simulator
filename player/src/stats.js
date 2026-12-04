// Статистика прослушиваний: нужна и плееру (умная перемешка), и подборкам
import { store, ukey } from './util.js';

export const hist = store.json(ukey('hist'), []);        // последние сыгранные ключи (дослушаны ≥30 с)
export const skips = store.json(ukey('skips'), {});      // ключ -> сколько раз пропущен в первые 30 с
export const plays = store.json(ukey('plays'), {});      // ключ -> сколько раз дослушан до конца
export const lastPlayed = store.json(ukey('lastp'), {}); // ключ -> когда последний раз играл (unix, с)
export const statsVer = { v: 0 };

export function saveStats() {
  if (hist.length > 1500) hist.splice(0, hist.length - 1500);
  store.setJson(ukey('hist'), hist); store.setJson(ukey('skips'), skips); store.setJson(ukey('plays'), plays); store.setJson(ukey('lastp'), lastPlayed);
  statsVer.v++;
}
export function markListened(key) { hist.push(key); lastPlayed[key] = Math.floor(Date.now() / 1000); saveStats(); }
export function markFinished(key) { plays[key] = (plays[key] || 0) + 1; lastPlayed[key] = Math.floor(Date.now() / 1000); saveStats(); }
export function markSkipped(key) { skips[key] = (skips[key] || 0) + 1; saveStats(); }
