// Слияние лайков и плейлистов из двух мест (Telegram и приложение на экране «Домой»), когда меняли и там, и там —
// например, лайкали в самолёте. base — как было при прошлой сверке: по нему видно, что добавили, а что убрали.
// Без base (первая сверка) — просто объединение: лучше лишнее, чем потерянное.
const id = (x) => x;
function list(base, mine, theirs, key = id, front = false) {
  const b = new Set((base || []).map(key)), m = new Set((mine || []).map(key)), t = new Set((theirs || []).map(key));
  const kept = (theirs || []).filter((x) => m.has(key(x)) || !b.has(key(x)));
  const added = (mine || []).filter((x) => !t.has(key(x)) && !b.has(key(x)));
  return front ? added.concat(kept) : kept.concat(added);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function playlists(base, mine, theirs) {
  const B = new Map((base || []).map((p) => [p.id, p])), M = new Map((mine || []).map((p) => [p.id, p])), T = new Map((theirs || []).map((p) => [p.id, p]));
  const out = [];
  for (const p of (mine || []).filter((x) => !T.has(x.id))) { const b = B.get(p.id); if (!b || !same(b.tracks, p.tracks)) out.push(p); } // новый; или там удалили, а здесь дополнили
  for (const t of theirs || []) {
    const m = M.get(t.id), b = B.get(t.id);
    if (!m) { if (!b || !same(b.tracks, t.tracks)) out.push(t); continue; }
    if (!b) { out.push({ ...t, tracks: list([], m.tracks, t.tracks) }); continue; }
    const tracks = same(m.tracks, b.tracks) ? t.tracks : same(t.tracks, b.tracks) ? m.tracks : list(b.tracks, m.tracks, t.tracks);
    out.push({ ...t, ...(m.name !== b.name ? { name: m.name } : {}), tracks });
  }
  return out;
}
export function mergeLib(base, mine, theirs) {
  const b = base || {}, m = mine || {}, t = theirs || {};
  const ban = (x) => x.ban || {};
  const fseen = { ...(t.fseen || {}) };
  for (const [k, v] of Object.entries(m.fseen || {})) if (!(fseen[k] >= v)) fseen[k] = v;
  return {
    v: 1,
    likes: list(b.likes, m.likes, t.likes, id, true), unlikes: list(b.unlikes, m.unlikes, t.unlikes),
    playlists: playlists(b.playlists, m.playlists, t.playlists),
    follows: list(b.follows, m.follows, t.follows, (x) => x.an, true).slice(0, 300), albums: list(b.albums, m.albums, t.albums, (x) => x.k, true).slice(0, 300), // пределы — как в cloud.js
    fseen, ban: { t: list(ban(b).t, ban(m).t, ban(t).t).slice(-1000), a: list(ban(b).a, ban(m).a, ban(t).a, (x) => x.an).slice(-200) },
  };
}
