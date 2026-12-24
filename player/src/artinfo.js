// Сведения об исполнителе для его страницы: тип, страна, годы, состав — из MusicBrainz (CORS *, без ключа);
// краткая биография и фото — из Википедии (через ссылку на Wikidata у MusicBrainz; обе отдают CORS).
// Только уверенное совпадение: имя то же, и хотя бы один наш альбом есть в его дискографии на MusicBrainz
// (без альбомов — только если исполнитель с таким именем там один). Иначе ничего не показываем.
// Наружу уходят только имя исполнителя и номера записей MusicBrainz/Wikidata; альбомы сверяем у себя.
// Хранение: IndexedDB kv «ai:<ключ артиста>», список — localStorage «aiIdx», не больше AI_MAX (см. CACHE.md).
import { db } from './db.js';
import { store, log } from './util.js';
import { skel, cleanTitle } from './lyrmatch.js';

const MB = 'https://musicbrainz.org/ws/2/';
const AI_MAX = 300;
const AI_V = 1;
const MISS_TTL = 14 * 86400; // «не нашлось» переспрашиваем через 2 недели
const TTL = 90 * 86400;      // найденное обновляем раз в 3 месяца (состав, годы меняются редко)
const mem = new Map();
const inflight = new Map();

// MusicBrainz просит не чаще раза в секунду — запросы по очереди
let mbChain = Promise.resolve(), mbLast = 0;
export function mb(path) {
  const run = async () => {
    for (let k = 0; k < 12; k++) {
      const wait = mbLast + 1100 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      mbLast = Date.now();
      const r = await fetch(MB + path + (path.includes('?') ? '&' : '?') + 'fmt=json', { credentials: 'omit' });
      if (r.status === 503 || r.status === 429) { const ra = parseFloat(r.headers.get('retry-after')) || 1; await new Promise((x) => setTimeout(x, ra * 1000 + 300 * k)); continue; }
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('MusicBrainz ' + r.status);
      return r.json();
    }
    throw new Error('MusicBrainz занят');
  };
  const p = mbChain.then(run, run);
  mbChain = p.catch(() => {});
  return p;
}
export async function getJson(url) {
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error(new URL(url).host + ' ' + r.status);
  return r.json();
}

export const albKey = (s) => skel(cleanTitle(String(s || '').replace(/^\s*(19|20)\d\d\s*[-–—.:]\s*/, '')));
const COUNTRY = { Russia: 'Россия', 'Soviet Union': 'СССР', Ukraine: 'Украина', Belarus: 'Беларусь', Kazakhstan: 'Казахстан', 'United States': 'США', 'United Kingdom': 'Великобритания', England: 'Англия', Scotland: 'Шотландия', Ireland: 'Ирландия', Germany: 'Германия', France: 'Франция', Italy: 'Италия', Spain: 'Испания', Sweden: 'Швеция', Norway: 'Норвегия', Finland: 'Финляндия', Denmark: 'Дания', Iceland: 'Исландия', Netherlands: 'Нидерланды', Belgium: 'Бельгия', Poland: 'Польша', Latvia: 'Латвия', Lithuania: 'Литва', Estonia: 'Эстония', Canada: 'Канада', Australia: 'Австралия', Japan: 'Япония', Brazil: 'Бразилия', Jamaica: 'Ямайка', Georgia: 'Грузия', Armenia: 'Армения', Israel: 'Израиль', Czechia: 'Чехия', Austria: 'Австрия', Switzerland: 'Швейцария', 'New Zealand': 'Новая Зеландия', 'South Korea': 'Южная Корея', Mexico: 'Мексика', Greece: 'Греция', Portugal: 'Португалия', Hungary: 'Венгрия', Moldova: 'Молдова', Uzbekistan: 'Узбекистан' };
const TYPE = { Group: 'группа', Person: 'исполнитель', Orchestra: 'оркестр', Choir: 'хор', Character: 'персонаж' };
const yr = (s) => (s ? String(s).slice(0, 4) : '');

// выбор среди найденных: то же имя (или его вариант в MusicBrainz) + подтверждение дискографией
async function pickArtist(a) {
  const q = 'artist:"' + a.name.replace(/["\\]/g, ' ') + '"';
  const sr = await mb('artist/?query=' + encodeURIComponent(q) + '&limit=10');
  const want = skel(a.name);
  const cands = ((sr && sr.artists) || []).filter((c) => (c.score || 0) >= 70 &&
    (skel(c.name) === want || skel(c['sort-name']) === want || (c.aliases || []).some((x) => skel(x.name) === want)));
  if (!cands.length) return null;
  const ours = new Set((a.albums || []).map((al) => albKey(al.title)).filter((k) => k.length >= 2));
  if (!ours.size) return cands.length === 1 ? cands[0] : null;
  for (const c of cands.slice(0, 3)) {
    const rg = await mb('release-group?artist=' + c.id + '&limit=100');
    const theirs = ((rg && rg['release-groups']) || []).map((x) => albKey(x.title));
    if (theirs.some((k) => ours.has(k))) return c;
  }
  return null;
}
async function wiki(qid) {
  const ent = await getJson('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + qid + '&props=sitelinks&sitefilter=ruwiki%7Cenwiki&format=json&origin=*');
  const sl = (ent && ent.entities && ent.entities[qid] && ent.entities[qid].sitelinks) || {};
  for (const lang of ['ru', 'en']) {
    const s = sl[lang + 'wiki'];
    if (!s || !s.title) continue;
    const sum = await getJson('https://' + lang + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(s.title.replace(/ /g, '_')));
    if (!sum || !sum.extract || sum.type === 'disambiguation') continue;
    return { lang, title: s.title, text: sum.extract.slice(0, 1500), img: (sum.thumbnail && sum.thumbnail.source) || '' };
  }
  return null;
}
async function find(a) {
  const c = await pickArtist(a);
  if (!c) return { n: 1 };
  const d = await mb('artist/' + c.id + '?inc=artist-rels+url-rels');
  if (!d) return { n: 1 };
  const rels = d.relations || [];
  const ls = d['life-span'] || {};
  const mem0 = (dir) => rels.filter((r) => r.type === 'member of band' && r.direction === dir && r.artist)
    .map((r) => [r.artist.name, yr(r.begin), yr(r.end), r.ended && !(dir === 'backward' && ls.ended) ? 1 : 0]) // группа распалась — «бывших» не выделяем
    .sort((x, y) => x[3] - y[3] || (x[1] || '9999').localeCompare(y[1] || '9999'))
    .filter((x, i, l) => l.findIndex((y) => y[0] === x[0]) === i); // несколько периодов в группе — одна строка (нынешний, если есть)
  const area = (d.area && d.area.name) || (d.country === 'RU' ? 'Russia' : d.country === 'SU' ? 'Soviet Union' : '');
  const v = { mb: c.id, type: d.type || '', area: COUNTRY[area] || area, begin: yr(ls.begin), end: yr(ls.end), ended: ls.ended ? 1 : 0,
    members: mem0('backward').slice(0, 16), groups: mem0('forward').slice(0, 8) };
  const wd = rels.find((r) => r.type === 'wikidata' && r.url && /\/(Q\d+)$/.test(r.url.resource));
  if (wd) {
    try { v.wiki = await wiki(wd.url.resource.match(/\/(Q\d+)$/)[1]); } catch (e) { log('о исполнителе: Википедия — ' + e.message); }
  }
  return v;
}

function remember(k, v) { mem.delete(k); mem.set(k, v); if (mem.size > 30) mem.delete(mem.keys().next().value); }
function idxTouch(k) {
  let idx = store.json('aiIdx', []);
  idx = idx.filter((x) => x !== k); idx.push(k);
  while (idx.length > AI_MAX) db.del('kv', 'ai:' + idx.shift());
  store.setJson('aiIdx', idx);
}
// уже известное (из памяти или с диска) — без сети; null, если ещё не спрашивали
export function artistInfoNow(a) { return mem.get(a.an) || null; }
// → {type, area, begin, end, ended, members, groups, wiki} | {n:1} не нашлось; при ошибке сети — исключение
export function artistInfo(a) {
  const k = a.an;
  if (mem.has(k)) return Promise.resolve(mem.get(k));
  if (inflight.has(k)) return inflight.get(k);
  const p = (async () => {
    const now = Math.floor(Date.now() / 1000);
    const saved = await db.get('kv', 'ai:' + k);
    if (saved && saved.v === AI_V && now - (saved.at || 0) < (saved.n ? MISS_TTL : TTL)) { remember(k, saved); return saved; }
    const t0 = Date.now();
    const v = await find(a);
    v.at = now; v.v = AI_V;
    log('об исполнителе «' + a.name + '»: ' + (v.n ? 'не нашлось уверенного совпадения' : (v.type || '?') + (v.area ? ', ' + v.area : '') + (v.begin ? ', ' + v.begin : '') + ', состав ' + v.members.length + (v.wiki ? ', Википедия ' + v.wiki.lang : ', без Википедии')) + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' с)');
    remember(k, v);
    db.put('kv', 'ai:' + k, v); idxTouch(k);
    return v;
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}
// строка фактов: «группа · СССР · 1981–1991»
export function factsLine(v) {
  if (!v || v.n) return '';
  const person = v.type === 'Person';
  const years = v.begin ? (v.end ? v.begin + '–' + v.end : person ? 'род. ' + v.begin : v.ended ? 'с ' + v.begin : 'с ' + v.begin) : '';
  return [TYPE[v.type] || '', v.area, years].filter(Boolean).join(' · ');
}
