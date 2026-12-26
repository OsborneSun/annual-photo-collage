// Verify offline year marks across sizes, rollover boundaries and export formats.
const { chromium }=require('playwright');
const sharp=require('sharp'), fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const p=await browser.newPage({viewport:{width:1440,height:900},offline:true});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(10000);
    await p.goto(pathToFileURL(path.resolve('年度照片拼图.html')).href);
    await p.waitForFunction(()=>document.querySelectorAll('#typeface svg').length===9);
    assert.equal(await p.title(),'年度照片拼图');
    assert.equal((await p.locator('.brand').textContent()).trim(),'年度照片拼图');
    const frames=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
    const click=async selector=>{await p.locator(selector).click();await frames()};
    await frames();
    assert.equal(await p.locator('#crossYear').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('#year').inputValue(),'2026');
    assert.deepEqual(await p.locator('[data-ratio]').evaluateAll(els=>els.map(el=>el.textContent.trim())),['16:9','9:16','2:3','3:2','4:3','3:4']);
    const checks=await p.evaluate(()=>{
      const check=(cond,reason)=>{if(!cond) throw Error(reason)};
      const canvas=document.createElement('canvas');canvas.width=540;canvas.height=720;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const tests=new Set();
      for (const face of YearMark.faces){
        for (const year of ['2026','2029','1999','2034','2058','2010','9999']){
          for(const crossYear of [true,false]) {
            ctx.clearRect(0,0,540,720);
            YearMark.draw(ctx,{...Poster.defaults,typeface:face.id,year,crossYear,opacity:100,feather:false},{w:540,h:720});
            const data=ctx.getImageData(0,0,540,720).data;
            let sum=0;
            for (let i=3;i<data.length;i+=4) {
              if (!data[i]) continue;
              check(data[i-3]===255&&data[i-2]===255&&data[i-1]===255,'colored digit');
              sum+=data[i];
            }
            check(sum>1000000,'empty year mark');
            if (year==='2026') tests.add(sum);
          }
        }
      }
      check(tests.size===YearMark.faces.length*2,'indistinguishable typefaces');
      // At this resolution the top and bottom of the mark lie on pixel boundaries.
      canvas.width=800;canvas.height=1001;
      const profile=(face,feather)=>{
        ctx.clearRect(0,0,800,1001);
        YearMark.draw(ctx,{...Poster.defaults,typeface:face.id,size:100,opacity:100,feather},{w:800,h:1001});
        const pixels=ctx.getImageData(0,0,800,1001).data;
        const alpha=new Uint8Array(1001);
        for(let y=0;y<1001;y++)
          for(let x=0;x<800;x++) alpha[y]=Math.max(alpha[y],pixels[(y*800+x)*4+3]);
        return alpha;
      };
      for(const face of YearMark.faces){
        const full=profile(face,false), faded=profile(face,true);
        const top=full.findIndex(a=>a>0), bottom=full.findLastIndex(a=>a>0);
        check(Math.abs(top-247)<=1&&Math.abs(bottom-753)<=1,face.id+' bounds '+top+' '+bottom);
        let compared=0;
        for(let i=0;i<125;i++){
          const a=247+i,b=753-i;
          if(full[a]!==255||full[b]!==255) continue;
          check(Math.abs(faded[a]-faded[b])<=2,face.id+' asymmetric fade at '+i);
          if(i<10)check(faded[a]<35,face.id+' missing fade');
          if(i>94)check(faded[a]===255,face.id+' excessive fade');
          compared++;
        }
        check(compared>=105,face.id+' too few solid rows to compare '+compared);
      }
      return YearMark.faces.length*14+' pure-white year renders passed, all fonts centered with mirrored opacity';
    });
    console.log(checks);
    const faces=await p.evaluate(()=>YearMark.faces.map(({id,label,name})=>({id,label,name})));
    const samples=[];
    for (const face of faces) {
      await click('[data-face='+face.id+']');
      samples.push({...face,source:await p.locator('#poster').evaluate(c=>c.toDataURL())});
    }
    await click('#undo');assert.equal(await p.locator('[data-face='+faces.at(-2).id+']').getAttribute('aria-pressed'),'true');
    await click('#redo');assert.equal(await p.locator('[data-face='+faces.at(-1).id+']').getAttribute('aria-pressed'),'true');
    await click('[data-face=round]');
    for(const [ratio,w,h] of [['16:9',4096,2304],['9:16',2304,4096]]) {
      await click('[data-ratio="'+ratio+'"]');await click('#export');await click('[data-res="4"]');
      const prev=await p.locator('#download').getAttribute('href');
      await click('#generate');
      await p.waitForFunction(old=>document.querySelector('#download').getAttribute('href')!==old,prev,{timeout:30000});
      const dataURL=await p.locator('#download').evaluate(async a=>{
        const b=await (await fetch(a.href)).blob();
        return await new Promise(r=>{const reader=new FileReader();reader.onload=()=>r(reader.result);reader.readAsDataURL(b)});
      });
      const jpg=Buffer.from(dataURL.split(',')[1],'base64');
      const meta=await sharp(jpg).metadata();
      assert.deepEqual([meta.width,meta.height,meta.format],[w,h,'jpeg']);
      const small=src=>sharp(src).resize(240,240,{fit:'fill'}).removeAlpha().raw().toBuffer();
      const a=await small(jpg),b=await small(Buffer.from((await p.locator('#poster').evaluate(c=>c.toDataURL())).split(',')[1],'base64'));
      const delta=a.reduce((acc,val,i)=>acc+Math.abs(val-b[i]),0)/a.length;
      assert.ok(delta<6,'Preview/export mismatch');
      fs.writeFileSync('previews/跨年_'+ratio.replace(':','x')+'_4K.jpg',jpg);
      console.log(ratio,w,h,'JPG, mean channel delta',delta.toFixed(2));
    }
    assert.deepEqual(errors,[]);
    const contact=await browser.newPage({viewport:{width:1072,height:850},deviceScaleFactor:1,offline:true});
    await contact.setContent(`<meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;background:#eff5fc}main{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;padding:22px}
      article{background:white;border-radius:10px;overflow:hidden;box-shadow:0 2px 5px #174b8120}
      img{display:block;width:100%;height:205px;object-fit:cover}
      footer{display:flex;align-items:center;justify-content:space-between;padding:12px 15px;color:#182b42;font:600 15px "Microsoft YaHei"}
      span{font:13px Arial,"Microsoft YaHei";color:#58718e}
    </style><main>`+samples.map(f=>'<article><img src="'+f.source+'"><footer>'+f.label+'<span>'+(f.name===f.label?'默认':f.name)+'</span></footer></article>').join('')+'</main>');
    await contact.locator('main').screenshot({path:'previews/九款年份字体.png'});
    if(process.argv.includes('--docs')){
      fs.mkdirSync('docs',{recursive:true});
      await contact.locator('main').screenshot({path:'docs/preview-fonts.jpg',quality:92});
    }
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
