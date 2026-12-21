// История прослушиваний, общая для Telegram и приложения на экране «Домой». Счётчики складываются, а не заменяются:
// base — сколько уже учтено в общей копии; своё новое = mine − base; итог = общее + своё новое.
// Счётчики только растут, поэтому «общее» — не меньше base (если чья-то запись затёрла нашу, наше не пропадёт).
// Запись трека: [дослушали, когда последний раз (unix, с), пропустили]
export const KEEP_FILE = 3000, HIST_FILE = 500; // сколько треков и последних прослушиваний кладём в файл (~100 КБ)
const at = (o, k, i) => (o && o[k] && +o[k][i]) || 0;
// known — что считать учтённым (новая база, пока своё не отправлено), all — итог для этого устройства
export function mergeStats(base, mine, there) {
  const known = {}, all = {};
  let news = 0; // сколько своего ещё нет в общей копии
  for (const k of new Set([...Object.keys(mine.t), ...Object.keys((there && there.t) || {})])) {
    const T = there && there.t, kn = [0, 0, 0], a = [0, 0, 0];
    for (const i of [0, 2]) {
      kn[i] = Math.max(at(T, k, i), at(base, k, i));
      const d = Math.max(0, at(mine.t, k, i) - at(base, k, i));
      a[i] = kn[i] + d; news += d;
    }
    kn[1] = Math.max(at(T, k, 1), at(base, k, 1)); a[1] = Math.max(kn[1], at(mine.t, k, 1));
    if (kn[0] || kn[1] || kn[2]) known[k] = kn;
    all[k] = a;
  }
  // последние прослушивания: [ключ, время]; одинаковые пары — одно и то же прослушивание
  const seen = new Set(), H = [];
  for (const x of ((there && there.h) || []).concat(mine.h)) {
    if (x[1] > 0) { const id = x[0] + '@' + x[1]; if (seen.has(id)) continue; seen.add(id); }
    H.push(x);
  }
  H.sort((x, y) => x[1] - y[1]);
  return { known, all: { t: all, h: H }, news };
}
// в файл — самое недавнее; старое остаётся на устройствах
export function packStats(s) {
  const ks = Object.keys(s.t);
  const top = ks.length <= KEEP_FILE ? ks : ks.sort((x, y) => s.t[y][1] - s.t[x][1] || s.t[y][0] - s.t[x][0]).slice(0, KEEP_FILE);
  return { t: Object.fromEntries(top.map((k) => [k, s.t[k]])), h: s.h.filter((x) => x[1] > 0).slice(-HIST_FILE) };
}
// чужой файл: берём только то, что похоже на счётчики
export function cleanStats(s) {
  if (!s || typeof s !== 'object' || !s.t || typeof s.t !== 'object' || !Array.isArray(s.h)) return null;
  const n = (x) => (typeof x === 'number' && x >= 0 && x < 1e10 ? Math.floor(x) : 0), t = {};
  for (const [k, v] of Object.entries(s.t)) if (/^[a-z]\d+$/.test(k) && Array.isArray(v)) t[k] = [n(v[0]), n(v[1]), n(v[2])];
  return { t, h: s.h.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && x[1] > 0) };
}
