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
