// Requires Playwright + local Chrome. Run with node tests/jpeg.cjs.
const {chromium} = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

async function main() {
  const browser = await chromium.launch({channel: process.env.CHANNEL || 'chrome', headless: true});
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({hasTouch: touch, isMobile: touch});
      await page.addScriptTag({path: path.resolve(__dirname, '../src/jpeg.js')});
      const sizes = touch ? [[3072,4096],[5111,1600]] : [[1365,2048],[4096,3072],[6144,3456],[4608,6144],[4113,65],[741,503,true],[1,1,true]];
      for (const [w,h,fail] of sizes) {
        const metrics = await page.evaluate(async ({w,h,fail,touch}) => {
          const t = performance.now(), regions = [], progress = [];
          const proto = HTMLCanvasElement.prototype;
          const toBlob = proto.toBlob;
          const getContext = proto.getContext;
          if (fail) proto.toBlob = cb => cb(null);
          if (touch) proto.getContext = function (...args) {
            return this.width > 4096 ? null : getContext.apply(this, args);
          };
          const render = async (ctx, region) => {
            regions.push(region);
            const gradient = ctx.createLinearGradient(0,0,w,h);
            gradient.addColorStop(0,'#0d1937');
            gradient.addColorStop(.47,'#ff7b84');
            gradient.addColorStop(1,'#ffdf66');
            ctx.fillStyle = gradient;
            ctx.fillRect(0,0,w,h);
            ctx.fillStyle = '#08d2a2';
            ctx.fillRect(w*.4,h*.1,w*.22,h*.81);
            if (fail) {
              let s = 333;
              const img = ctx.createImageData(w,h);
              for (let i=0; i<img.data.length;i++)
                img.data[i] = i % 4 === 3 ? 255 : ((s = (1664525*s + 1013904223) >>> 0) >>> 24);
              ctx.putImageData(img,0,0);
            }
          };
          const blob = await PosterJPEG.encode(w,h,render,v=>progress.push(v));
          proto.toBlob = toBlob;
          proto.getContext = getContext;
          const elapsed = Math.round(performance.now()-t);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          if (blob.type !== 'image/jpeg' || bytes[0] !== 255 || bytes[1] !== 216 ||
              bytes.at(-2)!==255 || bytes.at(-1)!==217) throw Error('Bad JPEG header');
          const decoded = await createImageBitmap(blob);
          if (decoded.width !== w || decoded.height !== h) throw Error('Wrong decoded size');
          const temp = document.createElement('canvas');
          temp.width = w;
          temp.height = h;
          const ctx = temp.getContext('2d',{willReadFrequently:true});
          await render(ctx,null);
          regions.pop();
          if (regions.at(-1).y + regions.at(-1).h !== h) throw Error('Invalid region bounds');
          const sample = (...args) => ctx.getImageData(...args).data;
          const checks = fail ? [[0,0,w,h]] : regions.flatMap(({y,h:rh}) =>
            [y, y+Math.floor(rh/2),y+rh-1].map(row=>[0,row,w,1]));
          const original = checks.map(coords=>sample(...coords));
          ctx.drawImage(decoded,0,0);
          decoded.close();
          let error = 0, n = 0;
          checks.forEach((coords,k)=>{
            const actual = sample(...coords);
            for (let i=0; i<actual.length;i++) if (i%4!==3) {
              error += Math.abs(actual[i] - original[k][i]);
              n++;
            }
          });
          temp.width = 0;
          if(progress[0]!==0 || progress.at(-1)!==1 || progress.some((v,i)=>i&&v<progress[i-1]))
            throw Error('Progress notifications out of order');
          return {w,h,bytes:blob.size,elapsed,bands:regions.length,MAE:+(error/n).toFixed(3)};
        },{w,h,fail,touch});
        console.log({touch,...metrics});
        assert.ok(metrics.MAE < (fail ? 6 : 2));
        if (h>=3000 && (touch || w>4096)) assert.ok(metrics.bands>1);
        if (touch && w>4096) assert.ok(metrics.bands>=4);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch(error=>{ console.error(error); process.exitCode = 1; });
