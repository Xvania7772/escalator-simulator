// Начало FLAC: теги, вшитая обложка (бывает 1–10 МБ) и только потом звук. Для быстрого старта обложка не нужна:
// идём по заголовкам блоков (в каждом — его длина) и находим куски файла, целиком лежащие внутри них, —
// их качаем последними, а звук — сразу. Разбор файла (stream.js) эти блоки пропускает по длине, внутрь не смотрит.
export function flacLead(chunk, parts) {
  const skip = new Uint8Array(parts);
  let p = 0, state = 0; // 0 — начало файла, 1 — блоки, 2 — звук найден, 3 — не FLAC
  return {
    skip,
    get at() { return state === 2 ? p : -1; }, // где начинается звук
    // has(a, z) — скачаны ли байты [a, z)
    walk(b, has) {
      while (state < 2) {
        if (state === 0) {
          if (!has(p, p + 10)) return;
          if (p === 0 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) { p = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f)); mark(0, p); if (p + 10 > b.length) state = 3; continue; }
          if (b[p] !== 0x66 || b[p + 1] !== 0x4c || b[p + 2] !== 0x61 || b[p + 3] !== 0x43) { state = 3; return; }
          p += 4; state = 1;
          continue;
        }
        if (!has(p, p + 4)) return;
        const last = b[p] & 0x80, len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
        const from = p + 4;
        p = from + len;
        if (p >= b.length) { state = 3; return; } // длина врёт — качаем подряд, как обычно
        mark(from, p);
        if (last) state = 2;
      }
    },
  };
  function mark(a, z) { for (let i = Math.ceil(a / chunk); (i + 1) * chunk <= z; i++) if (i > 0) skip[i] = 1; }
}
