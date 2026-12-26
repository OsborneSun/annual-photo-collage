// Regression for automatic column flow. Detect position from actual pixels,
// independent of the application's rectangles and ordering code.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const ratios = [[2,3],[3,2],[4,3],[3,4],[16,9],[9,16]];
const colors = ['32436D','4163AD','0F837F','B65741','693FA1','345866',
  '80446D','2266A1','326D56','9B412B','6B5FB5','1E798B','3F5387','945A33','545183'];
const rgb = colors.map(hex=>hex.match(/../g).map(x=>parseInt(x,16)));

async function makeInput(hex,i) {
  const pair = ratios[i%6];
  const [w,h] = pair.map(v=>v*1080/Math.min(...pair));
  const number = String(i+1).padStart(2,'0'), size = Math.min(w,h)*.45;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
    '<rect width="100%" height="100%" fill="#'+hex+'"/>'+
    '<text x="'+w/2+'" y="'+(h/2+size*.35)+'" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="'+size+'" fill="white">'+number+'</text></svg>';
  return {name:number+'.png', mimeType:'image/png',buffer:await sharp(Buffer.from(svg)).png().toBuffer()};
}

async function check(buffer,label,jpg=false) {
  if (jpg) {
    const meta = await sharp(buffer).metadata();
    assert.deepEqual([meta.format,meta.width,meta.height],['jpeg',1152,2048]);
  }
  const {data,info} = await sharp(buffer).resize(576,1024).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const boxes = [];
  // A solid run identifies the first line of a tile, excluding number
  // antialiasing and narrow compression artifacts near JPEG edges.
  for (let y=0;y<info.height;y++) {
    let previous = -1, run = 0;
    for (let x=0;x<info.width;x++) {
      const p = (y*info.width+x)*3;
      const i = rgb.findIndex(([r,g,b])=>Math.abs(data[p]-r)<5 &&
        Math.abs(data[p+1]-g)<5 && Math.abs(data[p+2]-b)<5);
      run = i===previous ? run+1 : 1;
      if (run===12 && i>=0 && !boxes[i]) boxes[i]={id:i+1,x:x-11,y};
      previous=i;
    }
  }
  const order = boxes.filter(Boolean).sort((a,b)=>Math.abs(a.y-b.y)<5 ? a.x-b.x : a.y-b.y).map(b=>b.id);
  console.log(label,order.join(' '));
  assert.deepEqual(order,colors.map((_,i)=>i+1),label);
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const page=await browser.newPage({offline:true,hasTouch:true,isMobile:true,
      viewport:{width:390,height:844},deviceScaleFactor:2});
    const click=selector=>page.locator(selector).tap();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve(root,process.argv[2]||'index.html')).href);
    await page.waitForFunction(()=>document.querySelectorAll('.thumb').length>0);
    const files=await Promise.all(colors.map(makeInput));
    const chooser=page.waitForEvent('filechooser');
    await click('.dock .upload');
    await (await chooser).setFiles(files);
    await page.waitForFunction(()=>document.querySelector('#count').textContent==='15');
    await click('[data-sheet=yearPanel]');
    await click('#visibility');
    await click('[data-sheet=paper]');
    await click('[data-ratio="9:16"]');
    for (const mode of ['natural','grid']) {
      if (mode==='grid') {
        await click('[data-sheet=paper]');
        await click('[data-pattern=grid]');
      }
      assert.equal(await page.locator('[data-pattern='+mode+']').getAttribute('aria-pressed'),'true');
      await click('#paper .sheetClose');
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(0)))));
      const png=await page.locator('#poster').evaluate(c=>c.toDataURL().split(',')[1]);
      await check(Buffer.from(png,'base64'),mode+' preview');
      await click('#export');
      await click('[data-res="2"]');
      await click('#generate');
      await page.waitForSelector('#saveDialog[open]');
      const base64=await page.locator('#saveImage').evaluate(async img=>{
        const blob=await (await fetch(img.src)).blob();
        return new Promise(resolve=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(blob);
        });
      });
      const jpeg=Buffer.from(base64,'base64');
      await check(jpeg,mode+' exported 2K JPG',true);
      if(mode==='natural' && !process.argv[2]) fs.writeFileSync(path.join(root,'previews/9x16_逐行顺序.jpg'),jpeg);
      await click('#saveDialog .close');
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
