/* Local photo input. Keep the original File for export and retain only small previews.
 * The replaceable #heif-decoder block contains the unmodified libheif-js 1.23.7
 * libheif-wasm/libheif-bundle.js (LGPLv3). Sources and build instructions:
 * https://github.com/catdad-experiments/libheif-js
 * https://github.com/strukturag/libheif
 * 如需更换解码器，可将 #heif-decoder 脚本块中的文本替换为兼容版本。
 */
// 本地导入时保留原始文件或实况照片的静态主图。编辑用缩略图，导出时按目标尺寸重新解码。
(() => {
  'use strict';
  const companions = new WeakMap();
  const suffix = file => (file.name.split('.').pop() || '').toLowerCase();
  const base = file => (file.webkitRelativePath || file.name).replace(/\.[^.]+$/, '').toLowerCase();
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
      if (photoFile(file) && !videoFile(file)) {
        companions.delete(file);
        stills.set(base(file), file);
      }
    }
    for (const file of list) {
      if (videoFile(file)) {
        // 先收集所有静态图，即使先选中配套的 MOV，同名实况照片也只计一张。
        const still = stills.get(base(file));
        if (still) {
          companions.set(still, file);
          stills.delete(base(file));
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
    // 同时限制临时画布的总像素数和长边，避免移动设备上分配过多内存。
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

  // 部分 LIVP、PVT 采用 ZIP 封装。只解包一对文件，校验大小及 CRC，不写入磁盘。
  async function readBundle(file) {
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
    const stills = [], movies = [], text = new TextDecoder();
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
        const movie = /\.(mov|mp4|m4v|3gp|webm)$/.test(leaf);
        if (movie || /\.(jpe?g|jfif|heic|heif|hif)$/.test(leaf)) {
          (movie ? movies : stills).push({name, stem, len, flags: u16(dir, pos + 8), method: u16(dir, pos + 10),
            crc: u32(dir, pos + 16), packed: u32(dir, pos + 20), bytes: u32(dir, pos + 24), at: u32(dir, pos + 42)});
        }
      }
      pos = next;
    }
    // 优先选择与视频同名的静态图。若导出工具分别命名，则取最大的静态图以避开缩略图。
    const paired = photo => movies.some(movie => movie.stem === photo.stem);
    stills.sort((a,b) => paired(b) - paired(a) || b.bytes - a.bytes);
    const photo = stills[0];
    if (!photo) throw invalid();
    const heif = /\.(heic|heif|hif)$/i.test(photo.name);
    const still = await extract(photo, 64, heif ? 'still.heic' : 'still.jpg', heif ? 'image/heic' : 'image/jpeg');
    movies.sort((a,b) => (b.stem === photo.stem) - (a.stem === photo.stem) || b.bytes - a.bytes);
    if (movies.length) {
      const movie = movies[0];
      // 配套视频损坏时，保留已校验的静态主图。
      const video = await extract(movie, 128, 'motion.' + suffix(movie), videoMime(movie)).catch(() => null);
      if (video) companions.set(still, video);
    }
    return still;

    async function extract(entry, megabytes, name, type) {
      const limit = megabytes * 1024 * 1024;
      if (!entry.bytes || !entry.packed || entry.bytes > limit || entry.packed > limit ||
          entry.at + 30 + entry.len > offset || (entry.flags & 1)) throw invalid();
      const header = await view(entry.at, 30 + entry.len);
      if (u32(header,0) !== 0x04034b50 || u16(header,6) !== entry.flags || u16(header,8) !== entry.method ||
          u16(header,26) !== entry.len || text.decode(new Uint8Array(header.buffer, 30)) !== entry.name) throw invalid();
      const begin = entry.at + 30 + entry.len + u16(header,28);
      if (begin + entry.packed > offset) throw invalid();
      const data = file.slice(begin, begin + entry.packed);
      const table = Uint32Array.from({length: 256}, (_, n) => {
        for (let k = 0; k < 8; k++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
        return n;
      });
      let crc = -1, received = 0;
      const check = bytes => {
        received += bytes.length;
        if (received > entry.bytes) throw invalid();
        for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
      };
      const parts = [];
      if (entry.method === 0 && entry.packed === entry.bytes) {
        for (let i = 0; i < entry.bytes; i += 1048576) check(new Uint8Array(await readBuffer(data.slice(i, i + 1048576))));
        parts.push(data);
      } else if (entry.method === 8) {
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
      if (received !== entry.bytes || (~crc >>> 0) !== entry.crc) throw invalid();
      return new File(parts, name, {type});
    }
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
          // Safari 和 Chromium 已按 EXIF 方向调整图像及其自然宽高，避免再次旋转。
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
        // 部分手机浏览器限制预加载，主动跳转一小段时间以请求视频帧。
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

  // 浏览器无法直接解码 HEIF 时，在独立的 Worker 中处理。脚本和 WASM 都已内嵌在网页中。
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
        // 直接从交错排列的像素缓冲区取样，省去一张原始尺寸的 RGBA 画布。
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
          // 按像素覆盖面积和透明度加权，防止缩小后透明边缘发黑。
          // 每行可能有填充字节，下一行起点按 stride 计算。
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
    // 解码请求排队执行，让同一页面内的多个任务共用一份 WASM 内存。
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

  const latin = new TextDecoder('latin1');
  const bytesAt = async (file, pos, length) => new Uint8Array(await readBuffer(file.slice(pos, pos + length)));
  const videoMime = file => ({mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp'}[suffix(file)] ||
    (/^video\//.test(file.type) ? file.type : 'video/mp4'));

  // 只读 MP4 顶层 box 和小段 moov。华为文件常用 64 位 mdat，视频末尾还会附加传感器数据。
  async function movieRange(file, start) {
    let pos = start, origin = -1, data, moov = false, mdat = false;
    const meta = {};
    for (let count = 0; count < 512 && pos + 8 <= file.size; count++) {
      if (!data || pos + 16 > origin + data.length) {
        data = await bytesAt(file, pos, 16384);
        origin = pos;
      }
      const at = pos - origin, view = new DataView(data.buffer, at);
      const type = latin.decode(data.subarray(at + 4, at + 8));
      if (!count && type !== 'ftyp') return null;
      if (!/^[a-zA-Z0-9 ]{4}$/.test(type)) break;
      let size = view.getUint32(0);
      if (size === 1) {
        if (view.byteLength < 16) break;
        size = view.getUint32(8) * 4294967296 + view.getUint32(12);
        if (size < 16) break;
      } else if (!size && type === 'mdat') size = file.size - pos;
      if (size < 8 || pos + size > file.size) break;
      if (type === 'mdat' && size > 8) mdat = true;
      if (type === 'moov') {
        moov = true;
        const length = Math.min(size, 1048576);
        const header = latin.decode(at + length <= data.length ? data.subarray(at, at + length) :
          await bytesAt(file, pos, length));
        const codec = /stsd[\s\S]{12}(hvc1|hev1|avc1|avc3|av01|vp09)/.exec(header);
        if (codec) meta.codec = codec[1];
        if (length === size && /hdlr[\s\S]{8}vide/.test(header)) meta.hasAudio = /hdlr[\s\S]{8}soun/.test(header);
      }
      pos += size;
    }
    return moov && mdat ? {start, end: pos, meta} : null;
  }

  // LIVE_ 长度从末尾倒数第 40 个字节算起。Google 的旧版 XMP 使用文件末尾相对偏移。
  // 若偏移缺失或已失效，按块扫描（含三星 MotionPhoto_Data），用实际 box 边界复核。
  async function embeddedMovie(file, head, jpeg) {
    const bytes = await bytesAt(file, Math.max(0, file.size - 128), 128);
    const tail = latin.decode(bytes);
    const live = /LIVE_(\d+)[\s\0]*$/.exec(tail);
    const offset = /MicroVideoOffset\s*(?:=\s*["']|>)\s*(\d+)/i.exec(head) ||
      /Item:Mime=["']video\/mp4["'][^>]*?Item:Length=["'](\d+)/i.exec(head);
    if (jpeg && !live && !offset && bytes[bytes.length-2] === 0xff && bytes[bytes.length-1] === 0xd9) return null;
    const hints = [];
    if (live) hints.push(file.size - 40 - Number(live[1]));
    if (offset) hints.push(file.size - Number(offset[1]));
    for (const pos of new Set(hints)) {
      if (pos < 12 || pos + 16 > file.size) continue;
      const movie = await movieRange(file, pos);
      if (movie) return movie;
    }
    const chunk = 1048576;
    for (let start = 12; start + 16 <= file.size; start += chunk) {
      const data = await bytesAt(file, start, chunk + 15);
      const view = new DataView(data.buffer);
      for (let i = data.indexOf(0x66, 4); i >= 0 && i + 12 <= data.length; i = data.indexOf(0x66, i + 1)) {
        if (view.getUint32(i) !== 0x66747970) continue; // ftyp
        const size = view.getUint32(i - 4);
        if (size !== 1 && (size < 16 || size > 4096)) continue;
        const movie = await movieRange(file, start + i - 4);
        if (movie) return movie;
      }
    }
    return null;
  }

  // 有的 HEIF 用 mpvd 包住 MP4，有的 JPEG 在两段之间另写三星 SEF 数据头。
  async function stillEnd(file, start, heif) {
    const data = await bytesAt(file, Math.max(0, start - 64), Math.min(64, start));
    const text = latin.decode(data);
    if (heif) {
      if (text.endsWith('mpvd')) return start - 8;
      if (text.slice(-12, -8) === 'mpvd') return start - 16;
    } else if (text.endsWith('MotionPhoto_Data')) {
      const eoi = text.lastIndexOf('\xff\xd9');
      return eoi < 0 ? start - 16 : start - (text.length - eoi - 2);
    }
    return start;
  }

  async function videoMotion(file) {
    const range = suffix(file) !== 'webm' && await movieRange(file, 0);
    return {kind: 'video', file, mime: videoMime(file), ...range?.meta};
  }

  // GIF 逐块跳过颜色表、扩展及 LZW 数据。单帧 GIF 仍作为静态图。
  async function gifStill(file, data) {
    const palette = flags => flags & 128 ? 3 << ((flags & 7) + 1) : 0;
    let pos = 13 + palette(data[10]), end = 0, start = 0;
    while (pos < file.size) {
      if (pos + 10 > start + data.length) {
        start = pos;
        data = await bytesAt(file, pos, 65536);
      }
      const block = data[pos++ - start];
      if (block === 0x2c) {
        if (end) return new File([file.slice(0, end), new Uint8Array([0x3b])], 'still.gif', {type: 'image/gif'});
        pos += 10 + palette(data[pos + 8 - start]);
      } else if (block === 0x21) pos++;
      else break;
      while (pos < file.size) {
        if (pos >= start + data.length) {
          start = pos;
          data = await bytesAt(file, pos, 65536);
        }
        if (!data[pos - start]) break;
        pos += 1 + data[pos - start];
      }
      pos++;
      if (block === 0x2c) end = pos;
    }
    return null;
  }

  // 从原始容器直接分离封面，无需按播放时机截图。APNG 的默认图（IDAT）可与动画首帧不同。
  async function animationStill(file, data, head) {
    if (/^GIF8[79]a/.test(head)) return gifStill(file, data);
    const webp = head.slice(0, 4) === 'RIFF' && head.slice(8, 16) === 'WEBPVP8X' && (data[20] & 2);
    if (!webp && head.slice(1, 4) !== 'PNG') return null;
    const parts = [];
    let pos = webp ? 12 : 8, start = 0, end = 0, origin = 0;
    while (pos + 8 <= file.size) {
      if (pos + 8 > origin + data.length) {
        origin = pos;
        data = await bytesAt(file, pos, 65536);
      }
      const offset = pos - origin, tag = offset + (webp ? 0 : 4);
      const type = latin.decode(data.subarray(tag, tag + 4));
      const length = new DataView(data.buffer).getUint32(offset + (webp ? 4 : 0), !!webp);
      const next = pos + length + (webp ? 8 + (length & 1) : 12);
      if (next > file.size) break;
      if (webp) {
        if (type === 'ANMF') {
          if (end) {
            // 保留原画布、背景以及首帧位置，重写裁短后的 RIFF 长度。
            const size = new DataView(new ArrayBuffer(4));
            size.setUint32(0, end - 8, true);
            return new File([file.slice(0, 4), size, file.slice(8, end)], 'still.webp', {type: 'image/webp'});
          }
          end = next;
        }
      } else if (type === 'acTL' || type === 'fcTL') {
        if (end) {
          const iend = new Uint8Array([0,0,0,0,73,69,78,68,174,66,96,130]);
          return new File([...parts, file.slice(start, end), iend], 'still.png', {type: 'image/png'});
        }
        if (parts.length >= 2) break;
        parts.push(file.slice(start, pos));
        start = next;
      } else if (type === 'IDAT') {
        if (!parts.length) break;
        end = next;
      } else if (type === 'IEND') break;
      pos = next;
    }
    return null;
  }

  async function inspect(file) {
    if (!file.size) throw new Error('文件为空，请先下载原图');
    const ext = suffix(file).toUpperCase();
    if (videoFile(file)) return {file, kind: ext, video: true, isLive: true, motion: await videoMotion(file)};
    // 选择器可能已转码或保留了错误的扩展名。华为分享的部分 .jpg 实际是 HEIC。
    const data = await bytesAt(file, 0, 65536), head = latin.decode(data);
    const heif = /^ftyp(heic|heix|hevc|hevx|mif1|msf1|heim|heis|hevm|hevs)/.test(head.slice(4, 12));
    const jpeg = data[0] === 0xff && data[1] === 0xd8;
    const kind = jpeg ? 'JPEG' : heif ? 'HEIC' : (ext || file.type.split('/').pop().toUpperCase());
    const companion = companions.get(file);
    const movie = (jpeg || heif) && await embeddedMovie(file, head, jpeg);
    let motion = null;
    if (movie) {
      const {start, end, meta} = movie;
      const video = new File([file.slice(start, end)], 'motion.mp4', {type: 'video/mp4'});
      motion = {kind: 'video', file: video, mime: video.type, ...meta};
      // 保留原静态图与 EXIF，不用视频截图替换拍摄时的主图。
      const cover = file.slice(0, await stillEnd(file, start, heif));
      file = new File([cover], heif ? 'still.heic' : 'still.jpg',
        {type: heif ? 'image/heic' : 'image/jpeg', lastModified: file.lastModified});
    } else if (companion) motion = await videoMotion(companion);
    else {
      const still = await animationStill(file, data, head);
      if (still) {
        motion = {kind: 'image', file, mime: still.type, hasAudio: false};
        file = still;
      }
    }
    const isLive = !!motion || /MicroVideoOffset|MotionPhotoPresentationTimestampUs|MotionPhoto[=": ]|com\.apple\.quicktime\.content\.identifier/i.test(head);
    return {file, kind, isLive, heif: heif || (!jpeg && /^(HEIC|HEIF|HIF)$/.test(ext)), motion};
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
    const bundle = liveBundle(file);
    if (bundle) {
      const magic = new Uint8Array(await readBuffer(file.slice(0, 4)));
      if (magic[0] === 0x50 && magic[1] === 0x4b) file = await readBundle(file);
    }
    const info = await inspect(file);
    if (bundle) info.isLive = true;
    const {canvas: thumb, w, h} = await decode(info.file, info, 420);
    return {name, w, h, thumb, ...info};
  }

  async function load(item, maxSide) {
    return (await decode(item.file, item, maxSide)).canvas;
  }

  window.PhotoMedia = {prepare, load, pairFiles};
})();
