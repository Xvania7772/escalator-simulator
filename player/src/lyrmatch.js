// Сопоставление ответа LRCLIB с нашим треком. Отдельно от lyrics.js — чтобы проверять в node.
// В LRCLIB русские исполнители часто латиницей («Korol' i Shut», «Korol i Shut - Topic»),
// поэтому сравниваем «скелеты»: кириллица → латиница, похожие сочетания букв сводятся к одному виду.
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'u', я: 'a', і: 'i', ї: 'i', є: 'e', ґ: 'g' };
export function skel(s) {
  let x = String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  x = x.replace(/[а-яёіїєґ]/g, (c) => CYR[c] ?? c);
  x = x.replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
  x = x.replace(/shch|sch/g, 'sh').replace(/kh/g, 'h').replace(/t[sz]/g, 'c').replace(/[iyj]([uoa])/g, '$1')
    .replace(/ck/g, 'k').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/x/g, 'ks').replace(/q/g, 'k').replace(/[yj]/g, 'i')
    .replace(/(.)\1+/g, '$1');
  return x;
}
// «01. Песня (Remastered 2011) [Live]» → «Песня»
export function cleanTitle(s) {
  return String(s || '')
    .replace(/^\s*\d{1,3}\s*[.)\-–]\s+/, '')
    .replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, ' ')
    .replace(/\s+[-–—]\s+(remaster(ed)?|live|mono|stereo|bonus|demo|version|radio edit|single|acoustic).*$/i, '')
    .trim();
}
const cleanArtist = (s) => String(s || '').replace(/\s+(feat\.?|ft\.?|featuring|при уч\.?)\s.*$/i, '').replace(/\s*-\s*topic$/i, '');
const near = (a, b, min) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= min && (a.startsWith(b) || b.startsWith(a))));
export const titleOk = (r, t) => near(skel(cleanTitle(r)), skel(cleanTitle(t)), 4);
export function artistOk(r, a) {
  const x = skel(cleanArtist(r)), y = skel(cleanArtist(a));
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))));
}
// выбор из ответа поиска: тот же исполнитель и название, длительность ±10 с (если знаем свою), синхронный лучше
export function pick(list, t, artist) {
  let best = null, bs = -1;
  for (const r of list || []) {
    if (!titleOk(r.trackName || r.name, t.t) || !artistOk(r.artistName, artist)) continue;
    const dd = t.d && r.duration ? Math.abs(r.duration - t.d) : 5;
    if (dd > 10) continue;
    const sc = (r.syncedLyrics ? 100 : r.plainLyrics ? 60 : r.instrumental ? 40 : 0) - dd * 2;
    if (sc > bs) { bs = sc; best = r; }
  }
  return best;
}
