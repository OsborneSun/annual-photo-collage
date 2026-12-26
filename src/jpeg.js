// Browser JPEG export. Large posters use a single 4:4:4 JPEG stream encoded
// in horizontal bands, so no canvas or raw pixel array needs to hold 6K × 6K.
(() => {
  'use strict';
  const MIME = 'image/jpeg';
  const QUALITY = 95;
  const pause = () => new Promise(resolve => setTimeout(resolve, 0));

  function surface(w, h, read) {
    const canvas = document.createElement('canvas');
    try {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: read});
      // Some browsers return a context even when no backing store was allocated.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w - 1, h - 1, 1, 1);
      if (ctx.getImageData(w - 1, h - 1, 1, 1).data[0] === 255) return ctx;
    } catch (_) { /* Retry on a smaller surface. */ }
    canvas.width = 0;
    return null;
  }

  async function draw(ctx, render, x, y, w, h) {
    ctx.save();
    try {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      ctx.beginPath();
      ctx.translate(-x, -y);
      await render(ctx, {x, y, w, h});
    } finally {
      ctx.restore();
    }
  }

  async function nativeJPEG(w, h, render) {
    const ctx = surface(w, h, false);
    if (!ctx) return null;
    try {
      if (!ctx.canvas.toBlob) return null;
      await draw(ctx, render, 0, 0, w, h);
      if (ctx.isContextLost && ctx.isContextLost()) return null;
      const blob = await new Promise(resolve => {
        try { ctx.canvas.toBlob(resolve, MIME, QUALITY / 100); }
        catch (_) { resolve(null); }
      });
      return blob && blob.size && blob.type === MIME ? blob : null;
    } finally {
      ctx.canvas.width = 0;
    }
  }

  // JPEG baseline tables (ITU-T T.81, Annex K), natural frequency order.
  const zigzag = Uint8Array.of(
     0, 1, 8,16, 9, 2, 3,10, 17,24,32,25,18,11, 4, 5,
    12,19,26,33,40,48,41,34, 27,20,13, 6, 7,14,21,28,
    35,42,49,56,57,50,43,36, 29,22,15,23,30,37,44,51,
    58,59,52,45,38,31,39,46, 53,60,61,54,47,55,62,63
  );
  const quant = [
    [16,11,10,16,24,40,51,61, 12,12,14,19,26,58,60,55,
     14,13,16,24,40,57,69,56, 14,17,22,29,51,87,80,62,
     18,22,37,56,68,109,103,77, 24,35,55,64,81,104,113,92,
     49,64,78,87,103,121,120,101, 72,92,95,98,112,100,103,99],
    [17,18,24,47,99,99,99,99, 18,21,26,66,99,99,99,99,
     24,26,56,99,99,99,99,99, 47,66,99,99,99,99,99,99,
     ...Array(32).fill(99)]
  ].map(table => table.map(v => Math.max(1, Math.round(v * (100 - QUALITY) / 50))));
  const scale = Array.from({length: 8}, (_, i) =>
    i ? Math.SQRT2 * Math.cos(i * Math.PI / 16) : 1);
  const gain = quant.map(table => Float64Array.from(table, (q, i) =>
    1 / (8 * q * scale[i >> 3] * scale[i & 7])));

  // One pair of canonical Huffman tables shared by all three components.
  function codes(id, counts, symbols) {
    const bits = new Uint16Array(256), sizes = new Uint8Array(256);
    let code = 0, k = 0;
    counts.forEach((count, i) => {
      code <<= 1;
      for (let j = 0; j < count; j++) {
        const symbol = symbols[k++];
        bits[symbol] = code++;
        sizes[symbol] = i + 1;
      }
    });
    return {header: [id, ...counts, ...symbols], bits, sizes};
  }
  const dc = codes(0, [0,1,5,1,1,1,1,1,1,0,0,0,0,0,0,0],
    [0,1,2,3,4,5,6,7,8,9,10,11]);
  const acSymbols = [
    0x01,0x02,0x03,0x00,0x04,0x11,0x05,0x12,0x21,0x31,0x41,0x06,0x13,
    0x51,0x61,0x07,0x22,0x71,0x14,0x32,0x81,0x91,0xa1,0x08,0x23,0x42,
    0xb1,0xc1,0x15,0x52,0xd1,0xf0,0x24,0x33,0x62,0x72,0x82
  ];
  for (let run = 0; run < 16; run++) {
    for (let size = 1; size <= 10; size++) {
      const symbol = run * 16 + size;
      if (!acSymbols.includes(symbol)) acSymbols.push(symbol);
    }
  }
  const ac = codes(16, [0,2,1,3,3,2,4,3,5,5,4,4,0,0,1,125], acSymbols);

  // Arai–Agui–Nakajima scaled DCT. Normalization is folded into gain above.
  function dct(v, i, s) {
    const a = v[i] + v[i + 7*s], b = v[i+s] + v[i + 6*s];
    const c = v[i + 2*s] + v[i + 5*s], d = v[i + 3*s] + v[i + 4*s];
    const e = v[i + 3*s] - v[i + 4*s], f = v[i + 2*s] - v[i + 5*s];
    const g = v[i+s] - v[i + 6*s], h = v[i] - v[i + 7*s];
    const u = (a - d + b - c) * Math.SQRT1_2;
    v[i] = a + d + b + c;
    v[i + 4*s] = a + d - b - c;
    v[i + 2*s] = a - d + u;
    v[i + 6*s] = a - d - u;
    const t = (e + f - g - h) * 0.3826834323650898;
    const p = (e + f) * 0.541196100146197 + t;
    const q = (f + g) * Math.SQRT1_2;
    const r = (g + h) * 1.306562964876377 + t;
    v[i+s] = h + q + r;
    v[i + 7*s] = h + q - r;
    v[i + 5*s] = h - q + p;
    v[i + 3*s] = h - q - p;
  }

  function encoder(width, height) {
    const chunks = [];
    const bytes = new Uint8Array(262144);
    let pos = 0, bits = 0, count = 0;
    function byte(n) {
      bytes[pos++] = n;
      if (pos === bytes.length) {
        chunks.push(new Blob([bytes]));
        pos = 0;
      }
    }
    function segment(marker, payload) {
      const size = payload.length + 2;
      byte(255); byte(marker); byte(size >> 8); byte(size);
      payload.forEach(byte);
    }
    function put(value, n) {
      bits = (bits << n) | value;
      count += n;
      while (count >= 8) {
        count -= 8;
        const b = (bits >>> count) & 255;
        byte(b);
        if (b === 255) byte(0);
      }
    }
    byte(255); byte(216);
    segment(224, [74,70,73,70,0,1,1,0,0,1,0,1,0,0]); // JFIF
    quant.forEach((q, id) => segment(219, [id, ...zigzag.map(i => q[i])]));
    segment(192, [8,height>>8,height,width>>8,width,3,1,17,0,2,17,1,3,17,1]);
    segment(196, [...dc.header, ...ac.header]);
    segment(218, [3,1,0,2,0,3,0,0,63,0]);

    const prev = new Int32Array(3);
    function block(v, channel) {
      for (let i = 0; i < 64; i += 8) dct(v, i, 1);
      for (let i = 0; i < 8; i++) dct(v, i, 8);
      const m = gain[channel ? 1 : 0];
      const avg = Math.round(v[0] * m[0]);
      const delta = avg - prev[channel];
      prev[channel] = avg;
      const n = 32 - Math.clz32(Math.abs(delta));
      put(dc.bits[n], dc.sizes[n]);
      if (n) put(delta < 0 ? delta + (1 << n) - 1 : delta, n);
      let zeroes = 0;
      for (let i = 1; i < 64; i++) {
        const j = zigzag[i];
        const value = Math.round(v[j] * m[j]);
        if (value === 0) { zeroes++; continue; }
        while (zeroes >= 16) {
          put(ac.bits[240], ac.sizes[240]);
          zeroes -= 16;
        }
        const size = 32 - Math.clz32(Math.abs(value));
        const key = 16 * zeroes + size;
        put(ac.bits[key], ac.sizes[key]);
        put(value < 0 ? value + (1 << size) - 1 : value, size);
        zeroes = 0;
      }
      if (zeroes) put(ac.bits[0], ac.sizes[0]);
    }
    const luma = new Float64Array(64), cb = new Float64Array(64), cr = new Float64Array(64);
    function write(rgba, rows) {
      for (let y = 0; y < rows; y += 8) {
        for (let x = 0; x < width; x += 8) {
          let k = 0;
          for (let j = 0; j < 8; j++) {
            const start = Math.min(rows - 1, y + j) * width;
            for (let i = 0; i < 8; i++) {
              const t = 4 * (start + Math.min(width - 1, x + i));
              const r = rgba[t], g = rgba[t + 1], b = rgba[t + 2];
              const Y = 0.299 * r + 0.587 * g + 0.114 * b;
              luma[k] = Y - 128;
              cb[k] = (b - Y) * 0.564334086;
              cr[k++] = (r - Y) * 0.713266762;
            }
          }
          block(luma, 0); block(cb, 1); block(cr, 2);
        }
      }
    }
    return {
      write,
      finish() {
        if (count) put((1 << (8 - count)) - 1, 8 - count);
        byte(255); byte(217);
        chunks.push(bytes.subarray(0, pos));
        return new Blob(chunks, {type: MIME});
      }
    };
  }

  async function stripeJPEG(w, h, render, progress) {
    const output = encoder(w, h);
    const target = Math.max(8, Math.floor(3 * 1024 * 1024 / (w * 8)) * 8);
    let band = target, cols = w;
    let ctx;
    // Older mobile engines cap each canvas side as well as its total area.
    // If necessary, stitch a pair of narrow tiles in RAM before feeding the DCT.
    while (true) {
      ctx = surface(cols, Math.min(h, band), true);
      if (ctx) break;
      if (cols > 4096) cols = Math.ceil(cols / 2);
      else band = Math.floor(band / 16) * 8;
      if (band < 8) throw new Error('设备内存不足，请关闭其他页面后重试或选择较低分辨率。');
    }
    let lastYield = performance.now();
    try {
      const joined = cols < w ? new Uint8Array(4 * w * Math.min(h, band)) : null;
      for (let y = 0; y < h; y += band) {
        const rows = Math.min(h - y, band);
        for (let x = 0; x < w; x += cols) {
          const span = Math.min(w - x, cols);
          await draw(ctx, render, x, y, span, rows);
          if (ctx.isContextLost && ctx.isContextLost()) throw new Error('画布内存不足，请选择较低分辨率重试。');
          if (!joined) break;
          const tile = ctx.getImageData(0, 0, span, rows).data;
          for (let row = 0; row < rows; row++) {
            joined.set(tile.subarray(4 * span * row, 4 * span * (row + 1)), 4 * (w * row + x));
          }
        }
        // Read just 32 lines at once. Bands and reads are MCU-aligned (8px)
        // except the final partial rows, which are padded by edge replication.
        for (let i = 0; i < rows; i += 32) {
          if (ctx.isContextLost && ctx.isContextLost()) throw new Error('画布内存不足，请选择较低分辨率重试。');
          const n = Math.min(32, rows - i);
          const pixels = joined ? joined.subarray(4 * i * w, 4 * (i + n) * w) :
            ctx.getImageData(0, i, w, n).data;
          output.write(pixels, n);
          if (performance.now() - lastYield >= 40) {
            progress((y + i + n) / h * 0.99);
            await pause();
            lastYield = performance.now();
          }
        }
      }
      return output.finish();
    } finally {
      ctx.canvas.width = 0;
    }
  }

  async function encode(w, h, render, progress = () => {}) {
    if (![w, h].every(n => Number.isInteger(n) && n > 0 && n <= 65535)) {
      throw new Error('导出尺寸无效。');
    }
    progress(0);
    const mobile = matchMedia('(pointer: coarse)').matches || navigator.deviceMemory <= 4;
    const limit = (mobile ? 8 : 16) * 1024 * 1024;
    let blob = null;
    if (w * h <= limit && Math.max(w, h) <= 4096) blob = await nativeJPEG(w, h, render);
    if (!blob) blob = await stripeJPEG(w, h, render, progress);
    progress(1);
    return blob;
  }
  window.PosterJPEG = {encode};
})();
