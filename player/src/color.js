// Цвет обложки: фон полноэкранного плеера и подкраска мини-плеера.
// Картинка ужимается до 20×20, берётся средний цвет с упором на насыщенные пиксели средней яркости
// (чтобы чёрные поля и белые надписи не делали всё серым). Помним до 200 обложек — это просто числа.
const cache = new Map();
const MAX = 200;

function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export const hsl = (h, s, l) => 'hsl(' + Math.round(h) + ',' + Math.round(s * 100) + '%,' + Math.round(l * 100) + '%)';

// то же — «#rrggbb»: Telegram для шапки окна понимает только такую запись
export function hslHex(h, s, l) {
  const k = (n) => (n + (((h % 360) + 360) % 360) / 30) % 12, a = s * Math.min(l, 1 - l);
  return '#' + [0, 8, 4].map((n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0')).join('');
}

// → [оттенок 0–360, насыщенность 0–1] или null
export function coverColor(url) {
  if (!url) return Promise.resolve(null);
  if (cache.has(url)) return cache.get(url);
  const p = new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 20;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0, 20, 20);
        const d = x.getImageData(0, 0, 20, 20).data;
        let R = 0, G = 0, B = 0, W = 0;
        for (let i = 0; i < d.length; i += 4) {
          const [, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]);
          const w = 0.03 + s * Math.max(0, 1 - Math.abs(l - 0.5) * 1.7);
          R += d[i] * w; G += d[i + 1] * w; B += d[i + 2] * w; W += w;
        }
        const [h, s] = rgb2hsl(R / W, G / W, B / W);
        res([h, s]);
      } catch (e) { res(null); }
    };
    img.onerror = () => res(null);
    img.src = url;
  });
  cache.set(url, p);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
  return p;
}

// Заранее размытая обложка для фонов: 32×32 размывается числами один раз, растягивает её уже сам экран.
// Живой CSS-фильтр blur() на весь экран телефон пересчитывал бы на каждый кадр любой анимации — отсюда нагрев.
// → { f: во весь экран (полный плеер, темнее), a: с растворением книзу (фон приложения) } или null
const BN = 32, BR = 3, blurCache = new Map(), BLUR_MAX = 24;
function boxBlur(src, dst, dx, dy) {
  for (let y = 0; y < BN; y++) for (let x = 0; x < BN; x++) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let k = -BR; k <= BR; k++) {
      const X = Math.min(BN - 1, Math.max(0, x + dx * k)), Y = Math.min(BN - 1, Math.max(0, y + dy * k));
      sum += src[(Y * BN + X) * 4 + c];
    }
    dst[(y * BN + x) * 4 + c] = sum / (2 * BR + 1);
  }
}
const canvas = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
export function coverBlur(url) {
  if (!url) return Promise.resolve(null);
  if (blurCache.has(url)) return blurCache.get(url);
  const p = new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      try {
        const s = canvas(BN), x = s.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0, BN, BN);
        const id = x.getImageData(0, 0, BN, BN);
        let a = Float32Array.from(id.data), b = new Float32Array(a.length);
        for (let i = 0; i < 3; i++) { boxBlur(a, b, 1, 0); boxBlur(b, a, 0, 1); }
        const out = (light) => {
          for (let i = 0; i < a.length; i += 4) {
            const g = 0.213 * a[i] + 0.715 * a[i + 1] + 0.072 * a[i + 2];
            for (let c = 0; c < 3; c++) id.data[i + c] = (g + (a[i + c] - g) * 1.55) * light; // насыщенность, яркость
            id.data[i + 3] = 255;
          }
          x.putImageData(id, 0, 0);
          const o = canvas(128), y = o.getContext('2d');
          y.imageSmoothingEnabled = true; y.imageSmoothingQuality = 'high';
          y.drawImage(s, 0, 0, 128, 128);
          return [o, y];
        };
        const f = out(0.6)[0].toDataURL('image/jpeg', 0.9);
        const [o, y] = out(1);
        const gr = y.createLinearGradient(0, 0, 0, 128);
        gr.addColorStop(0.35, '#000'); gr.addColorStop(0.95, 'transparent');
        y.globalCompositeOperation = 'destination-in'; y.fillStyle = gr; y.fillRect(0, 0, 128, 128);
        res({ f, a: o.toDataURL('image/png') });
      } catch (e) { res(null); }
    };
    img.onerror = () => res(null);
    img.src = url;
  });
  blurCache.set(url, p);
  if (blurCache.size > BLUR_MAX) blurCache.delete(blurCache.keys().next().value);
  return p;
}
