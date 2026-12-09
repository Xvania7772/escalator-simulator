// Быстрый AES-CTR для соединения с Telegram (обфускация транспорта: через неё проходит каждый байт).
// В библиотеке он побайтовый, с новым буфером на каждые 16 байт: ~40 мс на кусок 0,5 МБ в главном потоке —
// на iPhone это и «интерфейс замер на 600 мс», и потолок скорости загрузки. Здесь — тот же шифр, те же
// ключ и счётчик, но слово за словом и без лишних копий (сверено с оригиналом побайтно, см. коммит).
export function patchCtr(CTR) {
  if (!CTR || !CTR.prototype || CTR.prototype._fast) return;
  CTR.prototype._fast = true;
  CTR.prototype.encrypt = function (plain) {
    const out = Buffer.from(plain);
    const n = out.length;
    const ks = this._ks || (this._ks = new Uint8Array(16));
    let i = 0, idx = this._remainingCounterIndex;
    if (idx < 16 && this._remainingCounter) {
      if (this._remainingCounter !== ks) ks.set(this._remainingCounter);
      while (i < n && idx < 16) out[i++] ^= ks[idx++];
    }
    const cnt = this._counter, c = cnt._counter, aes = this._aes;
    const w = this._w || (this._w = new Uint32Array(4));
    while (i < n) {
      w[0] = (c[0] << 24) | (c[1] << 16) | (c[2] << 8) | c[3];
      w[1] = (c[4] << 24) | (c[5] << 16) | (c[6] << 8) | c[7];
      w[2] = (c[8] << 24) | (c[9] << 16) | (c[10] << 8) | c[11];
      w[3] = (c[12] << 24) | (c[13] << 16) | (c[14] << 8) | c[15];
      const e = aes.encrypt(w);
      cnt.increment();
      if (n - i >= 16) {
        for (let k = 0; k < 4; k++) {
          const x = e[k];
          out[i] ^= x >>> 24; out[i + 1] ^= (x >>> 16) & 255; out[i + 2] ^= (x >>> 8) & 255; out[i + 3] ^= x & 255;
          i += 4;
        }
        idx = 16;
      } else {
        for (let k = 0; k < 4; k++) {
          const x = e[k];
          ks[4 * k] = x >>> 24; ks[4 * k + 1] = (x >>> 16) & 255; ks[4 * k + 2] = (x >>> 8) & 255; ks[4 * k + 3] = x & 255;
        }
        idx = 0;
        while (i < n) out[i++] ^= ks[idx++];
      }
    }
    this._remainingCounter = ks;
    this._remainingCounterIndex = idx;
    return out;
  };
}

// Быстрая расшифровка AES-IGE (каждый ответ Telegram, в т.ч. куски файлов). В библиотеке — промежуточные
// массивы слов, срез на каждый блок и побайтовая запись результата. Тот же алгоритм, без лишних копий.
export function patchIge(IGE) {
  if (!IGE || !IGE.prototype || IGE.prototype._fast) return;
  IGE.prototype._fast = true;
  const orig = IGE.prototype.decryptIge;
  IGE.prototype.decryptIge = function (ct) {
    const ige = this.ige;
    if (!ige || !ige.cipher || !ige.iv || ige.iv.length !== 8 || ct.length % 16) return orig.call(this, ct);
    const cipher = ige.cipher, iv = ige.iv, n = ct.length;
    const out = Buffer.alloc(n), blk = new Uint32Array(4);
    let x0 = iv[0], x1 = iv[1], x2 = iv[2], x3 = iv[3], y0 = iv[4], y1 = iv[5], y2 = iv[6], y3 = iv[7];
    for (let p = 0; p < n; p += 16) {
      const c0 = (ct[p] << 24) | (ct[p + 1] << 16) | (ct[p + 2] << 8) | ct[p + 3];
      const c1 = (ct[p + 4] << 24) | (ct[p + 5] << 16) | (ct[p + 6] << 8) | ct[p + 7];
      const c2 = (ct[p + 8] << 24) | (ct[p + 9] << 16) | (ct[p + 10] << 8) | ct[p + 11];
      const c3 = (ct[p + 12] << 24) | (ct[p + 13] << 16) | (ct[p + 14] << 8) | ct[p + 15];
      blk[0] = c0 ^ y0; blk[1] = c1 ^ y1; blk[2] = c2 ^ y2; blk[3] = c3 ^ y3;
      const d = cipher.decrypt(blk);
      y0 = d[0] ^ x0; y1 = d[1] ^ x1; y2 = d[2] ^ x2; y3 = d[3] ^ x3;
      out[p] = y0 >>> 24; out[p + 1] = (y0 >>> 16) & 255; out[p + 2] = (y0 >>> 8) & 255; out[p + 3] = y0 & 255;
      out[p + 4] = y1 >>> 24; out[p + 5] = (y1 >>> 16) & 255; out[p + 6] = (y1 >>> 8) & 255; out[p + 7] = y1 & 255;
      out[p + 8] = y2 >>> 24; out[p + 9] = (y2 >>> 16) & 255; out[p + 10] = (y2 >>> 8) & 255; out[p + 11] = y2 & 255;
      out[p + 12] = y3 >>> 24; out[p + 13] = (y3 >>> 16) & 255; out[p + 14] = (y3 >>> 8) & 255; out[p + 15] = y3 & 255;
      x0 = c0; x1 = c1; x2 = c2; x3 = c3;
    }
    return out;
  };
}
