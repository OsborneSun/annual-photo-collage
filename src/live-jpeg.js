// 将已经排版好的全分辨率 JPEG 和MP4 封装成单文件动态照片。
(() => {
  'use strict';
  const read = async (blob, start, end) => new DataView(await blob.slice(start, end).arrayBuffer());
  const badVideo = () => new Error('动态拼图的视频数据不完整，请重新导出。');

  // 只读 MP4 头和视频轨样本数，不解码或复制 mdat。音频轨的样本数不能用作封面帧号。
  async function* boxes(blob) {
    for (let pos = 0; pos < blob.size;) {
      const head = await read(blob, pos, pos + 16);
      if (head.byteLength < 8) throw badVideo();
      const type = String.fromCharCode(...new Uint8Array(head.buffer, 4, 4));
      let size = head.getUint32(0);
      const header = size === 1 ? 16 : 8;
      if (head.byteLength < header) throw badVideo();
      if (size === 1) size = head.getUint32(8) * 4294967296 + head.getUint32(12);
      else if (size === 0) size = blob.size - pos;
      if (!Number.isSafeInteger(size) || size < header || size > blob.size - pos) throw badVideo();
      yield {type, body: blob.slice(pos + header, pos + size)};
      pos += size;
    }
  }

  async function child(parent, type) {
    if (parent) {
      for await (const box of boxes(parent)) if (box.type === type) return box.body;
    }
  }

  async function videoFrames(mp4, firstFrame) {
    let movie, media = false, fragments = false, first = true;
    for await (const {type, body} of boxes(mp4)) {
      if (first && type !== 'ftyp') throw badVideo();
      first = false;
      if (type === 'moov') movie = body;
      if (type === 'moof' && body.size) fragments = true;
      if (type === 'mdat' && body.size) media = true;
    }
    if (!movie || !media) throw badVideo();
    for await (const {type, body} of boxes(movie)) {
      if (type !== 'trak') continue;
      const track = await child(body, 'mdia');
      const handler = await child(track, 'hdlr');
      if (!handler || handler.size < 12 || (await read(handler, 8, 12)).getUint32(0) !== 0x76696465) continue; // vide
      // MediaRecorder 的分片 MP4 把样本放在 moof 中。仅首帧封面无需总帧数。
      if (fragments && firstFrame) return 1;
      const table = await child(await child(track, 'minf'), 'stbl');
      const sizes = await child(table, 'stsz');
      if (sizes && sizes.size >= 12) {
        const count = (await read(sizes, 8, 12)).getUint32(0);
        if (count) return count;
      }
    }
    throw badVideo();
  }

  // https://developer.android.com/media/platform/motion-photo-format
  // 主图直接接视频，Length 从文件末尾回溯到 ftyp。旧版 MicroVideoOffset 也指向同一处。
  function xmp(length, timeUs) {
    const xml = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about=""
 xmlns:GCamera="http://ns.google.com/photos/1.0/camera/"
 xmlns:Container="http://ns.google.com/photos/1.0/container/"
 xmlns:Item="http://ns.google.com/photos/1.0/container/item/"
 GCamera:MotionPhoto="1" GCamera:MotionPhotoVersion="1"
 GCamera:MotionPhotoPresentationTimestampUs="${timeUs}"
 GCamera:MicroVideo="1" GCamera:MicroVideoVersion="1"
 GCamera:MicroVideoOffset="${length}" GCamera:MicroVideoPresentationTimestampUs="${timeUs}">
<Container:Directory><rdf:Seq>
<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary" Item:Length="0"/></rdf:li>
<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="${length}"/></rdf:li>
</rdf:Seq></Container:Directory>
</rdf:Description></rdf:RDF></x:xmpmeta>`;
    const packet = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0' + xml);
    const size = packet.length + 2;
    return new Blob([Uint8Array.of(0xff, 0xe1, size >> 8, size & 255), packet]);
  }

  // OpenHarmony MovingPhotoFileUtils 的非相机版本，三段各 20 字节，回溯长度不计末两段。
  // Android 要求 MP4 延伸至 EOF。用 size=0 的 free box 容纳华为尾标，
  // 即使读取方剥离末尾 60 字节，余下的空 free box 仍合法，音视频样本完全不变。
  function huaweiFooter(bytes, frame, timeUs) {
    const free = '\0\0\0\0free';
    const ms = Math.floor(timeUs / 1000);
    const tags = [`v3_f${frame}`, `${Math.max(0, ms - 600)}:${ms}`, `LIVE_${bytes + free.length + 20}`];
    if (tags.some(tag => tag.length > 20)) throw badVideo();
    return new Blob([free, ...tags.map(tag => tag.padEnd(20))]);
  }

  async function pack(stillBlob, mp4Blob, durationSeconds, coverSeconds = 0) {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(coverSeconds)) {
      throw new Error('动态拼图的时长或封面时间无效。');
    }
    const head = await read(stillBlob, 0, 6);
    if (head.byteLength < 6 || head.getUint16(0) !== 0xffd8 || (await read(stillBlob, -2)).getUint16(0) !== 0xffd9) {
      throw new Error('动态拼图需要完整的 JPEG 封面。');
    }
    // 保留编码器的 JFIF APP0 首段。整张主图只插入 APP1，不缩放、不抽帧、不二次压缩。
    const at = head.getUint16(2) === 0xffe0 ? 4 + head.getUint16(4) : 2;
    if (at > stillBlob.size - 2) throw new Error('动态拼图的 JPEG 头无效。');
    const count = await videoFrames(mp4Blob, coverSeconds === 0);
    const frame = Math.max(0, Math.min(count - 1, Math.round(coverSeconds / durationSeconds * count)));
    const timeUs = Math.round(frame * durationSeconds * 1e6 / count);
    const footer = huaweiFooter(mp4Blob.size, frame, timeUs);
    return new Blob([stillBlob.slice(0, at), xmp(mp4Blob.size + footer.size, timeUs),
      stillBlob.slice(at), mp4Blob, footer], {type: 'image/jpeg'});
  }

  window.LiveJPEG = {pack};
})();
