// Теги музыкального файла (для «Добавить музыку»): FLAC, MP3 (ID3v2, ID3v1), M4A. Файл читается кусками, целиком в память
// не берётся: в пачке их бывают сотни. Чего в тегах нет — берём из имени файла и папки.
// → { t, a, al, aa, y, n, disc, g, d, pic: {mime, bytes} | null }; pic — только если просили (wantPic)
const rd = async (f, o, n) => new Uint8Array(await f.slice(o, Math.min(f.size, o + n)).arrayBuffer());
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const l32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const syn = (b, o) => ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127);
const asc = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));
const u8 = (b) => new TextDecoder('utf-8').decode(b);
const DISC = /^(?:cd|disc|disk|диск)\s*[-_.]?\s*(\d+)\b/i; // папка диска внутри альбома: «CD1», «Диск 2»
// папки, которые ничего не говорят об исполнителе
const DULL = /^(загрузки|downloads?|telegram desktop|desktop|рабочий стол|music|музыка|my music|моя музыка|альбомы|albums?|flac|mp3|lossless|new|новая папка.*|новое|разное|temp|tmp)$/i;
const PIC_MAX = 20 * 1048576, TAG_MAX = 40 * 1048576;

// «латиница» в старых MP3 на деле часто windows-1251 («Êèíî» = «Кино»): букв с кодом > 0xC0 больше, чем обычных
function latin(b) {
  let hi = 0, lo = 0;
  for (const c of b) { if (c >= 0xc0 || c === 0xa8 || c === 0xb8) hi++; else if ((c | 32) >= 97 && (c | 32) <= 122) lo++; }
  return new TextDecoder(hi > lo ? 'windows-1251' : 'windows-1252').decode(b);
}
const num = (s) => { const m = /\d+/.exec(s || ''); return m ? parseInt(m[0], 10) : 0; };
const year = (s) => { const m = /(?:19|20)\d\d/.exec(s || ''); return m ? m[0] : ''; };

async function flac(f, o, out, wantPic) {
  let last = false;
  for (let k = 0; !last && k < 200 && o + 4 <= f.size; k++) {
    const h = await rd(f, o, 4), type = h[0] & 127, len = (h[1] << 16) | (h[2] << 8) | h[3];
    last = !!(h[0] & 128); o += 4;
    if (type === 0) {
      const b = await rd(f, o, 34), sr = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4), n = (b[13] & 15) * 4294967296 + u32(b, 14);
      if (sr) out.d = n / sr;
    } else if (type === 4) {
      const b = await rd(f, o, len);
      let p = 4 + l32(b, 0); const n = l32(b, p); p += 4;
      const m = {};
      for (let i = 0; i < n && p + 4 <= b.length; i++) {
        const l = l32(b, p), s = u8(b.subarray(p + 4, p + 4 + l)), e = s.indexOf('='); p += 4 + l;
        if (e > 0) { const key = s.slice(0, e).toUpperCase(), v = s.slice(e + 1).trim(); if (v) (m[key] || (m[key] = [])).push(v); }
      }
      const g = (...ks) => { for (const x of ks) if (m[x]) return m[x]; return []; };
      out.t = g('TITLE')[0] || ''; out.a = g('ARTIST').join(', '); out.al = g('ALBUM')[0] || '';
      out.aa = g('ALBUMARTIST', 'ALBUM ARTIST')[0] || ''; out.y = year(g('DATE', 'YEAR', 'ORIGINALDATE')[0]);
      out.n = num(g('TRACKNUMBER')[0]); out.disc = num(g('DISCNUMBER')[0]); out.g = g('GENRE').join(';');
    } else if (type === 6 && wantPic && len < PIC_MAX) {
      const b = await rd(f, o, len), front = u32(b, 0) === 3;
      if (!out.pic || (front && !out.pic.front)) {
        let p = 4; const ml = u32(b, p), mime = asc(b, p + 4, ml); p += 4 + ml; p += 4 + u32(b, p) + 16;
        const n = u32(b, p); out.pic = { mime, bytes: b.subarray(p + 4, p + 4 + n), front };
      }
    }
    o += len;
  }
}
function unsync(b) { const r = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { r[n++] = b[i]; if (b[i] === 255 && b[i + 1] === 0) i++; } return r.subarray(0, n); }
function text(b) {
  const e = b[0]; let s;
  if (e === 1 || e === 2) s = new TextDecoder(e === 2 || (b[1] === 254 && b[2] === 255) ? 'utf-16be' : 'utf-16le').decode(b.subarray(1));
  else s = e === 3 ? u8(b.subarray(1)) : latin(b.subarray(1));
  return s.split('\0').map((x) => x.replace(/^\ufeff/, '').trim()).filter(Boolean);
}
async function id3(f, out, wantPic) {
  const h = await rd(f, 0, 10), v = h[3], size = syn(h, 6);
  if (v < 2 || v > 4 || size > TAG_MAX) return 10 + size;
  // обложка не нужна — тег целиком не берём, картинку (бывает 1–3 МБ) перешагиваем: пересланное читается по сети
  const all = wantPic || (h[5] & 128 && v < 4);
  let b = all ? await rd(f, 10, size) : null, p = 0;
  if (h[5] & 128 && v < 4) b = unsync(b);
  const end = all ? b.length : size, get = async (o, n) => (all ? b.subarray(o, o + n) : rd(f, 10 + o, Math.min(n, size - o)));
  if (h[5] & 64 && v > 2) { const e = await get(0, 4); p = v === 4 ? syn(e, 0) : 4 + u32(e, 0); }
  const idn = v === 2 ? 3 : 4, hd = v === 2 ? 6 : 10;
  while (p + hd <= end) {
    const q = await get(p, hd);
    if (!q[0]) break;
    const id = asc(q, 0, idn), n = v === 2 ? (q[3] << 16) | (q[4] << 8) | q[5] : v === 4 ? syn(q, 4) : u32(q, 4), fl = v === 2 ? 0 : q[9];
    p += hd;
    if (n <= 0 || p + n > end) break;
    p += n;
    if (!wantPic && !/^T/.test(id)) continue;
    let x = await get(p - n, n);
    if (v === 4) { if (fl & 1) x = x.subarray(4); if (fl & 2 || h[5] & 128) x = unsync(x); }
    if (v !== 2 && fl & (v === 4 ? 12 : 192)) continue; // сжато или зашифровано
    const s = () => text(x);
    if (id === 'TIT2' || id === 'TT2') out.t = s()[0] || ''; else if (id === 'TPE1' || id === 'TP1') out.a = s().join(', ');
    else if (id === 'TPE2' || id === 'TP2') out.aa = s()[0] || ''; else if (id === 'TALB' || id === 'TAL') out.al = s()[0] || '';
    else if (/^(TDRC|TYER|TYE|TDOR|TORY)$/.test(id)) out.y = out.y || year(s()[0]);
    else if (id === 'TRCK' || id === 'TRK') out.n = num(s()[0]); else if (id === 'TPOS' || id === 'TPA') out.disc = num(s()[0]);
    else if (id === 'TCON' || id === 'TCO') out.g = s().map((q) => q.replace(/\(\d+\)/g, '')).filter((q) => q && !/^\d+$/.test(q)).join(';');
    else if ((id === 'APIC' || id === 'PIC') && wantPic && n < PIC_MAX) {
      const e = x[0]; let q = 1, mime;
      if (v === 2) { mime = /png/i.test(asc(x, 1, 3)) ? 'image/png' : 'image/jpeg'; q = 4; } else { while (x[q]) q++; mime = asc(x, 1, q - 1); q++; }
      const front = x[q++] === 3;
      if (e === 1 || e === 2) { while (q + 1 < x.length && (x[q] || x[q + 1])) q += 2; q += 2; } else { while (x[q]) q++; q++; }
      if (!out.pic || (front && !out.pic.front)) out.pic = { mime, bytes: x.subarray(q), front };
    }
  }
  return 10 + size;
}
async function id3v1(f, out) {
  const b = await rd(f, Math.max(0, f.size - 128), 128);
  if (asc(b, 0, 3) !== 'TAG') return;
  const s = (o, n) => { let e = o; while (e < o + n && b[e]) e++; return latin(b.subarray(o, e)).trim(); };
  out.t = out.t || s(3, 30); out.a = out.a || s(33, 30); out.al = out.al || s(63, 30); out.y = out.y || year(s(93, 4));
  if (!out.n && !b[125]) out.n = b[126];
}
async function m4a(f, out, wantPic) {
  for (let o = 0, k = 0; o + 8 <= f.size && k < 100; k++) {
    const h = await rd(f, o, 16); let n = u32(h, 0); const id = asc(h, 4, 4);
    if (n === 1) n = u32(h, 8) * 4294967296 + u32(h, 12); else if (n === 0) n = f.size - o;
    if (n < 8) return;
    if (id === 'moov' && n < TAG_MAX) { const b = await rd(f, o, n); walk(b, 8, b.length, out, wantPic); return; }
    o += n;
  }
}
function walk(b, o, end, out, wantPic) {
  while (o + 8 <= end) {
    const n = u32(b, o), id = asc(b, o + 4, 4), e = o + n;
    if (n < 8 || e > end) return;
    if (id === 'mvhd') { const v1 = b[o + 8] === 1, ts = u32(b, o + (v1 ? 28 : 20)), du = v1 ? u32(b, o + 32) * 4294967296 + u32(b, o + 36) : u32(b, o + 24); if (ts) out.d = du / ts; }
    else if (id === 'udta' || id === 'ilst') walk(b, o + 8, e, out, wantPic);
    else if (id === 'meta') walk(b, o + 12, e, out, wantPic);
    else if (/^(\u00a9(nam|ART|alb|day|gen)|aART|trkn|disk|covr)$/.test(id) && n > 24) {
      const dl = u32(b, o + 8), x = b.subarray(o + 24, Math.min(e, o + 8 + dl)), s = () => u8(x).trim();
      if (id === '\u00a9nam') out.t = s(); else if (id === '\u00a9ART') out.a = s(); else if (id === '\u00a9alb') out.al = s(); else if (id === 'aART') out.aa = s();
      else if (id === '\u00a9day') out.y = year(s()); else if (id === '\u00a9gen') out.g = s(); else if (id === 'trkn') out.n = (x[2] << 8) | x[3]; else if (id === 'disk') out.disc = (x[2] << 8) | x[3];
      else if (wantPic && !out.pic) out.pic = { mime: x[0] === 0x89 ? 'image/png' : 'image/jpeg', bytes: x, front: true };
    }
    o = e;
  }
}
// имя файла: «01 - Кино - Группа крови», «1-03. Название», «Кино - Группа крови»; папка: «Кино - Группа крови (1988)», «1988 - Группа крови»
export const baseDir = (d) => d.split('/').filter((x) => !DISC.test(x)).join('/');
export function fromName(name, dir = '') {
  let s = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  const o = { t: '', a: '', al: '', y: '', n: 0, disc: 0 };
  let m = /^(\d)[-.](\d{2})(?:\s*[-–—._)]\s*|\s+)(.+)$/.exec(s) || null;
  if (m) { o.disc = +m[1]; o.n = +m[2]; s = m[3]; } else if ((m = /^(\d{1,3})(?:\s*[-–—._)]+\s*|\s+)(\D.*)$/.exec(s)) && (/^0/.test(s) || /^\d+\s*[-–—._)]/.test(s))) { o.n = +m[1]; s = m[2]; }
  if ((m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(s))) { o.a = m[1]; o.t = m[2]; } else o.t = s;
  const dirs = dir.split('/').filter(Boolean), dm = dirs.length ? DISC.exec(dirs[dirs.length - 1]) : null;
  if (dm) o.disc = +dm[1];
  const parts = dirs.filter((x) => !DISC.test(x)), last = (parts[parts.length - 1] || '').replace(/_/g, ' ');
  if (last) {
    let d = last.replace(/\s*[[{](flac|mp3|web|cd|lossless|\d+\s*kbps|\d+[-/]\d+)[^\]}]*[\]}]/gi, '').trim();
    o.y = year((/[([](\d{4})[)\]]/.exec(d) || /^(\d{4})\s*[-–—.]/.exec(d) || [])[1]);
    if (o.y) d = d.replace(/\s*[([]\d{4}[)\]]\s*/, ' ').replace(/^\d{4}\s*[-–—.]\s*/, '').trim();
    m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(d);
    if (m) { o.da = m[1]; o.al = m[2].replace(/^\d{4}\s*[-–—]\s*/, ''); } else if ((o.n || o.y) && !DULL.test(d)) { // просто «Группа крови»: альбом, только если файлы пронумерованы или есть год
      o.al = d; const up = parts.length > 1 ? parts[parts.length - 2].replace(/_/g, ' ') : ''; if (up && !DULL.test(up)) o.da = up;
    }
  }
  return o;
}
// known — что о песне уже знает Telegram ({t, a}): важнее имени файла, но не тегов
export async function readTags(f, wantPic = false, dir = '', known = {}) {
  const out = { t: '', a: '', al: '', aa: '', y: '', n: 0, disc: 0, g: '', d: 0, pic: null };
  try {
    const h = await rd(f, 0, 12), sig = asc(h, 0, 4);
    let o = 0;
    if (sig.slice(0, 3) === 'ID3') { o = await id3(f, out, wantPic); }
    if (sig === 'fLaC' || (o && asc(await rd(f, o, 4), 0, 4) === 'fLaC')) await flac(f, o + 4, out, wantPic);
    else if (asc(h, 4, 4) === 'ftyp') await m4a(f, out, wantPic);
    else if (!/\.(wav|og[ga]|opus)$/i.test(f.name)) await id3v1(f, out);
  } catch (e) { /* битые теги — хватит имени файла */ }
  if (!wantPic) {
    out.t = out.t || known.t || ''; out.a = out.a || known.a || '';
    const n = fromName(f.name, dir);
    // альбом из папки — только когда в тегах нет ни названия, ни альбома: у одиночных песен с тегами папка — «Загрузки»
    if (!out.t) { out.t = n.t; out.a = out.a || n.a || n.da || ''; out.al = out.al || n.al; out.y = out.y || n.y; }
    if (!out.a) out.a = n.a || n.da || out.aa;
    out.n = out.n || n.n; out.disc = out.disc || n.disc;
  }
  return out;
}
