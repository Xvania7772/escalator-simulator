// Громкость прямо в FLAC — без Web Audio (через него iPhone глушил звук на экране блокировки и в CarPlay).
// Каждый кадр раскодируется, сэмплы умножаются на усиление и кадр кодируется обратно теми же предсказателями
// (порядок, коэффициенты — из исходного кадра), поэтому размер файла почти не меняется. Плеер играет уже
// изменённый файл обычным <audio>, как и раньше.
// Громкость трека меряется по BS.1770 (как LUFS в стримингах) на выборке кадров.

const NEED = { need: true }; // данных не хватило — кадр не целиком

// ---------- CRC ----------
const CRC8 = new Uint8Array(256), CRC16 = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  CRC8[i] = c;
  let d = i << 8;
  for (let k = 0; k < 8; k++) d = d & 0x8000 ? ((d << 1) ^ 0x8005) & 0xffff : (d << 1) & 0xffff;
  CRC16[i] = d;
}
function crc16(b, from, to) { let c = 0; for (let i = from; i < to; i++) c = ((c << 8) & 0xffff) ^ CRC16[(c >> 8) ^ b[i]]; return c; }

const POW2 = []; for (let i = 0; i <= 53; i++) POW2.push(2 ** i);

// ---------- заголовок файла ----------
// {rate, ch, bps, total, first — где начинаются кадры, meta — байты заголовка для нового файла}
export function parseInfo(b, end) {
  let o = 0;
  if (end >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) o = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)); // ID3 перед FLAC
  if (o + 4 > end) return null;
  if (b[o] !== 0x66 || b[o + 1] !== 0x4c || b[o + 2] !== 0x61 || b[o + 3] !== 0x43) throw new Error('не FLAC');
  const start = o;
  o += 4;
  let info = null;
  for (;;) {
    if (o + 4 > end) return null;
    const last = b[o] & 0x80, type = b[o] & 0x7f, len = (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
    if (o + 4 + len > end) return null;
    if (type === 0) {
      const p = o + 4;
      info = {
        rate: (b[p + 10] << 12) | (b[p + 11] << 4) | (b[p + 12] >> 4),
        ch: ((b[p + 12] >> 1) & 7) + 1,
        bps: (((b[p + 12] & 1) << 4) | (b[p + 13] >> 4)) + 1,
        total: (b[p + 13] & 15) * 2 ** 32 + ((b[p + 14] << 24) >>> 0) + (b[p + 15] << 16) + (b[p + 16] << 8) + b[p + 17],
      };
    }
    o += 4 + len;
    if (last) break;
  }
  if (!info) throw new Error('нет STREAMINFO');
  // новый заголовок: те же блоки, но размеры кадров и MD5 неизвестны (содержимое другое).
  // Таблица перемотки (SEEKTABLE) — байтовые адреса кадров старого файла; в новом кадры другого размера,
  // и iPhone по ней прыгал в середину кадра — перемотка и переход с потока на файл посреди песни вешали звук.
  // Заменяем её пустым блоком той же длины (PADDING): без таблицы плеер ищет место по самим кадрам
  const meta = b.slice(start, o);
  for (let p = 4; p < meta.length;) {
    const type = meta[p] & 0x7f, len = (meta[p + 1] << 16) | (meta[p + 2] << 8) | meta[p + 3];
    if (type === 0) { meta.fill(0, p + 4 + 4, p + 4 + 10); meta.fill(0, p + 4 + 18, p + 4 + 34); }
    if (type === 3) { meta[p] = (meta[p] & 0x80) | 1; meta.fill(0, p + 4, p + 4 + len); }
    p += 4 + len;
  }
  info.first = o; info.meta = meta;
  return info;
}

// ---------- заголовок кадра ----------
const SR_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 16, 16];
const SS = [0, 8, 12, 0, 16, 20, 24, 32];
function frameHead(b, i, end, info) {
  if (i + 6 > end) throw NEED;
  if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf8) return null;
  const bsc = b[i + 2] >> 4, src = b[i + 2] & 15, ca = b[i + 3] >> 4, ssc = (b[i + 3] >> 1) & 7;
  if (!bsc || src === 15 || ca > 10 || ssc === 3 || (b[i + 3] & 1)) return null;
  const c = b[i + 4];
  const n = c < 0x80 ? 1 : (c & 0xe0) === 0xc0 ? 2 : (c & 0xf0) === 0xe0 ? 3 : (c & 0xf8) === 0xf0 ? 4 : (c & 0xfc) === 0xf8 ? 5 : (c & 0xfe) === 0xfc ? 6 : c === 0xfe ? 7 : 0;
  if (!n) return null;
  let p = i + 5 + n - 1;
  const extraBs = bsc === 6 ? 1 : bsc === 7 ? 2 : 0;
  if (p + extraBs + SR_BITS[src] / 8 + 1 > end) throw NEED;
  let bs;
  if (bsc === 1) bs = 192;
  else if (bsc <= 5) bs = 576 << (bsc - 2);
  else if (bsc === 6) bs = b[p] + 1;
  else if (bsc === 7) bs = ((b[p] << 8) | b[p + 1]) + 1;
  else bs = 256 << (bsc - 8);
  p += extraBs + SR_BITS[src] / 8;
  let crc = 0;
  for (let k = i; k < p; k++) crc = CRC8[crc ^ b[k]];
  if (crc !== b[p]) return null;
  const bps = ssc ? SS[ssc] : info.bps;
  const nch = ca < 8 ? ca + 1 : 2;
  if (nch !== info.ch && info.ch) return null;
  return { bs, ca, bps, nch, hdrEnd: p + 1 };
}

// ---------- чтение битов ----------
let D = null, BP = 0, BEND = 0; // данные, позиция в битах, конец в байтах
function rb(n) {
  let v = 0;
  while (n > 0) {
    const i = BP >> 3;
    if (i >= BEND) throw NEED;
    const off = BP & 7, take = 8 - off < n ? 8 - off : n;
    v = v * POW2[take] + ((D[i] >> (8 - off - take)) & ((1 << take) - 1));
    BP += take; n -= take;
  }
  return v;
}
function rbs(n) { if (!n) return 0; const v = rb(n); return v >= POW2[n - 1] ? v - POW2[n] : v; }
function unary() { // число нулей до единицы
  let q = 0;
  for (;;) {
    const i = BP >> 3;
    if (i >= BEND) throw NEED;
    const off = BP & 7, byte = (D[i] << off) & 0xff;
    if (byte) { const z = Math.clz32(byte) - 24; q += z; BP += z + 1; return q; }
    q += 8 - off; BP += 8 - off;
  }
}

// ---------- подкадр ----------
// возвращает описание (тип, порядок, коэффициенты, разбиение остатка) и пишет сэмплы в out
function readResidual(n, order, out, sf) {
  const method = rb(2);
  if (method > 1) throw new Error('метод остатка ' + method);
  const pbits = method ? 5 : 4, esc = method ? 31 : 15;
  const po = rb(4);
  sf.po = po;
  const parts = 1 << po, psz = n >> po;
  let k = order;
  for (let p = 0; p < parts; p++) {
    const cnt = p === 0 ? psz - order : psz;
    const param = rb(pbits);
    if (param === esc) {
      const nb = rb(5);
      for (let j = 0; j < cnt; j++) out[k++] = rbs(nb);
    } else if (param === 0) {
      for (let j = 0; j < cnt; j++) { const u = unary(); out[k++] = u & 1 ? -((u + 1) / 2) : u / 2; }
    } else {
      const m = POW2[param];
      for (let j = 0; j < cnt; j++) { const u = unary() * m + rb(param); out[k++] = u % 2 ? -((u + 1) / 2) : u / 2; }
    }
  }
}
function readSub(n, bits, out) {
  if (rb(1)) throw new Error('битый подкадр');
  const t = rb(6);
  let wasted = 0;
  if (rb(1)) wasted = unary() + 1;
  const sb = bits - wasted;
  const sf = { t: 0, order: 0, coefs: null, prec: 0, shift: 0, po: 0, w: wasted };
  if (t === 0) { sf.t = 0; const v = rbs(sb); for (let i = 0; i < n; i++) out[i] = v; }
  else if (t === 1) { sf.t = 1; for (let i = 0; i < n; i++) out[i] = rbs(sb); }
  else if (t >= 8 && t <= 12) {
    const o = t - 8; sf.t = 2; sf.order = o;
    for (let i = 0; i < o; i++) out[i] = rbs(sb);
    readResidual(n, o, out, sf);
    if (o === 1) for (let i = 1; i < n; i++) out[i] += out[i - 1];
    else if (o === 2) for (let i = 2; i < n; i++) out[i] += 2 * out[i - 1] - out[i - 2];
    else if (o === 3) for (let i = 3; i < n; i++) out[i] += 3 * out[i - 1] - 3 * out[i - 2] + out[i - 3];
    else if (o === 4) for (let i = 4; i < n; i++) out[i] += 4 * out[i - 1] - 6 * out[i - 2] + 4 * out[i - 3] - out[i - 4];
  } else if (t >= 32) {
    const o = t - 31; sf.t = 3; sf.order = o;
    for (let i = 0; i < o; i++) out[i] = rbs(sb);
    const prec = rb(4) + 1;
    if (prec === 16) throw new Error('точность LPC');
    const shift = rbs(5);
    if (shift < 0) throw new Error('сдвиг LPC');
    const c = new Float64Array(o);
    for (let j = 0; j < o; j++) c[j] = rbs(prec);
    sf.coefs = c; sf.prec = prec; sf.shift = shift;
    readResidual(n, o, out, sf);
    const div = POW2[shift];
    for (let i = o; i < n; i++) {
      let s = 0;
      for (let j = 0; j < o; j++) s += c[j] * out[i - 1 - j];
      out[i] += Math.floor(s / div);
    }
  } else throw new Error('тип подкадра ' + t);
  if (wasted) { const m = POW2[wasted]; for (let i = 0; i < n; i++) out[i] *= m; }
  return sf;
}

// ---------- кадр ----------
// Раскодировать кадр с позиции i: {h, subs, ch — каналы L/R (уже без стерео-разложения), end — конец кадра}
// end — сколько байт доступно; не хватило — исключение NEED. Не кадр (битый CRC) — null.
let chBuf = [];
function chan(k, n) { if (!chBuf[k] || chBuf[k].length < n) chBuf[k] = new Float64Array(Math.max(n, 4608)); return chBuf[k]; }
export function decodeFrame(b, i, end, info) {
  const h = frameHead(b, i, end, info);
  if (!h) return null;
  D = b; BP = h.hdrEnd * 8; BEND = end;
  const subs = [];
  for (let c = 0; c < h.nch; c++) {
    const side = (h.ca === 8 && c === 1) || (h.ca === 9 && c === 0) || (h.ca === 10 && c === 1);
    subs.push(readSub(h.bs, h.bps + (side ? 1 : 0), chan(c, h.bs)));
  }
  let byteEnd = (BP + 7) >> 3;
  if (byteEnd + 2 > end) throw NEED;
  if (crc16(b, i, byteEnd) !== ((b[byteEnd] << 8) | b[byteEnd + 1])) return null;
  // стерео-разложение → L/R
  const n = h.bs;
  if (h.ca >= 8) {
    const a = chBuf[0], s = chBuf[1];
    if (h.ca === 8) for (let k = 0; k < n; k++) s[k] = a[k] - s[k];
    else if (h.ca === 9) for (let k = 0; k < n; k++) a[k] = a[k] + s[k];
    else for (let k = 0; k < n; k++) { const m = a[k] * 2 + (s[k] & 1), d = s[k]; a[k] = Math.floor((m + d) / 2); s[k] = Math.floor((m - d) / 2); }
  }
  return { h, subs, start: i, end: byteEnd + 2, chs: chBuf };
}

// ---------- запись битов ----------
let W = new Uint8Array(1 << 16), WP = 0; // позиция в битах; буфер заранее обнулён
function wGrow(bits) {
  const need = ((WP + bits) >> 3) + 8;
  if (need <= W.length) return;
  const nw = new Uint8Array(Math.max(need, W.length * 2));
  nw.set(W.subarray(0, (WP >> 3) + 1));
  W = nw;
}
function wb(v, n) { // v ≥ 0, n ≤ 53
  while (n > 0) {
    const off = WP & 7, take = 8 - off < n ? 8 - off : n;
    const part = Math.floor(v / POW2[n - take]) & ((1 << take) - 1);
    W[WP >> 3] |= part << (8 - off - take);
    WP += take; n -= take;
  }
}
function wbs(v, n) { wb(v < 0 ? v + POW2[n] : v, n); }

function writeResidual(res, n, order, po) {
  // параметр Райса для каждого куска — лучший из трёх соседних
  const parts = 1 << po, psz = n >> po;
  const ks = new Array(parts);
  let maxk = 0, k0 = order;
  for (let p = 0; p < parts; p++) {
    const cnt = p === 0 ? psz - order : psz;
    let sum = 0;
    for (let j = k0; j < k0 + cnt; j++) { const r = res[j]; sum += r < 0 ? -2 * r - 1 : 2 * r; }
    let k = cnt > 0 && sum > cnt ? Math.floor(Math.log2(sum / cnt)) : 0;
    let best = k, bestBits = Infinity;
    for (let kk = Math.max(0, k - 1); kk <= Math.min(30, k + 1); kk++) {
      let bits = cnt * (kk + 1);
      const m = POW2[kk];
      for (let j = k0; j < k0 + cnt; j++) { const r = res[j]; bits += Math.floor((r < 0 ? -2 * r - 1 : 2 * r) / m); }
      if (bits < bestBits) { bestBits = bits; best = kk; }
    }
    ks[p] = best; if (best > maxk) maxk = best;
    k0 += cnt;
  }
  const method = maxk > 14 ? 1 : 0;
  wGrow(10);
  wb(method, 2); wb(po, 4);
  k0 = order;
  for (let p = 0; p < parts; p++) {
    const cnt = p === 0 ? psz - order : psz, k = ks[p], m = POW2[k];
    wGrow(6); wb(k, method ? 5 : 4);
    for (let j = k0; j < k0 + cnt; j++) {
      const r = res[j], u = r < 0 ? -2 * r - 1 : 2 * r;
      const q = Math.floor(u / m);
      wGrow(q + k + 2);
      WP += q; // нули уже на месте
      W[WP >> 3] |= 0x80 >> (WP & 7); WP++;
      if (k) wb(u - q * m, k);
    }
    k0 += cnt;
  }
}
let resBuf = new Float64Array(4608);
let wBuf = new Float64Array(4608);
function writeSub(sf, x, n, bits) {
  wGrow(bits * 34 + 64);
  let t = sf.t;
  // пустые младшие биты (16 бит в 24-битной обёртке и т.п.) — кодируем без них, иначе файл распухает
  let or = 0;
  for (let i = 0; i < n; i++) or |= x[i];
  let w = or ? 31 - Math.clz32(or & -or) : 0;
  if (w >= bits) w = 0;
  if (w) {
    if (wBuf.length < n) wBuf = new Float64Array(n);
    const m = POW2[w];
    for (let i = 0; i < n; i++) wBuf[i] = x[i] / m;
    x = wBuf; bits -= w;
  }
  const wflag = () => { if (!w) wb(0, 1); else { wb(1, 1); WP += w - 1; W[WP >> 3] |= 0x80 >> (WP & 7); WP++; } };
  if (t === 0) { for (let i = 1; i < n; i++) if (x[i] !== x[0]) { t = 1; break; } } // после округления «константа» могла перестать ею быть
  if (t === 0) { wb(0, 1); wb(0, 6); wflag(); wbs(x[0], bits); return; }
  if (t === 1) { wb(0, 1); wb(1, 6); wflag(); wGrow(bits * n + 8); for (let i = 0; i < n; i++) wbs(x[i], bits); return; }
  if (resBuf.length < n) resBuf = new Float64Array(n);
  const r = resBuf, o = sf.order;
  if (t === 2) {
    wb(0, 1); wb(8 + o, 6); wflag();
    for (let i = 0; i < o; i++) wbs(x[i], bits);
    if (o === 0) for (let i = 0; i < n; i++) r[i] = x[i];
    else if (o === 1) for (let i = 1; i < n; i++) r[i] = x[i] - x[i - 1];
    else if (o === 2) for (let i = 2; i < n; i++) r[i] = x[i] - 2 * x[i - 1] + x[i - 2];
    else if (o === 3) for (let i = 3; i < n; i++) r[i] = x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3];
    else for (let i = 4; i < n; i++) r[i] = x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4];
  } else {
    wb(0, 1); wb(31 + o, 6); wflag();
    for (let i = 0; i < o; i++) wbs(x[i], bits);
    wb(sf.prec - 1, 4); wbs(sf.shift, 5);
    const c = sf.coefs, div = POW2[sf.shift];
    for (let j = 0; j < o; j++) wbs(c[j], sf.prec);
    for (let i = o; i < n; i++) {
      let s = 0;
      for (let j = 0; j < o; j++) s += c[j] * x[i - 1 - j];
      r[i] = x[i] - Math.floor(s / div);
    }
  }
  writeResidual(r, n, o, sf.po);
}

// Перекодировать раскодированный кадр с усилением (g0 в начале кадра → g1 в конце). Возвращает байты кадра.
// clip — счётчик срезанных сэмплов (если усиление вывело за предел)
export function encodeFrame(b, fr, g0, g1, stat) {
  const h = fr.h, n = h.bs;
  // в исходнике младшие биты пустые — округляем до той же точности (иначе «16 бит в 24» станут настоящими 24)
  let qw = 99;
  for (const sf of fr.subs) qw = Math.min(qw, sf.w);
  const q = POW2[qw], lim = POW2[h.bps - 1], lo = -lim, hi = lim - q;
  for (let c = 0; c < h.nch; c++) {
    const x = chBuf[c];
    if (g0 === 1 && g1 === 1) continue;
    const dg = (g1 - g0) / n;
    for (let i = 0; i < n; i++) {
      let v = Math.round(x[i] * (g0 + dg * i) / q) * q;
      if (v > hi) { v = hi; stat.clip++; } else if (v < lo) { v = lo; stat.clip++; }
      x[i] = v;
    }
  }
  // снова стерео-разложение, как в исходном кадре
  if (h.ca >= 8) {
    const a = chBuf[0], s = chBuf[1];
    if (h.ca === 8) for (let k = 0; k < n; k++) s[k] = a[k] - s[k];
    else if (h.ca === 9) for (let k = 0; k < n; k++) { const l = a[k]; a[k] = l - s[k]; }
    else for (let k = 0; k < n; k++) { const l = a[k], rr = s[k]; a[k] = Math.floor((l + rr) / 2); s[k] = l - rr; }
  }
  W.fill(0, 0, Math.min(W.length, ((WP + 7) >> 3) + 8));
  WP = 0;
  wGrow((h.hdrEnd - fr.start) * 8);
  W.set(b.subarray(fr.start, h.hdrEnd), 0);
  WP = (h.hdrEnd - fr.start) * 8;
  for (let c = 0; c < h.nch; c++) {
    const side = (h.ca === 8 && c === 1) || (h.ca === 9 && c === 0) || (h.ca === 10 && c === 1);
    writeSub(fr.subs[c], chBuf[c], n, h.bps + (side ? 1 : 0));
  }
  wGrow(24);
  const len = (WP + 7) >> 3;
  const crc = crc16(W, 0, len);
  W[len] = crc >> 8; W[len + 1] = crc & 255;
  const out = W.slice(0, len + 2);
  W.fill(0, 0, len + 2); WP = 0;
  return out;
}

// ---------- громкость по BS.1770 ----------
function kFilter(rate) {
  let K = Math.tan(Math.PI * 1681.974450955533 / rate);
  const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416, Q = 0.7071752369554196;
  let a0 = 1 + K / Q + K * K;
  const f1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  K = Math.tan(Math.PI * 38.13547087602444 / rate);
  const Q2 = 0.5003270373238773;
  a0 = 1 + K / Q2 + K * K;
  const f2 = [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q2 + K * K) / a0];
  return [f1, f2];
}
// Мерило: копит квадраты после K-фильтра блоками по 400 мс.
export function meter(info) {
  const [f1, f2] = kFilter(info.rate);
  const st = []; for (let c = 0; c < info.ch; c++) st.push(new Float64Array(8));
  const blockN = Math.round(info.rate * 0.4), scale = 1 / POW2[info.bps - 1];
  const blocks = [];
  let acc = 0, cnt = 0, peak = 0;
  return {
    // каналы (до двух считаем как L/R; больше — первые два), n сэмплов; skip — сэмплы «прогрева» фильтра
    add(chs, n, warm) {
      const nc = Math.min(2, chs.length);
      for (let i = 0; i < n; i++) {
        let e = 0;
        for (let c = 0; c < nc; c++) {
          const x = chs[c][i] * scale, s = st[c];
          const ax = x < 0 ? -x : x; if (ax > peak && !warm) peak = ax;
          const y1 = f1[0] * x + f1[1] * s[0] + f1[2] * s[1] - f1[3] * s[2] - f1[4] * s[3];
          s[1] = s[0]; s[0] = x; s[3] = s[2]; s[2] = y1;
          const y2 = y1 - 2 * s[4] + s[5] - f2[3] * s[6] - f2[4] * s[7];
          s[5] = s[4]; s[4] = y1; s[7] = s[6]; s[6] = y2;
          e += y2 * y2;
        }
        if (warm) continue;
        acc += e; cnt++;
        if (cnt === blockN) { blocks.push(acc / cnt); acc = 0; cnt = 0; }
      }
    },
    cut() { acc = 0; cnt = 0; }, // разрыв (следующая выборка из другого места)
    result() {
      const L = (z) => -0.691 + 10 * Math.log10(z);
      const g1 = blocks.filter((z) => z > 0 && L(z) > -70);
      if (!g1.length) return { lufs: -70, peak, blocks: blocks.length };
      const m1 = g1.reduce((a, z) => a + z, 0) / g1.length;
      const g2 = g1.filter((z) => L(z) > L(m1) - 10);
      const m2 = g2.reduce((a, z) => a + z, 0) / g2.length;
      return { lufs: L(m2), peak, blocks: blocks.length };
    },
  };
}
// найти начало кадра с позиции i (для выборки из середины файла)
export function syncFrame(b, i, end, info) {
  for (; i + 16 < end; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf8) continue;
    try { const fr = decodeFrame(b, i, end, info); if (fr) return fr; } catch (e) { if (e === NEED) return null; }
  }
  return null;
}
// Громкость по выборке: ~runs кусков по ~1,6 с, равномерно по доступной части файла
export function measure(b, end, info, runs = 40) {
  const m = meter(info);
  const span = end - info.first;
  const runSamples = 1.6 * info.rate;
  const dur = info.total ? info.total / info.rate : span / 120000; // ~ байт в секунду у FLAC 16/44
  const n = Math.max(1, Math.min(runs, Math.round(dur * 0.25 / 1.6)));
  for (let r = 0; r < n; r++) {
    let fr = syncFrame(b, info.first + Math.floor((span * r) / n), end, info);
    if (!fr) continue;
    m.cut();
    m.add(chBuf, fr.h.bs, true); // первый кадр — прогрев фильтра
    for (let got = 0; got < runSamples;) {
      try { fr = decodeFrame(b, fr.end, end, info); } catch (e) { break; }
      if (!fr) break;
      m.add(chBuf, fr.h.bs, false);
      got += fr.h.bs;
    }
  }
  return m.result();
}

// один кусок для замера (вырезан из любого места файла): с ближайшего кадра ~1,6 с звука
export function measureRun(m, b, info) {
  let fr = syncFrame(b, 0, b.length, info);
  if (!fr) return;
  m.cut();
  m.add(chBuf, fr.h.bs, true);
  for (let got = 0, run = 1.6 * info.rate; got < run;) {
    try { fr = decodeFrame(b, fr.end, b.length, info); } catch (e) { break; }
    if (!fr) break;
    m.add(chBuf, fr.h.bs, false);
    got += fr.h.bs;
  }
}

export const TARGET = -16; // LUFS: как Apple Music
// усиление в дБ для трека: тихие поднимаем, но не выше, чем позволяет пик (иначе — искажения)
export function gainFor(lufs, peak) {
  let g = TARGET - lufs;
  if (g > 0 && peak > 0) g = Math.min(g, -20 * Math.log10(peak) - 0.3);
  return Math.max(-20, Math.min(12, g));
}

export { NEED };

// ---------- диагностика: номера первых кадров ----------
// Браузер считает время песни по номерам в заголовках кадров. Если в файле они сбиты (все 0, не по порядку),
// звук идёт, а позиция стоит — так в логе видно, виноват ли сам файл
function codedNum(b, i) {
  const c = b[i];
  const n = c < 0x80 ? 1 : (c & 0xe0) === 0xc0 ? 2 : (c & 0xf0) === 0xe0 ? 3 : (c & 0xf8) === 0xf0 ? 4 : (c & 0xfc) === 0xf8 ? 5 : (c & 0xfe) === 0xfc ? 6 : 7;
  let v = n === 1 ? c : n === 7 ? 0 : c & (0xff >> (n + 1));
  for (let k = 1; k < n; k++) v = v * 64 + (b[i + k] & 0x3f);
  return v;
}
export function probeFrames(b, end, k = 12) {
  const info = parseInfo(b, end);
  if (!info) return null;
  const frames = [];
  let i = info.first, varBlock = null;
  while (frames.length < k) {
    let fr = null;
    try { fr = decodeFrame(b, i, end, info); } catch (e) { break; }
    if (!fr) break;
    varBlock = b[i + 1] & 1;
    frames.push([codedNum(b, i + 4), fr.h.bs]);
    i = fr.end;
  }
  return { rate: info.rate, total: info.total, varBlock, frames };
}
