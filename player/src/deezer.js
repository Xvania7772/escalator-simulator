// Проверка Deezer как источника «похожих артистов» (по поведению слушателей, а не по жанровым меткам).
// Пока только разведка: раз за запуск — в лог, кого Deezer считает похожими на ваших любимых артистов,
// сколько из них есть в каталоге и сколько их популярных треков у нас находится. Ничего не хранит.
// В Deezer уходят только имена артистов (без вас: ни имени, ни id).
import { C } from './catalog.js';
import { log, norm } from './util.js';
import { myTopArtists, affinity } from './mixes.js';

const API = 'https://api.deezer.com';
let n = 0;
function jsonp(path) {
  return new Promise((res, rej) => {
    const cb = '__dz' + (++n) + '_' + Date.now();
    const s = document.createElement('script');
    const done = (v, e) => { clearTimeout(tm); delete window[cb]; s.remove(); e ? rej(e) : res(v); };
    const tm = setTimeout(() => done(null, new Error('таймаут')), 10000);
    window[cb] = (v) => done(v);
    s.onerror = () => done(null, new Error('не загрузилось'));
    s.src = API + path + (path.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
    document.head.appendChild(s);
  });
}
let mode = null; // 'fetch' | 'jsonp'
async function dz(path) {
  if (mode !== 'jsonp') {
    try { const r = await fetch(API + path); const v = await r.json(); mode = 'fetch'; return v; } catch (e) { if (mode === 'fetch') throw e; mode = 'jsonp'; }
  }
  return jsonp(path);
}
const short = (s, k) => (s.length > k ? s.slice(0, k - 1) + '…' : s);

let ran = false;
export async function deezerProbe() {
  if (ran) return; ran = true;
  const tops = myTopArtists(3);
  if (!tops.length) { log('Deezer: проверка — нет любимых артистов'); return; }
  const t0 = Date.now();
  try {
    let total = 0, inCat = 0, fresh = 0, topHit = 0, topAll = 0;
    for (const a of tops) {
      const s = await dz('/search/artist?limit=1&q=' + encodeURIComponent(a.name));
      const d = s && s.data && s.data[0];
      if (!d) { log('Deezer: «' + a.name + '» — не нашёлся'); continue; }
      const r = await dz('/artist/' + d.id + '/related?limit=20');
      const rel = (r && r.data) || [];
      const marks = rel.map((x) => {
        const ar = C.artists.get(norm(x.name));
        total++;
        if (!ar) return x.name + ' ✗';
        inCat++;
        const isNew = affinity(ar.an) === 1;
        if (isNew) fresh++;
        return x.name + (isNew ? ' ✓нов' : ' ✓');
      });
      log('Deezer: «' + a.name + '» → «' + d.name + '» (' + (d.nb_fan || 0) + ' фанатов), похожие ' + rel.length + ': ' + short(marks.join(', '), 600));
      // популярные треки первого нового похожего из каталога — находятся ли они у нас
      const cand = rel.map((x) => [x, C.artists.get(norm(x.name))]).find(([, ar]) => ar && affinity(ar.an) === 1);
      if (cand) {
        const tp = await dz('/artist/' + cand[0].id + '/top?limit=10');
        const names = ((tp && tp.data) || []).map((x) => norm(x.title_short || x.title));
        const mine = new Set(cand[1].tracks.map((t) => norm(t.t)));
        const hit = names.filter((x) => mine.has(x));
        topAll += names.length; topHit += hit.length;
        log('Deezer: топ «' + cand[0].name + '» — у нас есть ' + hit.length + ' из ' + names.length);
      }
    }
    log('Deezer: итог за ' + ((Date.now() - t0) / 1000).toFixed(1) + ' с (' + mode + '): похожих ' + total + ', в каталоге ' + inCat + ', из них новых для вас ' + fresh + '; популярных треков найдено ' + topHit + ' из ' + topAll);
  } catch (e) {
    log('Deezer: не работает — ' + (e && e.message) + ' (' + mode + ')');
  }
}
