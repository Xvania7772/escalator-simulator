// Сведения об альбоме для «Вечера с альбомом»: когда и где вышел, кто играл, где записан — MusicBrainz;
// история — Википедия (по ссылке из MusicBrainz). Берём только уверенное совпадение: то же название и тот же исполнитель.
// Наружу уходят только названия альбома и исполнителя и номера записей. Нашли не всё — показываем, что есть.
// Хранение: IndexedDB kv «ali:<ключ альбома>», список — localStorage «aliIdx», не больше ALI_MAX (см. CACHE.md).
import { db } from './db.js';
import { store, log } from './util.js';
import { skel, artistOk } from './lyrmatch.js';
import { mb, getJson, albKey } from './artinfo.js';

const ALI_MAX = 200, ALI_V = 1;
const MISS_TTL = 14 * 86400, TTL = 120 * 86400;
const mem = new Map(), inflight = new Map();

// ---------- кто что делал ----------
const ROLE = [[/lead vocal/, 'вокал'], [/background|backing|choir|additional vocal/, 'бэк-вокал'], [/vocal|spoken/, 'вокал'], [/bass(?! drum| clar| flute)|double bass|contrabass/, 'бас'], [/acoustic guitar|classical guitar/, 'акустическая гитара'], [/guitar/, 'гитара'],
  [/drum|cymbal|membranophone/, 'ударные'], [/percussion|tambourine|conga|bongo|shaker|bell/, 'перкуссия'], [/organ/, 'орган'], [/harpsichord/, 'клавесин'], [/piano|rhodes/, 'фортепиано'], [/keyboard|clavinet|mellotron/, 'клавишные'], [/synth|moog|programming|sampler|electronic/, 'синтезатор'],
  [/violin|fiddle/, 'скрипка'], [/viola/, 'альт'], [/cello/, 'виолончель'], [/string/, 'струнные'], [/flute|recorder|whistle/, 'флейта'], [/sax/, 'саксофон'], [/trumpet/, 'труба'], [/trombone/, 'тромбон'], [/horn/, 'валторна'], [/clarinet/, 'кларнет'], [/oboe/, 'гобой'],
  [/accordion|bayan/, 'аккордеон'], [/harmonica/, 'губная гармоника'], [/mandolin/, 'мандолина'], [/balalaika/, 'балалайка'], [/banjo/, 'банджо'], [/bagpipe/, 'волынка'], [/harp/, 'арфа']];
const role = (type, at) => { const s = (at.filter((x) => !/^(guest|additional|solo|minor|assistant|co|executive)$/.test(x)).join(' ') || type).toLowerCase(); for (const [re, r] of ROLE) if (re.test(s)) return r; return ''; };
const WORK = { producer: 'продюсер', mix: 'сведение', engineer: 'звукорежиссёр', recording: 'звукорежиссёр', sound: 'звукорежиссёр', mastering: 'мастеринг', arranger: 'аранжировка', 'art direction': 'оформление', 'graphic design': 'оформление', design: 'оформление', 'design/illustration': 'оформление', illustration: 'иллюстрации', photography: 'фото', artwork: 'обложка' };
function credits(rel, out) {
  const n = new Map(); // имя → на скольких записях
  const take = (r) => {
    if (r.artist && /^(vocal|instrument|performer|performing orchestra|conductor|programming)$/.test(r.type)) {
      const nm = r.artist.name, at = r.attributes || [], x = out.play.get(nm) || { roles: [], main: 0, n: 0 };
      const ro = r.type === 'conductor' ? 'дирижёр' : r.type === 'performing orchestra' ? 'оркестр' : role(r.type, at);
      if (ro && !x.roles.includes(ro)) x.roles.push(ro);
      if (!at.includes('guest') && !at.includes('additional')) x.main = 1;
      x.n++; out.play.set(nm, x);
    } else if (r.artist && WORK[r.type]) {
      const nm = r.artist.name, x = out.work.get(nm) || [];
      if (!x.includes(WORK[r.type])) x.push(WORK[r.type]);
      out.work.set(nm, x);
    } else if (r.place && r.type === 'recorded at') n.set(r.place.name, (n.get(r.place.name) || 0) + 1);
  };
  (rel.relations || []).forEach(take);
  for (const m of rel.media || []) for (const t of m.tracks || []) ((t.recording && t.recording.relations) || []).forEach(take);
  for (const [k, v] of n) out.place.set(k, (out.place.get(k) || 0) + v);
}

// ---------- история из Википедии ----------
const GOOD = /истори|создани|запис|сюжет|концепц|предыстор|об альбом|описани|материал|содержани|background|recording|history|concept|composition|writing|production|plot|synopsis/i;
const cut = (s, n) => { s = s.trim(); if (s.length <= n) return s; const c = s.slice(0, n), k = Math.max(c.lastIndexOf('. '), c.lastIndexOf('.\n'), c.lastIndexOf('! '), c.lastIndexOf('» ')); return (k > n * 0.5 ? c.slice(0, k + 1) : c.trimEnd() + '…'); };
// статья → [[заголовок, текст]…]: вступление и разделы об истории альбома
export function wikiParts(text) {
  const x = String(text || '').split(/^==\s*([^=].*?)\s*==\s*$/m), out = [];
  const clean = (s) => s.replace(/^=+\s*(.*?)\s*=+\s*$/gm, '').replace(/\{\\displaystyle[^}]*\}/g, '').replace(/\n{2,}/g, '\n').trim();
  const lead = clean(x[0] || '');
  if (lead) out.push(['', cut(lead, 1400)]);
  let left = 4600;
  for (let i = 1; i + 1 < x.length && left > 300; i += 2) {
    if (!GOOD.test(x[i]) || /список|участник|хронолог|track|personnel|credits|chart|release history/i.test(x[i])) continue;
    const b = clean(x[i + 1]);
    if (b.length < 120) continue;
    const c = cut(b, Math.min(left, 2600)); left -= c.length; out.push([x[i].slice(0, 80), c]);
  }
  return out;
}
async function wiki(rels) {
  const links = [];
  const wd = rels.find((r) => r.type === 'wikidata' && r.url && /\/(Q\d+)$/.test(r.url.resource));
  for (const r of rels) { const m = r.type === 'wikipedia' && r.url && r.url.resource.match(/^https?:\/\/(ru|en)\.wikipedia\.org\/wiki\/(.+)$/); if (m) links.push([m[1], decodeURIComponent(m[2]).replace(/_/g, ' ')]); }
  if (wd) {
    const q = wd.url.resource.match(/\/(Q\d+)$/)[1];
    const ent = await getJson('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + q + '&props=sitelinks&sitefilter=ruwiki%7Cenwiki&format=json&origin=*');
    const sl = (ent && ent.entities && ent.entities[q] && ent.entities[q].sitelinks) || {};
    for (const l of ['ru', 'en']) if (sl[l + 'wiki']) links.push([l, sl[l + 'wiki'].title]);
  }
  links.sort((a, b) => (a[0] === 'ru' ? 0 : 1) - (b[0] === 'ru' ? 0 : 1));
  for (const [lang, title] of links.slice(0, 2)) {
    const d = await getJson('https://' + lang + '.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&origin=*&titles=' + encodeURIComponent(title));
    const pg = Object.values((d && d.query && d.query.pages) || {})[0];
    const parts = wikiParts(pg && pg.extract);
    if (parts.length) return { lang, title: (pg && pg.title) || title, parts };
  }
  return null;
}

async function find(al) {
  const q = (s) => '"' + String(s).replace(/["\\]/g, ' ') + '"', want = albKey(al.title);
  if (want.length < 2) return { n: 1 };
  const title = String(al.title).replace(/^\s*(19|20)\d\d\s*[-–—.:]\s*/, '').replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, ' ').trim() || al.title;
  const sr = await mb('release-group/?query=' + encodeURIComponent('releasegroup:' + q(title) + ' AND artist:' + q(al.artist)) + '&limit=15');
  const own = (g) => (g['artist-credit'] || []).some((c) => { const a = c.artist || {}; return [c.name, a.name, a['sort-name'], ...(a.aliases || []).map((x) => x.name)].some((x) => x && (skel(x) === skel(al.artist) || (skel(x).length > 3 && artistOk(x, al.artist)))); });
  const y = +al.year || 0;
  const best = ((sr && sr['release-groups']) || []).filter((g) => albKey(g.title) === want && own(g))
    .map((g) => [(g['primary-type'] === 'Album' ? 2 : g['primary-type'] === 'EP' ? 1 : 0) + (y && Math.abs(+(g['first-release-date'] || '0').slice(0, 4) - y) <= 1 ? 3 : 0) - ((g['secondary-types'] || []).length && !(al.rt > 3) ? 1 : 0), g])
    .sort((a, b) => b[0] - a[0])[0];
  if (!best) return { n: 1 };
  const g = await mb('release-group/' + best[1].id + '?inc=url-rels+releases');
  if (!g) return { n: 1 };
  const v = { mb: g.id, date: g['first-release-date'] || '', label: '', play: [], guests: [], work: [], place: [], wiki: null };
  const out = { play: new Map(), work: new Map(), place: new Map() };
  // состав в MusicBrainz записан не у каждого издания: смотрим до трёх, начиная с первого по времени
  const seen = new Set();
  const rel = (g.releases || []).filter((r) => r.status === 'Official' || !r.status).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))
    .filter((r, i, l) => { const k = (r.date || '').slice(0, 4) + r.country; if (l.length > 3 && seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
  for (const r of rel) {
    const d = await mb('release/' + r.id + '?inc=artist-rels+place-rels+recordings+recording-level-rels+labels');
    if (!d) continue;
    if (!v.label) { const l = (d['label-info'] || []).map((x) => x.label && x.label.name).find((x) => x && x[0] !== '['); if (l) v.label = l; }
    credits(d, out);
    if ([...out.play.values()].filter((x) => x.main).length > 1) break;
  }
  const row = ([k, x]) => [k.slice(0, 60), x.roles.slice(0, 5).join(', ')], by = (a, b) => b[1].n - a[1].n;
  v.play = [...out.play].filter((x) => x[1].main).sort(by).slice(0, 24).map(row);
  v.guests = [...out.play].filter((x) => !x[1].main).sort(by).slice(0, 24).map(row);
  v.work = [...out.work].slice(0, 14).map(([k, x]) => [k.slice(0, 60), x.slice(0, 4).join(', ')]);
  v.place = [...out.place].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0].slice(0, 80));
  try { v.wiki = await wiki(g.relations || []); } catch (e) { log('об альбоме: Википедия — ' + e.message); v.part = 1; }
  return v;
}

function remember(k, v) { mem.delete(k); mem.set(k, v); if (mem.size > 12) mem.delete(mem.keys().next().value); }
export function albumInfo(al) {
  const k = al.key;
  if (mem.has(k)) return Promise.resolve(mem.get(k));
  if (inflight.has(k)) return inflight.get(k);
  const p = (async () => {
    const now = Math.floor(Date.now() / 1000), id = albKey(al.title) + '|' + skel(al.artist);
    const s = await db.get('kv', 'ali:' + k);
    if (s && s.v === ALI_V && s.id === id && now - (s.at || 0) < (s.n || s.part ? MISS_TTL : TTL)) { remember(k, s); return s; }
    const t0 = Date.now(), v = await find(al);
    v.at = now; v.v = ALI_V; v.id = id;
    log('об альбоме «' + al.title + '»: ' + (v.n ? 'не нашлось уверенного совпадения' : (v.date || 'без даты') + ', играли ' + v.play.length + '+' + v.guests.length + ', история ' + (v.wiki ? v.wiki.parts.reduce((n, x) => n + x[1].length, 0) + ' зн.' : 'нет')) + ' за ' + ((Date.now() - t0) / 1000).toFixed(1) + ' с');
    remember(k, v);
    db.put('kv', 'ali:' + k, v);
    const idx = store.json('aliIdx', []).filter((x) => x !== k); idx.push(k);
    while (idx.length > ALI_MAX) db.del('kv', 'ali:' + idx.shift());
    store.setJson('aliIdx', idx);
    return v;
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}
