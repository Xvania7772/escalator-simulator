// Фоновый поток (Web Worker): выравнивание громкости FLAC, пока трек качается.
// open → feed (новые байты по мере загрузки) → out (готовые перекодированные байты) … → done (громкость трека).
import { parseInfo, decodeFrame, encodeFrame, meter, measure, measureRun, gainFor, NEED } from './flac.js';

const START_BYTES = 2 * 1048576; // громкость неизвестна — сначала меряем начало (~15 с звука)
// уточнили громкость по ходу — плавно, без скачка: тише — быстрее (громко неприятно), громче — медленно
const RAMP_DOWN = 3, RAMP_UP = 1;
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
    else if (j.len - info.first >= Math.min(START_BYTES, j.size * 0.3) || fin) {
      const m = measure(b, j.len, info); j.target = gainFor(m.lufs, m.peak); j.first = m.lufs;
      j.mEnd = j.len; // докуда файл уже учтён в замере (по нему он знает больше, чем по сыгранному)
      // по началу (часто тихое вступление) не громче исходника: иначе на припеве было слишком громко,
      // пока поправка доползала вниз. Тихий трек целиком — поднимется по ходу, плавно
      if (!fin && j.target > 0) j.target = 0;
    }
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
    // Только когда сыграно больше, чем охватил первый замер: раньше уже через 10 с тихого вступления
    // поправка уходила вверх (до +12 дБ), и громкая часть потом 10+ с звучала на 8–12 дБ громче
    j.abs += fr.end - j.pos;
    // Пока файл известен не целиком — только убавляем: поднять тихое начало значит оглушить на громкой
    // части (тест: 90 с тихого вступления → +15 дБ на припеве). Тихий трек поднимется со следующего раза:
    // его громкость запоминается. Пересчёт — каждые 2 с звука, чтобы громкое место поймать быстро
    if (!j.known && j.abs > j.mEnd && j.done - j.lastCheck > info.rate * 2) {
      j.lastCheck = j.done;
      const r = j.m.result();
      if (r.blocks >= 5) j.target = Math.min(0, gainFor(r.lufs, r.peak));
    }
    const g0 = j.cur, sec = fr.h.bs / info.rate;
    const g1 = j.target > g0 ? Math.min(j.target, g0 + RAMP_UP * sec) : Math.max(j.target, g0 - RAMP_DOWN * sec);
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
    Object.assign(msg, { lufs: r.lufs, peak: r.peak, gain: j.cur, first: j.first, pre: j.pre, clip: j.stat.clip });
    jobs.delete(j.id);
  }
  postMessage(msg, [out.buffer]);
}

// Файл уже целиком в памяти телефона: громкость меряем заранее по всему файлу (40 кусков из разных мест),
// а не по первым ~15 с — иначе тихое вступление давало неверную поправку, и она «плыла» посреди песни
async function measureBlob(blob) {
  let info = null;
  for (let n = 262144; !info; n *= 4) {
    const b = new Uint8Array(await blob.slice(0, Math.min(blob.size, n)).arrayBuffer());
    info = parseInfo(b, b.length);
    if (!info && (n >= blob.size || n > 33554432)) return null;
  }
  const span = blob.size - info.first;
  const dur = info.total ? info.total / info.rate : span / 120000;
  const runs = Math.max(1, Math.min(40, Math.round(dur * 0.25 / 1.6)));
  const len = Math.ceil((span / Math.max(1, dur)) * 1.9) + 65536; // ~1,9 с звука
  const m = meter(info);
  for (let r = 0; r < runs; r++) {
    const o = info.first + Math.floor((span * r) / runs);
    measureRun(m, new Uint8Array(await blob.slice(o, Math.min(blob.size, o + len)).arrayBuffer()), info);
  }
  const res = m.result();
  return res.blocks >= 10 ? res : null;
}
function fail(id, err) { jobs.delete(id); postMessage({ id, err: String((err && err.message) || err) }); }
onmessage = (e) => {
  const m = e.data;
  try {
    if (m.op === 'open') {
      const j = { id: m.id, known: m.known, size: m.size || START_BYTES / 0.3, buf: new Uint8Array(Math.min(m.size || 1048576, 8 * 1048576)), len: 0, pos: 0, info: null, target: null, cur: 0, done: 0, lastCheck: 0, abs: 0, mEnd: 0, stat: { clip: 0 } };
      jobs.set(m.id, j);
      if (m.blob && !m.known) {
        // куски файла ждут, пока идёт замер (они приходят сразу следом)
        j.wait = measureBlob(m.blob).then((r) => { if (r) { j.known = [r.lufs, r.peak]; j.pre = r.lufs; } }, () => {});
      }
    } else if (m.op === 'close') jobs.delete(m.id);
    else if (m.op === 'feed') {
      const j = jobs.get(m.id);
      if (!j) return;
      if (j.wait) j.wait = j.wait.then(() => { if (jobs.get(m.id) === j) try { feed(j, m.chunk, m.fin); } catch (err) { fail(m.id, err); } });
      else feed(j, m.chunk, m.fin);
    }
  } catch (err) { fail(m.id, err); }
};
