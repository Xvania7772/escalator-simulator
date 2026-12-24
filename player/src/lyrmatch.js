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
// «Король и Шут» → «korol i shut»: у русских групп часть текстов в LRCLIB (часто именно с разметкой) подписана латиницей
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export const latin = (s) => String(s || '').toLowerCase().replace(/[а-яё]/g, (c) => LAT[c]);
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
    // разметка от записи, которая длиннее или короче на 5+ с, — скорее всего другая версия: строки отстанут
    const sc = (r.syncedLyrics ? 100 - Math.max(0, dd - 4) * 8 : r.plainLyrics ? 60 : r.instrumental ? 40 : 0) - dd * 2;
    if (sc > bs) { bs = sc; best = r; }
  }
  return best;
}
// Поиск в LRCLIB (ask — сам запрос: у плеера и у скрипта на ПК он разный).
// Сначала — точный запрос (и латиницей). Нашёлся текст с разметкой — берём; только простой — ищем разметку дальше
export async function findLrc(t, names, ask) {
  const ct = cleanTitle(t.t), a0 = names[0] || t.a, la = latin(a0), all = [];
  const best = () => names.reduce((x, a) => { const r = pick(all, t, a); return r && (!x || (r.syncedLyrics && !x.syncedLyrics)) ? r : x; }, null);
  const go = async (qs) => {
    const rs = await Promise.allSettled(qs.map(ask));
    if (rs.every((r) => r.status === 'rejected')) throw rs[0].reason;
    for (const r of rs) if (r.status === 'fulfilled') all.push(...(r.value || []));
  };
  await go([...names.map((a) => ({ artist_name: a, track_name: t.t })), ...(la !== a0.toLowerCase() ? [{ artist_name: la, track_name: ct }] : [])]);
  let r = best();
  if (r && r.syncedLyrics) return r;
  try { await go([{ q: a0 + ' ' + ct }, { track_name: ct }]); } catch (e) { if (!r) throw e; }
  return best();
}
// Ключ песни в файле разметки от ПК (lyrai.js, vinyl-player/indexer/lyr.mjs): исполнитель|название без пометок о версии
// в скобках — но сами пометки важны (концерт, акустика — другая запись), поэтому вместе с ключом сверяется длительность
export const songKey = (a, t) => skel(cleanArtist(a)) + '|' + skel(cleanTitle(t));
