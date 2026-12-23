// Потоковое воспроизведение FLAC без подмены файла.
// Трек играет, пока качается: скачанное подряд начало режется на FLAC-кадры, кадры перепаковываются
// во фрагменты MP4 (так iPhone умеет FLAC через ManagedMediaSource, iOS 17.1+) и дописываются
// в один и тот же поток. Файл не подменяется — поэтому и запинки нет.
// Если телефон так не умеет — плеер играет по-старому (ждёт полный файл).

// ---------- CRC FLAC ----------
const CRC8 = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  CRC8[i] = c;
}

// Заголовок кадра FLAC в позиции i: размер блока (в сэмплах) или 0, если это не заголовок. -1 — мало данных.
// want — номер кадра (или первого сэмпла, у переменного блока), который должен тут стоять; -1 — не проверять
function frameHeader(b, i, end, info, want = -1) {
  if (i + 16 > end) return -1;
  if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf8) return 0;
  const bs = b[i + 2] >> 4, sr = b[i + 2] & 15, ch = b[i + 3] >> 4, ss = (b[i + 3] >> 1) & 7;
  if (!bs || sr === 15 || ch > 10 || ss === 3 || b[i + 3] & 1) return 0;
  const c = b[i + 4];
  const n = c < 0x80 ? 1 : (c & 0xe0) === 0xc0 ? 2 : (c & 0xf0) === 0xe0 ? 3 : (c & 0xf8) === 0xf0 ? 4 : (c & 0xfc) === 0xf8 ? 5 : (c & 0xfe) === 0xfc ? 6 : c === 0xfe ? 7 : 0;
  if (!n) return 0;
  let p = i + 4 + 1;
  let num = c & [0, 0x7f, 0x1f, 0x0f, 0x07, 0x03, 0x01, 0][n];
  for (let k = 1; k < n; k++, p++) { if ((b[p] & 0xc0) !== 0x80) return 0; num = num * 64 + (b[p] & 0x3f); }
  if (want >= 0 && num !== want) return 0;
  let size;
  if (bs === 1) size = 192;
  else if (bs <= 5) size = 576 << (bs - 2);
  else if (bs === 6) size = b[p++] + 1;
  else if (bs === 7) { size = ((b[p] << 8) | b[p + 1]) + 1; p += 2; }
  else size = 256 << (bs - 8);
  if (sr === 12) p += 1; else if (sr === 13 || sr === 14) p += 2;
  let crc = 0;
  for (let k = i; k < p; k++) crc = CRC8[crc ^ b[k]];
  if (crc !== b[p]) return 0;
  if (info) {
    if (info.maxBlock >= 16 && size > info.maxBlock) return 0;
    if ((ch < 8 ? ch + 1 : 2) !== info.channels) return 0;
  }
  return size;
}

// Нарезка FLAC на кадры по мере скачивания. Граница кадра — следующий правильный заголовок: синхрокод,
// CRC-8 заголовка, число каналов и номер кадра ровно следующий по порядку — ложные срабатывания практически исключены.
// Ищем только байты 0xFF (встроенный indexOf), а не считаем CRC по каждому байту: на iPhone это не тормозит интерфейс.
export class FlacFrames {
  constructor() { this.info = null; this.frames = []; this.fs = -1; this.scan = 0; this.ts = 0; this.fin = false; this.vbs = false; }
  // b — весь файл (скачано подряд до end), final — файл докачан
  feed(b, end, final) {
    if (this.fin) return;
    if (!this.info && !this.parseHead(b, end)) {
      if (final) throw new Error('не FLAC');
      return;
    }
    const v = b.subarray(0, end);
    let i = Math.max(this.scan, this.fs + 2);
    for (;;) {
      const j = v.indexOf(0xff, i);
      if (j < 0) { i = end; break; }
      const want = this.vbs ? this.ts + this.curBlock : this.frames.length + 1;
      const h = frameHeader(b, j, end, this.info, want);
      if (h < 0) { if (!final) { i = j; break; } i = j + 1; continue; }
      if (h > 0) { this.push(this.fs, j); this.fs = j; this.curBlock = h; i = j + 2; } else i = j + 1;
    }
    this.scan = i;
    if (final && i >= end) {
      // последний кадр; теги в конце файла (ID3v1) отбрасываем
      let e = end;
      if (e - 128 > this.fs && b[e - 128] === 0x54 && b[e - 127] === 0x41 && b[e - 126] === 0x47) e -= 128;
      if (e > this.fs) this.push(this.fs, e);
      this.fin = true;
    }
  }
  push(o, e) {
    // длительность кадра — из его заголовка (у последнего, короткого кадра там же его настоящая длина)
    const d = this.curBlock;
    this.frames.push({ o, n: e - o, ts: this.ts, d });
    this.ts += d;
  }
  parseHead(b, end) {
    let p = 0;
    if (end < 4) return false;
    if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) { // ID3v2 перед FLAC
      if (end < 10) return false;
      p = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
      if (end < p + 4) return false;
    }
    if (b[p] !== 0x66 || b[p + 1] !== 0x4c || b[p + 2] !== 0x61 || b[p + 3] !== 0x43) throw new Error('не FLAC');
    p += 4;
    let si = null;
    for (;;) {
      if (p + 4 > end) return false;
      const last = b[p] & 0x80, type = b[p] & 0x7f, len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
      if (p + 4 + len > end) return false;
      if (type === 0) si = b.slice(p + 4, p + 4 + 34);
      p += 4 + len;
      if (last) break;
    }
    if (!si) throw new Error('нет STREAMINFO');
    const rate = (si[10] << 12) | (si[11] << 4) | (si[12] >> 4);
    const channels = ((si[12] >> 1) & 7) + 1, bps = (((si[12] & 1) << 4) | (si[13] >> 4)) + 1;
    const total = (si[13] & 15) * 4294967296 + ((si[14] << 24) >>> 0) + (si[15] << 16) + (si[16] << 8) + si[17];
    const maxBlock = (si[2] << 8) | si[3];
    if (!rate) throw new Error('частота 0');
    this.info = { si, rate, channels, bps, total, maxBlock };
    const h = frameHeader(b, p, end, this.info, 0);
    if (h < 0) { this.info = null; return false; }
    if (!h) throw new Error('нет первого кадра');
    this.fs = p; this.scan = p + 2; this.curBlock = h; this.vbs = !!(b[p + 1] & 1);
    return true;
  }
}

// ---------- MP4 ----------
function box(type, ...parts) {
  let n = 8;
  for (const x of parts) n += x.length;
  const o = new Uint8Array(n);
  const v = new DataView(o.buffer);
  v.setUint32(0, n);
  for (let k = 0; k < 4; k++) o[4 + k] = type.charCodeAt(k);
  let p = 8;
  for (const x of parts) { o.set(x, p); p += x.length; }
  return o;
}
function bytes(...vals) { // [ширина, значение]…
  let n = 0;
  for (let k = 0; k < vals.length; k += 2) n += vals[k];
  const o = new Uint8Array(n), v = new DataView(o.buffer);
  let p = 0;
  for (let k = 0; k < vals.length; k += 2) {
    const w = vals[k], x = vals[k + 1];
    if (typeof x === 'string') for (let i = 0; i < w; i++) o[p + i] = x.charCodeAt(i) || 0;
    else if (w === 1) v.setUint8(p, x); else if (w === 2) v.setUint16(p, x); else if (w === 4) v.setUint32(p, x >>> 0);
    else if (w === 8) { v.setUint32(p, Math.floor(x / 4294967296)); v.setUint32(p + 4, x >>> 0); }
    p += w;
  }
  return o;
}
const full = (type, ver, flags, ...parts) => box(type, bytes(1, ver, 1, flags >> 16, 2, flags & 0xffff), ...parts);
const MATRIX = bytes(4, 0x10000, 4, 0, 4, 0, 4, 0, 4, 0x10000, 4, 0, 4, 0, 4, 0, 4, 0x40000000);

export function initSegment(info) {
  const z = (n) => new Uint8Array(n);
  const dfLa = full('dfLa', 0, 0, bytes(1, 0x80, 1, 0, 2, 34), info.si);
  const entry = box('fLaC', z(6), bytes(2, 1, 4, 0, 4, 0, 2, info.channels, 2, info.bps, 2, 0, 2, 0, 4, info.rate <= 65535 ? info.rate * 65536 : 0), dfLa);
  const stbl = box('stbl', full('stsd', 0, 0, bytes(4, 1), entry), full('stts', 0, 0, bytes(4, 0)), full('stsc', 0, 0, bytes(4, 0)), full('stsz', 0, 0, bytes(4, 0, 4, 0)), full('stco', 0, 0, bytes(4, 0)));
  const minf = box('minf', full('smhd', 0, 0, bytes(2, 0, 2, 0)), box('dinf', full('dref', 0, 0, bytes(4, 1), full('url ', 0, 1))), stbl);
  const mdia = box('mdia', full('mdhd', 0, 0, bytes(4, 0, 4, 0, 4, info.rate, 4, 0, 2, 0x55c4, 2, 0)), full('hdlr', 0, 0, bytes(4, 0, 4, 'soun', 12, ''), bytes(13, 'SoundHandler')), minf);
  const tkhd = full('tkhd', 0, 3, bytes(4, 0, 4, 0, 4, 1, 4, 0, 4, 0, 8, 0, 2, 0, 2, 0, 2, 0x100, 2, 0), MATRIX, bytes(4, 0, 4, 0));
  const mvhd = full('mvhd', 0, 0, bytes(4, 0, 4, 0, 4, 1000, 4, 0, 4, 0x10000, 2, 0x100, 10, ''), MATRIX, bytes(24, '', 4, 2));
  const moov = box('moov', mvhd, box('trak', tkhd, mdia), box('mvex', full('trex', 0, 0, bytes(4, 1, 4, 1, 4, 0, 4, 0, 4, 0))));
  return concat([box('ftyp', bytes(4, 'iso6', 4, 0, 4, 'iso6', 4, 'mp41')), moov]);
}
function concat(arr) {
  let n = 0;
  for (const x of arr) n += x.length;
  const o = new Uint8Array(n);
  let p = 0;
  for (const x of arr) { o.set(x, p); p += x.length; }
  return o;
}
// фрагмент из кадров [a, z)
export function fragment(src, frames, a, z, seq) {
  const cnt = z - a;
  const trunBody = new Uint8Array(8 + cnt * 8), tv = new DataView(trunBody.buffer);
  tv.setUint32(0, cnt);
  let data = 0;
  for (let k = 0; k < cnt; k++) { const f = frames[a + k]; tv.setUint32(8 + k * 8, f.d); tv.setUint32(12 + k * 8, f.n); data += f.n; }
  const trun = full('trun', 0, 0x301, trunBody);
  const traf = box('traf', full('tfhd', 0, 0x20000, bytes(4, 1)), full('tfdt', 1, 0, bytes(8, frames[a].ts)), trun);
  const moof = box('moof', full('mfhd', 0, 0, bytes(4, seq)), traf);
  // смещение данных в trun: от начала moof до первого байта в mdat
  const off = moof.length + 8;
  const tp = moof.length - trun.length + 16;
  new DataView(moof.buffer).setUint32(tp, off);
  const out = new Uint8Array(moof.length + 8 + data);
  out.set(moof, 0);
  new DataView(out.buffer).setUint32(moof.length, 8 + data);
  out.set([0x6d, 0x64, 0x61, 0x74], moof.length + 4);
  let p = moof.length + 8;
  for (let k = a; k < z; k++) { const f = frames[k]; out.set(src.subarray(f.o, f.o + f.n), p); p += f.n; }
  return out;
}

// ---------- поддержка ----------
let support;
export function streamCodec() {
  if (support !== undefined) return support;
  support = '';
  try {
    const MS = window.ManagedMediaSource || window.MediaSource;
    // сначала «fLaC»: Safari запоминает ответ без учёта регистра, и проверка «flac» первой испортила бы ответ
    if (MS) for (const c of ['fLaC', 'flac']) if (MS.isTypeSupported('audio/mp4; codecs="' + c + '"')) { support = c; break; }
  } catch (e) {}
  return support;
}
export const streamKind = () => (window.ManagedMediaSource ? 'ManagedMediaSource' : window.MediaSource ? 'MediaSource' : 'нет');

// ---------- поток ----------
const START_SEC = 3; // играть, когда впереди есть столько секунд звука
const BATCH = 768 * 1024;
// сколько секунд вперёд телефон даёт держать в буфере (узнаём по первой нехватке и помним до перезапуска)
let learnedAhead = Infinity;
// Настоящее время звука в <audio>. На компьютере player.js подменяет audio.currentTime временем внутри песни
// (в одном потоке подряд идёт несколько песен — «без пауз»), поэтому поток смотрит на исходное.
let CT = null;
export const rawTime = (a) => { if (!CT) CT = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'); return CT.get.call(a); };
export const isFlac = (b) => !!b && b.length > 4096 && (() => { let p = 0; if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) p = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f)); return b[p] === 0x66 && b[p + 1] === 0x4c && b[p + 2] === 0x61 && b[p + 3] === 0x43; })();
export function createStream(audio, log) {
  const MMS = window.ManagedMediaSource;
  const MS = MMS || window.MediaSource;
  const ms = new MS();
  // Песни в потоке: обычно одна. «Без пауз» (компьютер) дописывает следующую сразу за последним сэмплом этой.
  // base — с какой секунды потока песня начинается (у следующей известно, когда эта разобрана до конца)
  const part = (base) => ({ ff: new FlacFrames(), buf: null, avail: 0, final: false, base, sent: 0 });
  const parts = [part(0)];
  let cur = 0, inited = null, cut = null, trim = 0;
  let sb = null, dead = false;
  let quotaUntil = 0, seq = 1, ahead = learnedAhead, eos = false, readyRes, failRes, readyDone = false;
  const s = {};
  s.ready = new Promise((r) => { readyRes = r; });
  s.failed = new Promise((r) => { failRes = r; });
  if (MMS) audio.disableRemotePlayback = true;
  s.url = URL.createObjectURL(ms);
  const fail = (why) => { if (dead) return; dead = true; failRes(why); };
  const openT = setTimeout(() => fail('поток не открылся'), 5000);
  ms.addEventListener('sourceopen', () => {
    clearTimeout(openT);
    if (dead || sb) return; // поток открывается заново и когда после конца дописывают ещё — буфер уже есть
    try { sb = ms.addSourceBuffer('audio/mp4; codecs="' + streamCodec() + '"'); }
    catch (e) { fail('addSourceBuffer: ' + (e.name || e.message)); return; }
    sb.addEventListener('updateend', pump);
    sb.addEventListener('error', () => fail('ошибка буфера'));
    try { sb.addEventListener('bufferedchange', pump); } catch (e) {}
    pump();
  });
  if (MMS) { try { ms.addEventListener('startstreaming', () => pump()); } catch (e) {} }
  const onA = () => pump();
  for (const ev of ['timeupdate', 'seeking', 'waiting']) audio.addEventListener(ev, onA);

  const rate = (p) => p.ff.info.rate;
  const tOf = (p, k) => p.base + (k < p.ff.frames.length ? p.ff.frames[k].ts : p.ff.ts) / rate(p);
  function frameAt(p, t) { // первый кадр, который кончается позже t
    const fr = p.ff.frames, x = (t - p.base) * rate(p);
    let lo = 0, hi = fr.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (fr[m].ts + fr[m].d > x + 1) hi = m; else lo = m + 1; }
    return lo;
  }
  function rangeAt(t) {
    const r = sb.buffered;
    for (let k = 0; k < r.length; k++) if (r.start(k) - 0.3 <= t && t <= r.end(k) + 0.05) return [r.start(k), r.end(k)];
    return null;
  }
  function checkReady() {
    if (readyDone || !sb) return;
    const p = parts[0], ff = p.ff, t = rawTime(audio), r = rangeAt(t);
    const total = ff.info && ff.info.total ? ff.info.total / rate(p) : 0;
    if (r && (r[1] - t >= START_SEC || (ff.fin && p.sent >= ff.frames.length) || (total && r[1] >= total - 0.1))) { readyDone = true; readyRes(); }
  }
  function parse() {
    for (let k = cur; k < parts.length; k++) {
      const p = parts[k];
      if (!p.buf) break;
      try {
        p.ff.feed(p.buf, p.avail, p.final);
        const i = p.ff.info, a = parts[cur].ff.info;
        if (k > cur && i && a && (i.rate !== a.rate || i.channels !== a.channels || i.bps !== a.bps)) throw new Error('другой формат');
      } catch (e) {
        if (k === cur) { fail(e.message); return false; }
        for (const x of parts.splice(k)) x.bad = e.message; // следующая не подходит — эта доиграет, та начнётся как обычно
        break;
      }
      if (p.ff.fin && parts[k + 1] && parts[k + 1].base == null) parts[k + 1].base = p.base + p.ff.ts / rate(p);
      if (!p.ff.fin) break;
    }
    return true;
  }
  // следующая песня готова к дописыванию: место известно и начало разобрано
  const readyPart = (p) => !!(p && p.base != null && p.ff.info && p.ff.frames.length);
  function pump() {
    if (dead || !sb || sb.updating || !parts[cur].buf) return;
    if (!parse()) return;
    if (!parts[cur].ff.info) return;
    const t = rawTime(audio);
    try {
      if (cut != null) { // следующую отменили — убираем её уже дописанное начало
        const c = cut; cut = null;
        if (sb.buffered.length && sb.buffered.end(sb.buffered.length - 1) > c + 0.001) { sb.remove(c, Infinity); return; }
      }
      if (trim) { const x = trim; trim = 0; if (sb.buffered.length && sb.buffered.start(0) < x) { sb.remove(0, x); return; } }
      if (quotaUntil && t < quotaUntil && !audio.seeking && rangeAt(t)) { checkReady(); return; }
      quotaUntil = 0;
      if (!inited) { inited = parts[cur]; if (sb.timestampOffset !== inited.base) sb.timestampOffset = inited.base; sb.appendBuffer(initSegment(inited.ff.info)); return; }
      const r = rangeAt(t);
      let k = cur, p = parts[k], from;
      for (;;) {
        // нет данных под этим местом — перемотали или телефон выкинул кусок из памяти: дописываем с текущего места
        const e = r ? r[1] : t;
        from = k > cur && e < p.base + 0.001 ? 0 : frameAt(p, e);
        if (r && from < p.sent && r[1] > tOf(p, p.sent) - 1) from = p.sent;
        if (from >= p.ff.frames.length && p.ff.fin && readyPart(parts[k + 1])) { p = parts[++k]; continue; }
        break;
      }
      if (p !== inited) {
        // переход к другой песне потока: её заголовок и её место на общей шкале (заодно открывает поток, если он был закончен)
        sb.timestampOffset = p.base; inited = p; eos = false;
        sb.appendBuffer(initSegment(p.ff.info));
        return;
      }
      if (!p.durSet && p.ff.info.total && ms.readyState === 'open') {
        p.durSet = true;
        const d = p.base + p.ff.info.total / rate(p);
        if (!k || !(ms.duration >= d)) ms.duration = d;
      }
      checkReady();
      let to = from, size = 0;
      while (to < p.ff.frames.length && size < BATCH && tOf(p, to) < t + ahead) { size += p.ff.frames[to].n; to++; }
      if (to > from) {
        eos = false;
        sb.appendBuffer(fragment(p.buf, p.ff.frames, from, to, seq++));
        p.sent = to;
        return;
      }
      if (p.ff.fin && !eos && k === parts.length - 1 && p.sent >= p.ff.frames.length && r && ms.readyState === 'open') {
        eos = true;
        ms.endOfStream();
      }
    } catch (e) {
      if (e && e.name === 'QuotaExceededError') {
        // память буфера кончилась: убираем сыгранное, вперёд держим меньше
        // (раньше тут был замкнутый круг: убрать уже убранное → updateend → снова дописать → снова «полон» —
        // по 10 раз в секунду, сотни строк в логе и занятый процессор)
        const was = ahead;
        ahead = learnedAhead = Math.max(20, Math.min(ahead, 120) / 2);
        if (ahead !== was) log('поток: буфер полон, держу вперёд ' + ahead + ' с');
        const r0 = sb.buffered.length ? sb.buffered.start(0) : t;
        try { if (t > 15 && r0 < t - 10.5) { sb.remove(0, t - 10); return; } } catch (e2) {}
        // убирать нечего — дописываем, когда сыграется ещё немного
        quotaUntil = t + 5;
        setTimeout(pump, 5000);
        return;
      }
      fail((e && (e.name + ' ' + e.message)) || String(e));
    }
  }
  s.push = (b, end, isFinal) => { if (dead) return; const p = parts[0]; p.buf = b; p.avail = end; p.final = !!isFinal; pump(); };
  // готовый файл — порциями: разбор 30 МБ разом заметно подвесил бы интерфейс
  const feed = (p, u) => { const step = () => { if (dead || !parts.includes(p)) return; p.buf = u; p.avail = Math.min(u.length, p.avail + 3e6); p.final = p.avail === u.length; pump(); if (!p.final) setTimeout(step, 20); }; step(); };
  s.whole = (u) => feed(parts[0], u);
  // ---------- без пауз ----------
  s.chain = (u) => { const p = part(null); parts.push(p); feed(p, u); return p; };
  s.unchain = () => { const x = parts.splice(cur + 1); if (!x.length) return; if (x[0].base != null && x[0].sent) cut = x[0].base; if (x.includes(inited)) inited = null; const p = parts[cur]; p.durSet = false; eos = false; pump(); };
  // заиграла следующая: прошлая больше не нужна — освобождаем её файл и звук
  s.advance = () => { const p = parts[cur++]; p.buf = null; p.ff.frames = []; trim = Math.max(0, parts[cur].base - 2); pump(); };
  s.partDur = () => { const f = parts[cur].ff; return f.info ? (f.fin ? f.ts : f.info.total) / f.info.rate : 0; };
  s.fail = fail;
  s.alive = () => !dead;
  s.close = () => {
    dead = true; clearTimeout(openT);
    for (const ev of ['timeupdate', 'seeking', 'waiting']) audio.removeEventListener(ev, onA);
    setTimeout(() => URL.revokeObjectURL(s.url), 3000);
    for (const p of parts) { p.buf = null; p.ff.frames = []; }
  };
  return s;
}
