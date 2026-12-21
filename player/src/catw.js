// Фоновый поток: файл каталога от индексатора (gzip со строками JSON) → быстрый формат (столбцы, fmt 3, см. catalog.js).
// Отдельный поток, а не страница: раньше столбцы (сотни тысяч элементов) копились в памяти страницы с момента чтения и
// ждали записи, а сама запись добавляла ещё ~300 МБ на пике (замер в WebKit на 680 тыс. треков) — телефон закрывал плеер.
// Здесь числа сразу ложатся в типизированные массивы, строки — кусками в UTF-8; поток после работы закрывается.
class Num { constructor(C) { this.a = new C(65536); this.n = 0; } push(v) { if (this.n === this.a.length) { const b = new this.a.constructor(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; } out() { return this.a.slice(0, this.n); } }
const enc = new TextEncoder();
class Str {
  constructor() { this.p = []; this.b = []; this.n = 0; }
  push(s) { if (s.includes('\0') || s.includes('\u0001')) throw new Error('разделитель внутри строки'); this.b.push(s); this.n++; if (this.b.length >= 8192) this.flush(); }
  flush() { if (!this.b.length) return; this.p.push(enc.encode((this.p.length ? '\0' : '') + this.b.join('\0'))); this.b = []; }
}
export async function pack(blob) {
  const ids = new Num(Int32Array), ai = new Num(Int32Array), d = new Num(Int32Array), dt = new Num(Int32Array), tnI = new Num(Int32Array), pIds = new Num(Int32Array), s = new Num(Float64Array), th = new Num(Uint8Array);
  const arts = new Str(), titles = new Str(), tnS = new Str(), pCaps = new Str(), aix = new Map();
  let head = null;
  const bad = () => { throw new Error('не ложится в столбцы'); };
  const add = (r) => {
    if (!head) { head = r; return; }
    if ((r[0] | 0) !== r[0]) bad();
    if (r.length === 2) { if (typeof r[1] !== 'string') bad(); pIds.push(r[0]); pCaps.push(r[1]); return; }
    const tn = r[7] !== 0 && r[7] !== undefined;
    if ((r[3] | 0) !== r[3] || (r[6] | 0) !== r[6] || typeof r[4] !== 'number' || typeof r[1] !== 'string' || typeof r[2] !== 'string' || (tn && typeof r[7] !== 'string') || (r[5] !== 0 && r[5] !== 1)) bad();
    let k = aix.get(r[1]);
    if (k === undefined) { k = arts.n; arts.push(r[1]); aix.set(r[1], k); }
    if (tn) { tnI.push(ids.n); tnS.push(r[7]); }
    ids.push(r[0]); ai.push(k); titles.push(r[2]); d.push(r[3]); s.push(r[4]); th.push(r[5]); dt.push(r[6]);
  };
  const rd = blob.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    const lines = (rest + value).split('\n'); rest = lines.pop();
    for (const r of JSON.parse('[' + lines.filter(Boolean).join(',') + ']')) add(r);
  }
  if (rest) add(JSON.parse(rest));
  if (!head) throw new Error('пустой файл');
  aix.clear();
  const nums = [s, ids, ai, d, dt, tnI, pIds, th].map((x) => { const a = x.out(); x.a = null; return a; });
  const lens = nums.map((a) => a.byteLength), sep = enc.encode('\u0001'), parts = [...nums];
  [arts, titles, tnS, pCaps].forEach((x, i) => { x.flush(); if (i) parts.push(sep); parts.push(...x.p); x.p = null; });
  const out = await new Response(new Blob(parts).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return { head: JSON.stringify(head), lens, nA: nums[1].length, nP: nums[6].length, blob: out };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = async (e) => { try { self.postMessage({ ok: await pack(e.data) }); } catch (x) { self.postMessage({ err: (x && x.message) || String(x) }); } };
