// Есть ли сеть (отдельно — нужно и загрузкам, и плееру)
import { sleep } from './util.js';

let lies = false; // «сети нет», а Telegram отвечает (бывает на компьютере с VPN) — больше этому не верим
const offline = () => !lies && typeof navigator !== 'undefined' && navigator.onLine === false;
// сеть есть, а до Telegram не достучаться (тоннель, Wi-Fi без интернета) — ставит tg.js после неудачного подключения
let linkDown = false;
export const setLink = (ok) => { linkDown = !ok; };
export const noNet = () => offline();               // телефон сам говорит, что сети нет
export const isOffline = () => offline() || linkDown; // скачать сейчас нечего: играть только то, что в памяти
export const netOk = () => { linkDown = false; if (offline()) lies = true; };
// Сети нет (тоннель, самолёт) — ждём, а не тратим попытки. true — ждали. Телефон иногда ошибается, что сети нет,
// поэтому не дольше maxMs: потом всё равно пробуем
export async function netWait(maxMs = 8000, alive = () => true) {
  if (!offline()) return false;
  const end = Date.now() + maxMs;
  while (offline() && alive() && Date.now() < end) await sleep(250);
  return true;
}
// пауза до повтора; появилась сеть — сразу
export function backoff(ms) {
  if (typeof window === 'undefined') return sleep(ms);
  return new Promise((res) => {
    const done = () => { clearTimeout(t); window.removeEventListener('online', done); res(); };
    const t = setTimeout(done, ms);
    window.addEventListener('online', done);
  });
}
