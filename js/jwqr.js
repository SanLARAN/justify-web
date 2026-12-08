'use strict';
// Минимальный QR-кодировщик (байтовый режим, коррекция M, версии 1–40, автоподбор маски) → SVG.
// Свой, без внешних сервисов: в ссылке-приглашении лежит ключ доступа к компьютеру.
(() => {
  // ёмкость: [кодовых слов коррекции на блок, блоков] для уровня M, версии 1..40
  const ECC = [10,1,16,1,26,1,18,2,24,2,16,4,18,4,22,4,22,5,26,5,30,5,22,8,22,9,24,9,24,10,28,10,28,11,26,13,26,14,26,16,26,17,28,17,28,18,28,20,28,21,28,23,28,25,28,26,28,28,28,29,28,31,28,33,28,35,28,37,28,38,28,40,28,43,28,45,28,47,28,49];
  const rawModules = (v) => {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  };
  const dataCw = (v) => Math.floor(rawModules(v) / 8) - ECC[(v - 1) * 2] * ECC[(v - 1) * 2 + 1];
  // GF(256)
  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const rsDiv = (deg) => {
    let g = [1];
    for (let i = 0; i < deg; i++) {
      const n = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { n[j] ^= g[j]; n[j + 1] ^= mul(g[j], EXP[i]); }
      g = n;
    }
    return g.slice(1);
  };
  const rsRem = (data, gen) => {
    const r = new Array(gen.length).fill(0);
    for (const b of data) {
      const f = b ^ r.shift();
      r.push(0);
      for (let i = 0; i < gen.length; i++) r[i] ^= mul(gen[i], f);
    }
    return r;
  };
  const alignPos = (v) => {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2;
    const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    const out = [6];
    for (let p = v * 4 + 10; out.length < n; p -= step) out.splice(1, 0, p);
    return out;
  };

  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let v = 1;
    for (; v <= 40; v++) if (bytes.length + (v < 10 ? 2 : 3) <= dataCw(v)) break;
    if (v > 40) throw new Error('слишком длинно для QR');
    // поток бит
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    const cap = dataCw(v) * 8;
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    // блоки + коррекция, перемешивание
    const eccLen = ECC[(v - 1) * 2], nb = ECC[(v - 1) * 2 + 1];
    const total = Math.floor(rawModules(v) / 8);
    const shortLen = Math.floor(total / nb), nShort = nb - (total % nb);
    const gen = rsDiv(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const len = shortLen - eccLen + (i < nShort ? 0 : 1);
      const d = data.slice(k, k + len); k += len;
      blocks.push({ d, e: rsRem(d, gen) });
    }
    const cw = [];
    for (let i = 0; i <= shortLen - eccLen; i++) for (const b of blocks) if (i < b.d.length) cw.push(b.d[i]);
    for (let i = 0; i < eccLen; i++) for (const b of blocks) cw.push(b.e[i]);
    // матрица
    const N = v * 4 + 17;
    const M = Array.from({ length: N }, () => new Array(N).fill(false));
    const F = Array.from({ length: N }, () => new Array(N).fill(false));
    const set = (x, y, on) => { M[y][x] = on; F[y][x] = true; };
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    };
    for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
    const ap = alignPos(v);
    for (const ax of ap) for (const ay of ap) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === N - 7) || (ax === N - 7 && ay === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const drawFormat = (mask) => {
      const d = (0 << 3) | mask; // уровень M = 00
      let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      const bit = (i) => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(N - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, N - 15 + i, bit(i));
      set(8, N - 8, true);
    };
    drawFormat(0);
    if (v >= 7) {
      let r = v;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) === 1, a = N - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, on); set(c, a, on); }
    }
    // данные зигзагом
    let i = 0;
    for (let right = N - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < N; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - vert : vert;
        if (!F[y][x] && i < cw.length * 8) { M[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
    const applyMask = (k) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x] && MASKS[k](x, y)) M[y][x] = !M[y][x]; };
    const penalty = () => {
      let p = 0;
      const runs = (get) => {
        for (let a = 0; a < N; a++) {
          let run = 1;
          for (let b = 1; b <= N; b++) {
            if (b < N && get(a, b) === get(a, b - 1)) run++;
            else { if (run >= 5) p += run - 2; run = 1; }
          }
          for (let b = 0; b + 10 < N + 1; b++) {
            const s = [];
            for (let k = 0; k < 11 && b + k < N; k++) s.push(get(a, b + k) ? 1 : 0);
            const t = s.join('');
            if (t === '10111010000' || t === '00001011101') p += 40;
          }
        }
      };
      runs((a, b) => M[a][b]); runs((a, b) => M[b][a]);
      let dark = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (M[y][x]) dark++;
        if (x < N - 1 && y < N - 1 && M[y][x] === M[y][x + 1] && M[y][x] === M[y + 1][x] && M[y][x] === M[y + 1][x + 1]) p += 3;
      }
      p += Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10;
      return p;
    };
    let best = 0, bestP = Infinity;
    for (let k = 0; k < 8; k++) { applyMask(k); drawFormat(k); const pk = penalty(); if (pk < bestP) { bestP = pk; best = k; } applyMask(k); }
    applyMask(best); drawFormat(best);
    return M;
  }

  window.JWQR = (text, scale = 5) => {
    const M = encode(text);
    const N = M.length, q = 4, S = (N + q * 2) * scale;
    let d = '';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (M[y][x]) d += `M${(x + q) * scale},${(y + q) * scale}h${scale}v${scale}h-${scale}z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  };
  window.JWQR.matrix = encode;
})();
