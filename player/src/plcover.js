// Своя обложка плейлиста: фото с телефона, ужатое до 240×240 JPEG (≤ 16 000 символов data-URL).
// Хранится в облаке Telegram (CloudStorage, `pc<id плейлиста>` кусками по 4000 — видно на всех устройствах человека)
// и копией в IndexedDB `kv` (`pc:<id>`), чтобы показывалась сразу. У плейлиста в lib — поле cv (время смены обложки).
// Не больше PC_MAX обложек на человека. См. CACHE.md.
import { db } from './db.js';
import { cloudRead, cloudWrite, cloudRemove } from './cloud.js';

export const PC_MAX = 30;
const SIDE = 240, MAXLEN = 16000;
const mem = new Map(); // id -> {cv, url}

// файл картинки → data-URL JPEG квадратом (обрезка по центру)
export function shrink(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = SIDE;
        const x = c.getContext('2d');
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, SIDE, SIDE);
        let q = 0.8, d = c.toDataURL('image/jpeg', q);
        while (d.length > MAXLEN && q > 0.3) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
        if (d.length > MAXLEN) { c.width = c.height = 160; c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 160, 160); d = c.toDataURL('image/jpeg', 0.6); }
        res(d);
      } catch (e) { rej(e); } finally { URL.revokeObjectURL(u); }
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('не картинка')); };
    img.src = u;
  });
}

export async function saveCover(p, dataUrl) {
  p.cv = Date.now();
  mem.set(p.id, { cv: p.cv, url: dataUrl });
  await db.put('kv', 'pc:' + p.id, { cv: p.cv, url: dataUrl });
  await cloudWrite('pc' + p.id, dataUrl);
}
export async function dropCover(id) {
  mem.delete(id);
  await db.del('kv', 'pc:' + id);
  await cloudRemove('pc' + id);
}
// уже загруженная обложка — сразу, без ожидания
export function coverNow(p) { const m = p.cv && mem.get(p.id); return m && m.cv === p.cv ? m.url : null; }
// → data-URL или null. Сначала память, потом телефон, потом облако (с другого устройства)
export async function coverOf(p) {
  if (!p.cv) return null;
  const m = mem.get(p.id);
  if (m && m.cv === p.cv) return m.url;
  const l = await db.get('kv', 'pc:' + p.id);
  if (l && l.cv === p.cv) { mem.set(p.id, l); return l.url; }
  const u = await cloudRead('pc' + p.id).catch(() => null);
  if (!u || !u.startsWith('data:image/')) return null;
  const e = { cv: p.cv, url: u };
  mem.set(p.id, e);
  db.put('kv', 'pc:' + p.id, e);
  return u;
}
