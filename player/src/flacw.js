// Фоновый поток (Web Worker): выравнивание громкости FLAC, пока трек качается.
// open → feed (новые байты по мере загрузки) → out (готовые перекодированные байты) … → done (громкость трека).
import { parseInfo, decodeFrame, encodeFrame, meter, measure, gainFor, NEED } from './flac.js';

const START_BYTES = 2 * 1048576; // громкость неизвестна — сначала меряем начало (~15 с звука)
const RAMP_DB_PER_SEC = 1.5;     // уточнили громкость по ходу — плавно, без скачка
const jobs = new Map();
const lin = (db) => 10 ** (db / 20);

function concat(parts, n) { const o = new Uint8Array(n); let p = 0; for (const x of parts) { o.set(x, p); p += x.length; } return o; }

function feed(j, chunk, fin) {
  if (chunk && chunk.byteLength) {
    const u = new Uint8Array(chunk);
    if (j.len + u.length > j.buf.length) { const nb = new Uint8Array(Math.max(j.len + u.length, j.buf.length * 2)); nb.set(j.buf.subarray(0, j.len)); j.buf = nb; }
    j.buf.set(u, j.len); j.len += u.length;
  }
  const parts = []; let n = 0;
  const b = j.buf;
  if (!j.info) {
    j.info = parseInfo(b, j.len); // не FLAC — исключение, плеер играет как есть
    if (!j.info) { if (fin) throw new Error('обрезанный FLAC'); return; }
    j.pos = j.info.first;
    j.m = meter(j.info);
    parts.push(j.info.meta); n += j.info.meta.length;
  }
  const info = j.info;
  if (j.target == null) {
    if (j.known) j.target = gainFor(j.known[0], j.known[1]);
    else if (j.len - info.first >= Math.min(START_BYTES, j.size * 0.3) || fin) { const m = measure(b, j.len, info); j.target = gainFor(m.lufs, m.peak); j.first = m.lufs; }
    else { if (n) post(j, parts, n, false); return; }
    j.cur = j.target;
  }
  for (;;) {
    let fr;
    try { fr = decodeFrame(b, j.pos, j.len, info); } catch (e) { if (e === NEED) break; throw e; }
    if (!fr) throw new Error('битый кадр на ' + j.pos);
    j.m.add(fr.chs, fr.h.bs, false);
    j.done += fr.h.bs;
    // громкость не была известна заранее: уточняем по всему уже прослушанному (раз в ~10 с звука)
    if (!j.known && j.done - j.lastCheck > info.rate * 10) {
      j.lastCheck = j.done;
      const r = j.m.result();
      if (r.blocks >= 25) j.target = gainFor(r.lufs, r.peak);
    }
    const g0 = j.cur, step = RAMP_DB_PER_SEC * fr.h.bs / info.rate;
    const g1 = j.target > g0 ? Math.min(j.target, g0 + step) : Math.max(j.target, g0 - step);
    const enc = encodeFrame(b, fr, lin(g0), lin(g1), j.stat);
    j.cur = g1;
    parts.push(enc); n += enc.length;
    j.pos = fr.end;
  }
  // обработанное больше не нужно — держим только хвост (память телефона)
  if (j.pos > 4 * 1048576) { j.buf.copyWithin(0, j.pos, j.len); j.len -= j.pos; j.pos = 0; j.shift = true; }
  if (fin && j.len > j.pos) { const rest = b.slice(j.pos, j.len); parts.push(rest); n += rest.length; j.pos = j.len; } // хвост не из кадров (теги) — как есть
  post(j, parts, n, fin);
}
function post(j, parts, n, fin) {
  const out = concat(parts, n);
  const msg = { id: j.id, out: out.buffer, fin };
  if (fin) {
    const r = j.m.result();
    Object.assign(msg, { lufs: r.lufs, peak: r.peak, gain: j.cur, first: j.first, clip: j.stat.clip });
    jobs.delete(j.id);
  }
  postMessage(msg, [out.buffer]);
}

onmessage = (e) => {
  const m = e.data;
  try {
    if (m.op === 'open') jobs.set(m.id, { id: m.id, known: m.known, size: m.size || START_BYTES / 0.3, buf: new Uint8Array(Math.min(m.size || 1048576, 8 * 1048576)), len: 0, pos: 0, info: null, target: null, cur: 0, done: 0, lastCheck: 0, stat: { clip: 0 } });
    else if (m.op === 'close') jobs.delete(m.id);
    else if (m.op === 'feed') { const j = jobs.get(m.id); if (j) feed(j, m.chunk, m.fin); }
  } catch (err) {
    jobs.delete(m.id);
    postMessage({ id: m.id, err: String((err && err.message) || err) });
  }
};
