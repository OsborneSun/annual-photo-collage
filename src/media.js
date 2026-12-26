/* Local photo input. Keep the original File for export and retain only small previews.
 * The replaceable #heif-decoder block contains the unmodified libheif-js 1.23.7
 * libheif-wasm/libheif-bundle.js (LGPLv3). Sources and build instructions:
 * https://github.com/catdad-experiments/libheif-js
 * https://github.com/strukturag/libheif
 * Replace vendor/libheif-bundle.js and run node build.cjs to use a compatible build.
 */
(() => {
  'use strict';
  const liveStills = new WeakSet();
  const suffix = file => (file.name.split('.').pop() || '').toLowerCase();
  const base = file => file.name.replace(/\.[^.]+$/, '').toLowerCase();
  const videoFile = file => /^(mov|mp4|m4v|webm|3gp)$/i.test(suffix(file)) ||
    /^video\/(quicktime|mp4|x-m4v|webm|3gpp)$/i.test(file.type);
  const liveBundle = file => /^(livp|pvt)$/i.test(suffix(file));
  const photoFile = file => liveBundle(file) || /^(jpe?g|jfif|png|webp|avif|heic|heif|hif|gif|bmp|tiff?|jxl|apng)$/i.test(suffix(file)) ||
    (/^image\//.test(file.type) && file.type !== 'image/svg+xml');

  function pairFiles(input) {
    const files = [], stills = new Map();
    let paired = 0, unsupported = 0;
    const list = Array.from(input);
    for (const file of list) {
      if (photoFile(file) && !videoFile(file)) stills.set(base(file), file);
    }
    for (const file of list) {
      if (videoFile(file)) {
        // A Live Photo's companion MOV is not another photo, even if selected first.
        const still = stills.get(base(file));
        if (still) {
          liveStills.add(still);
          paired++;
          continue;
        }
      } else if (!photoFile(file)) {
        unsupported++;
        continue;
      }
      files.push(file);
    }
    return {files, paired, unsupported};
  }

  function dimensions(w, h, limit) {
    if (!w || !h) throw new Error('文件没有可读取的图像');
    // Limit the temporary canvas area as well as its longest side on mobile.
    const scale = Math.min(1, (limit || 420) / Math.max(w, h), Math.sqrt(16000000 / (w * h)));
    return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
  }

  function readBuffer(blob) {
    if (blob.arrayBuffer) return blob.arrayBuffer();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('无法读取文件，请先将原图保存到设备'));
      reader.readAsArrayBuffer(blob);
    });
  }

  // LIVP and PVT exports may be ordinary ZIPs. Read only the directory and one
  // still. No file-system extraction, recursive archives, movie or sidecar decoding.
  async function bundleStill(file) {
    const invalid = () => new Error('实况照片包无法读取，请选择其中的 JPEG 或 HEIC 原图');
    const view = async (pos, length) => new DataView(await readBuffer(file.slice(pos, pos + length)));
    const u16 = (v, i) => v.getUint16(i, true), u32 = (v, i) => v.getUint32(i, true);
    const tailStart = Math.max(0, file.size - 65557);
    const tail = await view(tailStart, 65557);
    let end = tail.byteLength - 22;
    while (end >= 0 && (u32(tail, end) !== 0x06054b50 || end + 22 + u16(tail, end + 20) !== tail.byteLength)) end--;
    if (end < 0 || u32(tail, end + 4)) throw invalid();
    const count = u16(tail, end + 10), size = u32(tail, end + 12), offset = u32(tail, end + 16);
    if (count !== u16(tail, end + 8) || count > 256 || size > 524288 || offset + size > tailStart + end) throw invalid();
    const dir = await view(offset, size);
    const stills = [], movies = new Set(), text = new TextDecoder();
    let pos = 0;
    for (let i = 0; i < count; i++) {
      if (pos + 46 > size || u32(dir, pos) !== 0x02014b50) throw invalid();
      const len = u16(dir, pos + 28);
      const next = pos + 46 + len + u16(dir, pos + 30) + u16(dir, pos + 32);
      if (next > size) throw invalid();
      const name = text.decode(new Uint8Array(dir.buffer, pos + 46, len));
      const leaf = name.split(/[\\/]/).pop().toLowerCase();
      if (leaf && !leaf.startsWith('.') && !name.includes('__MACOSX')) {
        const stem = leaf.replace(/\.[^.]+$/, '');
        if (/\.(mov|mp4|m4v|3gp)$/.test(leaf)) movies.add(stem);
        if (/\.(jpe?g|jfif|heic|heif|hif)$/.test(leaf)) {
          stills.push({name, stem, len, flags: u16(dir, pos + 8), method: u16(dir, pos + 10),
            crc: u32(dir, pos + 16), packed: u32(dir, pos + 20), bytes: u32(dir, pos + 24), at: u32(dir, pos + 42)});
        }
      }
      pos = next;
    }
    // Prefer a matched pair over unrelated previews. Some apps use different
    // stems for image and video, so the largest still is the second choice.
    stills.sort((a,b) => movies.has(b.stem) - movies.has(a.stem) || b.bytes - a.bytes);
    const photo = stills[0], limit = 64 * 1024 * 1024;
    if (!photo || !photo.bytes || !photo.packed || photo.bytes > limit || photo.packed > limit ||
        photo.at + 30 + photo.len > offset || (photo.flags & 1)) throw invalid();
    const header = await view(photo.at, 30 + photo.len);
    if (u32(header,0) !== 0x04034b50 || u16(header,6) !== photo.flags || u16(header,8) !== photo.method ||
        u16(header,26) !== photo.len || text.decode(new Uint8Array(header.buffer, 30)) !== photo.name) throw invalid();
    const begin = photo.at + 30 + photo.len + u16(header,28);
    if (begin + photo.packed > offset) throw invalid();
    const data = file.slice(begin, begin + photo.packed);
    const table = Uint32Array.from({length: 256}, (_, n) => {
      for (let k = 0; k < 8; k++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
      return n;
    });
    let crc = -1, received = 0;
    const check = bytes => {
      received += bytes.length;
      if (received > photo.bytes) throw invalid();
      for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
    };
    const parts = [];
    if (photo.method === 0 && photo.packed === photo.bytes) {
      for (let i = 0; i < photo.bytes; i += 1048576) check(new Uint8Array(await readBuffer(data.slice(i, i + 1048576))));
      parts.push(data);
    } else if (photo.method === 8) {
      let reader;
      try {
        reader = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      } catch (_) { throw new Error('浏览器无法解压实况照片，请选择其中的 JPEG 或 HEIC 原图'); }
      try {
        while (true) {
          const {value, done} = await reader.read();
          if (done) break;
          check(value);
          parts.push(value);
        }
      } catch (_) {
        reader.cancel().catch(() => {});
        throw invalid();
      }
    } else throw invalid();
    if (received !== photo.bytes || (~crc >>> 0) !== photo.crc) throw invalid();
    const heif = /\.(heic|heif|hif)$/i.test(photo.name);
    return new File(parts, heif ? 'still.heic' : 'still.jpg', {type: heif ? 'image/heic' : 'image/jpeg'});
  }

  function render(source, w, h, limit) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = dimensions(w, h, limit);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('图像内存不足，请降低导出分辨率');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return {canvas, w, h};
  }

  function nativeImage(file, limit) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      const timer = setTimeout(() => finish(false), 30000);
      function finish(success) {
        clearTimeout(timer);
        img.onload = img.onerror = null;
        try {
          if (!success) throw new Error('浏览器无法读取该照片，请检查文件或将其另存为 JPEG');
          // Safari and Chromium apply EXIF orientation to the image and its natural dimensions.
          resolve(render(img, img.naturalWidth, img.naturalHeight, limit));
        } catch (error) { reject(error); }
        finally {
          URL.revokeObjectURL(url);
          img.removeAttribute('src');
        }
      }
      img.decoding = 'async';
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = url;
    });
  }

  function videoFrame(file, limit) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      const timer = setTimeout(() => finish(false), 15000);
      let finished = false;
      function finish(success) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        video.onloadedmetadata = video.onloadeddata = video.onseeked = video.onerror = null;
        try {
          if (!success) throw new Error('此浏览器无法截取视频，请选择实况照片的静态原图');
          resolve(render(video, video.videoWidth, video.videoHeight, limit));
        } catch (error) { reject(error); }
        finally {
          video.pause();
          video.removeAttribute('src');
          video.load();
          URL.revokeObjectURL(url);
        }
      }
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.onloadedmetadata = () => {
        // A tiny explicit seek also requests a frame from preload-limited mobile browsers.
        if (video.duration > 0.01) video.currentTime = 0.001;
      };
      video.onloadeddata = video.onseeked = () => {
        if (video.readyState >= 2 && !video.seeking) finish(true);
      };
      video.onerror = () => finish(false);
      video.src = url;
      video.load();
    });
  }

  // Runs in a Blob worker. libheif, its WASM and the worker source are all in the HTML.
  function heifWorker() {
    const lib = libheif();
    const decoder = new lib.HeifDecoder();
    self.onmessage = async ({data: {file, limit}}) => {
      let images = [], decoded;
      try {
        images = decoder.decode(new Uint8Array(await readBuffer(file)));
        const image = images.find(entry => entry.is_primary()) || images[0];
        if (!image) throw new Error('无法读取 HEIF 主图');
        const pixels = image.get_width() * image.get_height();
        if (pixels > 64000000) throw new Error('HEIF 超过 6400 万像素，请先在相册中缩小');
        // Read the interleaved buffer directly so a full-size RGBA canvas is never required.
        decoded = await lib.heif_js_decode_image2(image.handle, lib.heif_colorspace.heif_colorspace_RGB,
          lib.heif_chroma.heif_chroma_interleaved_RGBA);
        if (!decoded || decoded.code) throw new Error('此 HEIF 编码无法解码，请另存为 JPEG');
        const channel = decoded.channels.find(c => c.id === lib.heif_channel.heif_channel_interleaved);
        const {width: w, height: h, data, stride} = channel;
        const [width, height] = dimensions(w, h, limit);
        const rgba = new Uint8ClampedArray(width * height * 4);
        let dst = 0;
        if (w === width && h === height) {
          for (let y = 0; y < h; y++) rgba.set(data.subarray(y * stride, y * stride + w * 4), y * w * 4);
        } else {
          // Box filter with fractional edges for arbitrary export sizes. Premultiply alpha
          // to prevent dark halos along transparent edges, and respect padded scanlines.
          const pixelArea = w * h / (width * height);
          for (let y = 0; y < height; y++) {
            const y0 = y * h / height, y1 = (y + 1) * h / height;
            for (let x = 0; x < width; x++) {
              const x0 = x * w / width, x1 = (x + 1) * w / width;
              let r = 0, g = 0, b = 0, a = 0;
              for (let j = Math.floor(y0); j < y1; j++) {
                const dy = Math.min(j + 1, y1) - Math.max(j, y0);
                let p = j * stride + Math.floor(x0) * 4;
                for (let i = Math.floor(x0); i < x1; i++, p += 4) {
                  const weight = dy * (Math.min(i + 1, x1) - Math.max(i, x0)) * data[p+3];
                  r += data[p] * weight;
                  g += data[p+1] * weight;
                  b += data[p+2] * weight;
                  a += weight;
                }
              }
              const divisor = a || 1;
              rgba[dst++] = r / divisor; rgba[dst++] = g / divisor;
              rgba[dst++] = b / divisor; rgba[dst++] = a / pixelArea;
            }
          }
        }
        self.postMessage({rgba, w, h, width, height}, [rgba.buffer]);
      } catch (error) {
        self.postMessage({error: /HEIF/.test(error.message) ? error.message : 'HEIF 解码失败，请将原图另存为 JPEG'});
      } finally {
        if (decoded && decoded.image) lib.heif_image_release(decoded.image);
        for (const image of images) image.free();
      }
    };
  }

  let worker, idle, pending = Promise.resolve();
  function releaseWorker() {
    clearTimeout(idle);
    if (worker) worker.terminate();
    worker = null;
  }
  function fallbackImage(file, limit) {
    // Serialize even if callers import or export in parallel. One WASM heap per page.
    const task = pending.then(() => new Promise((resolve, reject) => {
      clearTimeout(idle);
      if (!worker) {
        const source = document.getElementById('heif-decoder');
        if (!source || !window.Worker || !window.WebAssembly) {
          throw new Error('该浏览器缺少 HEIF 解码支持，请另存为 JPEG');
        }
        const script = new Blob([source.textContent, '\n', dimensions.toString(), '\n', readBuffer.toString(), '\n(',
          heifWorker.toString(), ')();'], {type:'text/javascript'});
        const url = URL.createObjectURL(script);
        try { worker = new Worker(url); }
        finally { URL.revokeObjectURL(url); }
      }
      const fail = message => {
        clearTimeout(timer);
        releaseWorker();
        reject(new Error(message));
      };
      const timer = setTimeout(() => fail('HEIF 解码超时，请改用 JPEG'), 60000);
      worker.onerror = event => {
        event.preventDefault();
        fail('HEIF 解码器无法运行，请改用 JPEG');
      };
      worker.onmessage = ({data: result}) => {
        clearTimeout(timer);
        if (result.error) return fail(result.error);
        try {
          const {rgba, width, height, w, h} = result;
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
          resolve({canvas, w, h});
          worker.onmessage = worker.onerror = null;
          idle = setTimeout(releaseWorker, 2500);
        } catch (error) { fail('HEIF 处理内存不足，请缩小图片'); }
      };
      try { worker.postMessage({file, limit}); }
      catch (_) { fail('无法读取 HEIF 文件，请先将原图保存到设备'); }
    }));
    pending = task.then(() => {}, () => {});
    return task;
  }

  async function readInfo(file) {
    if (!file.size) throw new Error('文件为空，请先下载原图');
    const ext = suffix(file).toUpperCase();
    if (videoFile(file)) return {kind: ext, video: true, isLive: true};
    // The selected image may have been transcoded by the OS, regardless of its suffix.
    const bytes = new Uint8Array(await readBuffer(file.slice(0, 65536)));
    const head = new TextDecoder('latin1').decode(bytes);
    const heif = /^ftyp(heic|heix|hevc|hevx|mif1|msf1|heim|heis|hevm|hevs)/.test(head.slice(4, 12));
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const kind = jpeg ? 'JPEG' : heif ? 'HEIC' : (ext || file.type.split('/').pop().toUpperCase());
    const isLive = liveStills.has(file) ||
      /MicroVideoOffset|MotionPhotoPresentationTimestampUs|MotionPhoto[=": ]|com\.apple\.quicktime\.content\.identifier/i.test(head);
    return {kind, isLive, heif: heif || /^(HEIC|HEIF|HIF)$/.test(ext)};
  }

  async function decode(file, info, limit) {
    if (info.video) return videoFrame(file, limit);
    try { return await nativeImage(file, limit); }
    catch (error) {
      if (!info.heif) throw error;
      return fallbackImage(file, limit);
    }
  }

  async function prepare(file) {
    const name = file.name;
    if (liveBundle(file)) {
      const magic = new Uint8Array(await readBuffer(file.slice(0, 4)));
      if (magic[0] === 0x50 && magic[1] === 0x4b) file = await bundleStill(file);
      liveStills.add(file);
    }
    const info = await readInfo(file);
    const {canvas: thumb, w, h} = await decode(file, info, 420);
    return {file, name, w, h, thumb, ...info};
  }

  async function load(item, maxSide) {
    return (await decode(item.file, item, maxSide)).canvas;
  }

  window.PhotoMedia = {prepare, load, pairFiles};
})();
