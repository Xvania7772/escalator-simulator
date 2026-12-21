// Короткий код-приглашение вместо длинной ссылки.
// Длинный код (вход «Vinyl · ссылка») шифруется ключом из короткого кода и кладётся страницей на telegra.ph.
// Сам код нигде не хранится, кроме телефона владельца и тех, кому его дали: без него страница — бессмысленный шифр,
// а найти её можно только по коду (адрес страницы — хеш кода).
// Формат кода: 2 знака — дата создания страницы (её адрес на telegra.ph оканчивается на -ММ-ДД), 9 — случайные.
const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // без 0/O, 1/I/L — чтобы не путать при наборе
const TPH = 'https://api.telegra.ph/';
const ITER = 300000;
const enc = new TextEncoder();

export const isShortCode = (s) => new RegExp('^[' + ABC + ']{11}$').test(normCode(s));
export function normCode(s) { return String(s || '').trim().replace(/^.*(startapp=|[#&?]c=)/, '').replace(/[\s-]/g, '').toUpperCase(); }
export const prettyCode = (c) => c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8);

const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function sha(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function titleOf(secret) { return Array.from((await sha('vinyl-inv-title:' + secret)).slice(0, 6), (x) => x.toString(16).padStart(2, '0')).join(''); }
async function keyOf(secret) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('vinyl-inv-key'), iterations: ITER }, base, { name: 'AES-GCM', length: 128 }, false, ['encrypt', 'decrypt']);
}
function dateChars(path) {
  const m = /-(\d\d)-(\d\d)$/.exec(path);
  if (!m) return null;
  const n = (parseInt(m[1], 10) - 1) * 31 + (parseInt(m[2], 10) - 1);
  return ABC[Math.floor(n / ABC.length)] + ABC[n % ABC.length];
}
function dateOf(dc) {
  const n = ABC.indexOf(dc[0]) * ABC.length + ABC.indexOf(dc[1]);
  return String(Math.floor(n / 31) + 1).padStart(2, '0') + '-' + String((n % 31) + 1).padStart(2, '0');
}
async function tph(method, params) {
  const r = await fetch(TPH + method, { method: 'POST', body: new URLSearchParams(params) });
  const j = await r.json();
  if (!j.ok) throw new Error('telegra.ph: ' + j.error);
  return j.result;
}

// владелец: зашифровать длинный код и выложить. Возвращает { code, path }
export async function publish(longCode, token) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(9)), (x) => ABC[x % ABC.length]).join('');
    const title = await titleOf(secret);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(secret), enc.encode(longCode)));
    const body = new Uint8Array(12 + ct.length); body.set(iv); body.set(ct, 12);
    const page = await tph('createPage', { access_token: token, title, content: JSON.stringify([{ tag: 'p', children: [b64u(body)] }]) });
    const dc = dateChars(page.path);
    // адрес должен быть ровно «заголовок-ММ-ДД», иначе по коду его не найти — пробуем другой код
    if (!dc || page.path !== title + '-' + dateOf(dc)) { await wipe(page.path, token); continue; }
    const code = dc + secret;
    // проверка: читаем так же, как прочтёт телефон родственника
    if ((await resolve(code)) !== longCode) throw new Error('проверка кода не прошла');
    return { code, path: page.path };
  }
  throw new Error('не удалось подобрать адрес страницы');
}
export async function account() { return (await tph('createAccount', { short_name: 'vinyl' })).access_token; }
// «Сменить ссылку»: стираем шифр со страницы (удалять страницы telegra.ph не умеет)
export async function wipe(path, token) {
  try { await tph('editPage', { access_token: token, path, title: '—', content: JSON.stringify([{ tag: 'p', children: ['—'] }]) }); } catch (e) {}
}
// родственник: код → длинный код (или null)
export async function resolve(code) {
  const c = normCode(code);
  if (!isShortCode(c)) return null;
  const secret = c.slice(2);
  const path = (await titleOf(secret)) + '-' + dateOf(c.slice(0, 2));
  const r = await fetch(TPH + 'getPage/' + path + '?return_content=true', { cache: 'no-store' });
  const j = await r.json();
  const txt = j.ok && j.result.content && j.result.content[0] && j.result.content[0].children && j.result.content[0].children[0];
  if (typeof txt !== 'string' || txt.length < 40) return null;
  const body = unb64u(txt);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: body.slice(0, 12) }, await keyOf(secret), body.slice(12));
    return new TextDecoder().decode(pt);
  } catch (e) { return null; }
}
