// Requires Playwright + local Chrome. Use --bundle to exercise the offline HTML directly.
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = name => path.resolve(__dirname, '..', name);
// Synthetic solid #b62817 encoded by Pillow/HEIF and ffmpeg. No user photos.
const samples = {"heic":"AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWljAAABgW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAImlsb2MAAAAAREAAAQABAAAAAAGhAAEAAAAAAAABsAAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGh2YzEAAAAADnBpdG0AAAAAAAEAAAEBaXBycAAAAOFpcGNvAAAAemh2Y0MBA3AAAAAAAAAAAABa8AD8/fj4AAAPA2AAAQAYQAEMAf//A3AAAAMAkAAAAwAAAwBaugJAYQABAC1CAQEDcAAAAwCQAAADAAADAFqgBnIAjHXlupJKa5uAhoMCAAADADIAAAMAAhBiAAEAB0QBwXKwYkAAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAAAAADNgAAAjAAAAAoY2xhcAAAAzUAAAABAAACMAAAAAH/////AAAAAgAAAAAAAAACAAAAEHBpeGkAAAAAAwgICAAAABhpcG1hAAAAAAAAAAEAAQWBAgMFhAAAAbhtZGF0AAABrCgBrw7EnirFSpQnTpo0gwHJ1/u3tf//Rh3IfvSpA1iZtNHR5WZzRJe5ckwAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAIUY55hTDAERAowgs3+8AACwAAFgAAoQAAAMAAAMAAAMAAAMAAAMAAAMAAAMACVdsM4Q3gA/wkwAA0wAIEAAAAwAAAwAAAwAAAwAAAwAAAwAAAwAAAwAAAwLPpvuCbkAJSIcAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMDgFerwnJACUgAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAA6BXq8JyQAlIAAAAwAAAwAAAwAAAwAAAwAAAwAAAwAAAwAAAwAAAwACY7R1ofpgCUgAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAFaA53hOSAEpAAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAFuA53hOSAEpAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAP/b0eA2pDA","avif":"AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAmwAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAADNQAAAjAAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBBAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAo21kYXQSAAoKGSZzSL2iAhoNCDKKARgXHh4ZlQooovkAAAA9z8z9ISpM3OogUJMhshpMCdx4u+59mI4CSAzhEQbh1dqef8Ro1wywmQfeLZYgsHU4gM6/XUfq1TO1z3vtyJrPzP0hKkzc6iBQkyGyGkwJ3Hi77n2YjgJIDR6IAY2oLBSccslkCuMETbRBJGQ+aNFl6L2z55u3XaUZRkvC2A==","mov":"AAAAFGZ0eXBxdCAgAAACAHF0ICAAAAM2bW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAu4AAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAqJ0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAu4AAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAOgAAACcAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAALuAAAgAAABAAAAAAIabWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAMAB//wAAAAAALWhkbHIAAAAAbWhscnZpZGUAAAAAAAAAAAAAAAAMVmlkZW9IYW5kbGVyAAABxW1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACxoZGxyAAAAAGRobHJ1cmwgAAAAAAAAAAAAAAAAC0RhdGFIYW5kbGVyAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABWXN0YmwAAACtc3RzZAAAAAAAAAABAAAAnWF2YzEAAAAAAAAAAQAAAABGRk1QAAACAAAAAgAA6ACcAEgAAABIAAAAAAAAAAEVTGF2YzYxLjE5LjEwMCBsaWJ4MjY0AAAAAAAAAAAAAAAY//8AAAA3YXZjQwFkAAv/4QAaZ2QAC6zZQ8V5bwEQAAADABAAAAMAgPFCmWABAAZo6+PLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABhzdHRzAAAAAAAAAAEAAAADAAAQAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAKGN0dHMAAAAAAAAAAwAAAAEAACAAAAAAAQAAMAAAAAABAAAQAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAwAAAAEAAAAgc3RzegAAAAAAAAAAAAAAAwAAAvIAAAAQAAAADQAAABRzdGNvAAAAAAAAAAEAAANaAAAAIHVkdGEAAAAYqXN3cgAMVcRMYXZmNjEuNy4xMDAAAAAId2lkZQAAAxdtZGF0AAACrQYF//+p3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzE5MiBjMjRlMDZjIC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyNCAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTUgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTQgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAA9ZYiEABL//ujJ/Msq4ZPUJisYXNlGnHMI9HTDq9Ryj5DaMReURwUaTZ2TmSpO1s0yAAADAFwAQpGQLp95wQAAAAxBmiJsQQ/+qlUABVQAAAAJAZ5BeQQ/AANT"};

async function main() {
  const browser = await chromium.launch({channel: process.env.CHANNEL || 'chrome', headless: true});
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({offline: true, isMobile: mobile, hasTouch: mobile});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      if (process.argv.includes('--bundle')) {
        await page.goto(pathToFileURL(root('index.html')).href);
      } else {
        await page.setContent('<script type="text/plain" id="heif-decoder">' +
          fs.readFileSync(root('vendor/libheif-bundle.js'), 'utf8') + '</script>');
        await page.addScriptTag({path: root('src/media.js')});
      }
      const checks = await page.evaluate(async samples => {
        const {prepare, pairFiles, load} = PhotoMedia;
        const ok = (v, message) => { if (!v) throw Error(message); };
        const sample = (name, type, data) => new File([Uint8Array.from(atob(data), b => b.charCodeAt(0))], name, {type});
        const live = sample('Travel.HEIC', 'image/heic', samples.heic);
        const mov = sample('travel.mov', 'video/quicktime', samples.mov);
        const avif = sample('frame.avif', 'image/avif', samples.avif);
        const extra = new File(['text'], 'notes.txt', {type: 'text/plain'});
        const pair = pairFiles([mov, extra, avif, live]);
        ok(pair.files.length === 2 && pair.files[1] === live && pair.paired === 1 && pair.unsupported === 1,
          'Incorrect pairing of MOV and HEIC');
        const source = document.createElement('canvas');
        source.width = 820;
        source.height = 580;
        const c = source.getContext('2d');
        c.fillStyle = '#b62817';
        c.fillRect(0, 0, source.width, source.height);
        const make = mime => new Promise(resolve => source.toBlob(resolve, mime, 0.92));
        const png = new File([await make('image/png')], 'p.png', {type:'image/png'});
        const webp = new File([await make('image/webp')], 'p.webp', {type:'image/webp'});
        const jpeg = await make('image/jpeg');
        const exif6 = new Uint8Array([255,225,0,34,69,120,105,102,0,0,77,77,0,42,0,0,0,8,
          0,1,1,18,0,3,0,0,0,1,0,6,0,0,0,0,0,0]);
        const rotated = new File([jpeg.slice(0,2), exif6, jpeg.slice(2)], 'portrait.jpeg', {type:'image/jpeg'});
        const motion = new File([jpeg, mov], 'android.jpg', {type:'image/jpeg'});
        const zip = async (name, entries, {crcError, shortSize} = {}) => {
          const header = (n, magic) => {
            const v = new DataView(new ArrayBuffer(n));
            v.setUint32(0, magic, true);
            return v;
          };
          let offset = 0;
          const local = [], central = [];
          for (const [path, data, method] of entries) {
            const bytes = new Uint8Array(await data.arrayBuffer());
            let crc = -1;
            for (const b of bytes) {
              crc ^= b;
              for (let k=0; k<8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
            }
            const packed = method === 8 ?
              await new Response(data.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob() : data;
            const entry = new TextEncoder().encode(path);
            const h = header(30, 0x04034b50);
            h.setUint16(4, 20, true);
            h.setUint16(8, method, true);
            h.setUint32(14, crcError ? 0 : ~crc, true);
            h.setUint32(18, packed.size, true);
            h.setUint32(22, shortSize ? 1 : bytes.length, true);
            h.setUint16(26, entry.length, true);
            const d = header(46, 0x02014b50);
            new Uint8Array(d.buffer).set(new Uint8Array(h.buffer, 4), 6);
            d.setUint32(42, offset, true);
            central.push(d,entry);
            local.push(h,entry,packed);
            offset += 30 + entry.length + packed.size;
          }
          const end = header(22, 0x06054b50);
          end.setUint16(8, entries.length, true);
          end.setUint16(10, entries.length, true);
          end.setUint32(12, new Blob(central).size, true);
          end.setUint32(16, offset, true);
          return new File([...local,...central,end], name, {type:'application/zip'});
        };
        const zippedLive = await zip('旅途.LIVP', [
          ['IMG_01.MOV', mov, 0], ['thumb.jpg', jpeg, 0], ['IMG_01.heic', live, 0]]);
        const pvtEntries = [['旅途/Photo.jpeg', rotated, 8], ['旅途/photo.mov', mov, 0]];
        const pvt = await zip('phone.pvt', pvtEntries);
        ok(pairFiles([zippedLive, pvt]).files.length === 2, 'Archives missing from supported list');
        const reports = [];
        for (const [file, w, h] of [[live,821,560],[avif,821,560],[mov,232,156],
          [rotated,580,820],[motion,820,580],[png,820,580],[webp,820,580],[zippedLive,821,560],[pvt,580,820]]) {
          const item = await prepare(file);
          ok(item.w === w && item.h === h, file.name + ' orientation ' + item.w + 'x' + item.h);
          if ([live,pvt,zippedLive].includes(file)) ok(item.isLive, 'Missing Live Photo flag');
          ok(item.name === file.name, 'Original name lost');
          if (file === pvt) ok(item.file.size === rotated.size, 'Incorrect deflation');
          if (file === zippedLive) ok(item.file.size === live.size, 'Incorrect still selection');
          const thumb = item.thumb;
          ok(Math.max(thumb.width, thumb.height) === Math.min(420, Math.max(w,h)), 'Thumbnail size ' + file.name);
          for (const bitmap of [thumb, await load(item, 130), await load(item, 4096)]) {
            const [r,g,b,a] = bitmap.getContext('2d').getImageData(bitmap.width-1,bitmap.height-1,1,1).data;
            ok(Math.abs(r-182)<9 && Math.abs(g-40)<9 && Math.abs(b-23)<9 && a===255,
              file.name + ' pixel ' + [r,g,b,a]);
            bitmap.width = 0;
          }
          reports.push(file.name);
        }
        for (const file of [new File([], 'bad.jpg'),new File(['bad'], 'bad.heic'),
          new File([pvt.slice(0,-3)], 'truncated.pvt'),
          await zip('damaged.livp', pvtEntries, {crcError:true}),
          await zip('overrun.pvt', pvtEntries, {shortSize:true}),
          await zip('no-still.pvt', [['photo.mov', mov, 0]])]) {
          let failed = false;
          try { await prepare(file); } catch { failed = true; }
          ok(failed, 'Broken file accepted ' + file.name);
        }
        const d = window.DecompressionStream;
        window.DecompressionStream = undefined;
        let unavailable = false;
        try { await prepare(pvt); } catch (error) { unavailable = /解压/.test(error.message); }
        ok(unavailable && (await prepare(zippedLive)).w === 821, 'Stored archive needs no deflate support');
        window.DecompressionStream = d;
        const copies = await Promise.all([prepare(live), prepare(live)]);
        ok(copies.every(item => item.thumb.width === 420), 'HEIC recovery or queue failed');
        return reports;
      }, samples);
      if (errors.length) throw Error(errors.join(', '));
      console.log('Offline media OK', {mobile, checks});
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
