// Очередь загрузок из Telegram (отдельно от tg.js — чтобы проверять без сети).
// 1) FLOOD_WAIT — ограничение на весь аккаунт плеера (он один на всю семью). Раньше каждый кусок каждой
//    загрузки ждал сам и повторял одновременно с остальными — и снова получал FLOOD (лог A 11.12: 16 с подряд,
//    песня так и не началась). Теперь «Telegram просит подождать» — ждут все загрузки разом.
// 2) Песню, которую ждут прямо сейчас (ctl.isNow()), качают одну: предзагрузка и трек с прошлого раза стоят.
import { sleep } from './util.js';

let floodUntil = 0;
const active = new Set();
export const isNow = (c) => { try { return !!(c.isNow && c.isNow()); } catch (e) { return false; } };
export async function floodGate() { while (Date.now() < floodUntil) await sleep(Math.min(1000, floodUntil - Date.now())); }
// true — это новое ожидание (стоит написать в лог)
export function floodHit(sec) {
  const until = Date.now() + (sec + 1) * 1000;
  const fresh = until > floodUntil + 1500;
  floodUntil = Math.max(floodUntil, until);
  return fresh;
}
export async function waitTurn(ctl) {
  while (!ctl.cancelled && !isNow(ctl) && [...active].some((c) => c !== ctl && isNow(c))) await sleep(250);
}
export function track(ctl) { active.add(ctl); return () => active.delete(ctl); }
// обложки и прочее второстепенное ждут, пока качается песня, которую ждут прямо сейчас (не дольше maxMs):
// иначе десяток обложек главной упирается в тот же лимит Telegram и песня стартует позже
export async function yieldToNow(maxMs = 20000) { const end = Date.now() + maxMs; while (Date.now() < end && [...active].some(isNow)) await sleep(250); }
// Экономная загрузка. Замер 11.12: аккаунту без Premium Telegram даёт выкачать ~40 МБ подряд на полной скорости,
// потом останавливает ВСЕ загрузки на 9–16 с (FLOOD_PREMIUM_WAIT). Попадёт эта пауза на старт песни — «долгая
// загрузка», на конец запаса в потоке — песня встаёт. Поэтому всё, что не нужно прямо сейчас (запас следующих
// треков, трек с прошлого раза, конец текущего, когда он и так далеко впереди), качаем ровным темпом — общим на
// все загрузки: каждый кусок получает своё время. Порция Telegram остаётся на то, что ждут.
export const PACE_MIN = 384 * 1024; // байт/с — втрое быстрее, чем играет обычный FLAC
let paceAt = 0;
export async function paceSlot(bytes, rate, still) {
  const slot = Math.max(Date.now(), paceAt), share = (bytes / rate) * 1000;
  paceAt = slot + share;
  // темп больше не нужен (перемотали, переключили на этот трек) — возвращаем своё время: иначе следующие
  // экономные загрузки ждали бы за ушедших
  while (Date.now() < slot) { if (!still()) { paceAt = Math.max(Date.now(), paceAt - share); return; } await sleep(Math.min(250, slot - Date.now())); }
}
