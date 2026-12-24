// Тексты, которые разметил ПК (vinyl-player/indexer/lyr.mjs): у песни в LRCLIB нет разметки — видеокарта нашла, когда
// поётся каждая строка (m: 1), или записала слова на слух (m: 2 — показываем с пометкой).
// Файл вида `ly` в «Vinyl · каталог»: gzip, первая строка — заголовок, дальше по песне в строке:
// {n: ключ песни (songKey), d: длительность, m, s: [[сек, строка]…]}. Подходит к любой копии той же записи (±2 с).
// Храним файл как есть (kv `lyai`, предел — LYR_MAX на ПК и BYTES_MAX здесь); в памяти — только ключи и последняя песня.
import { db } from './db.js';
import { log } from './util.js';
import { songKey } from './lyrmatch.js';

const BYTES_MAX = 8 * 1048576;
let cur = null, ready = null; // cur: { id, bytes, keys: Map(ключ → [номера строк]) }
const lis = new Set();
export const onAi = (f) => { lis.add(f); };
const linesOf = async (bytes) => (await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).split('\n');
async function open(id, bytes) {
  const ls = await linesOf(bytes), keys = new Map();
  if (JSON.parse(ls[0]).v !== 1) throw new Error('формат не тот');
  for (let i = 1; i < ls.length; i++) {
    const m = /^\{"n":("(?:[^"\\]|\\.)*"),"d":(\d+)/.exec(ls[i]); if (!m) continue;
    const k = JSON.parse(m[1]), a = keys.get(k); if (a) a.push([i, +m[2]]); else keys.set(k, [[i, +m[2]]]);
  }
  cur = { id, bytes, keys };
}
function load() {
  return ready || (ready = (async () => {
    if (typeof DecompressionStream === 'undefined') return;
    try { const x = await db.get('kv', 'lyai'); if (x && x.bytes && !cur) await open(x.id, x.bytes); } catch (e) { log('тексты от ПК: ' + e.message); }
  })());
}
// новый файл в «Vinyl · каталог» — скачать и запомнить вместо старого
export async function syncAi(files, download) {
  const f = files.filter((x) => x.kind === 'ly' && x.v === 1).sort((a, b) => b.id - a.id)[0];
  if (!f || !download || f.bytes > BYTES_MAX || typeof DecompressionStream === 'undefined') return;
  await load();
  if (cur && cur.id === f.id) return;
  try {
    const bytes = await download(f.id, () => {});
    await open(f.id, bytes);
    await db.put('kv', 'lyai', { id: f.id, bytes });
    log('тексты от ПК: песен ' + (f.n || 0) + ' (' + Math.round(bytes.length / 1024) + ' КБ)');
    lis.forEach((x) => x());
  } catch (e) { log('тексты от ПК: ' + (e.errorMessage || e.message)); }
}
// сброс каталога: файл скачается заново
export async function dropAi() { cur = null; await db.del('kv', 'lyai'); }
// → {m, s} или null
let last = { k: '', v: null };
export async function aiFind(t, names) {
  await load();
  if (!cur || !t.d) return null;
  for (const a of names) {
    const hit = (cur.keys.get(songKey(a, t.t)) || []).map((x) => [Math.abs(x[1] - t.d), x[0]]).filter((x) => x[0] <= 2).sort((x, y) => x[0] - y[0])[0];
    if (!hit) continue;
    const k = cur.id + ':' + hit[1];
    if (last.k !== k) { try { last = { k, v: JSON.parse((await linesOf(cur.bytes))[hit[1]]) }; } catch (e) { return null; } }
    return last.v;
  }
  return null;
}
