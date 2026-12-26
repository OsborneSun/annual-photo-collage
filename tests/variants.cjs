// Read the order and row breaks from actual pixels, without reading app state.
const assert=require('node:assert/strict'), path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright'), sharp=require('sharp');
const root=path.resolve(__dirname,'..');
const colors=['36496d','4860a6','26756f','a25d40','785192','396683','914662','426e9a','3f715a','9f412d','6a5cb5','217983','355183','995837','645289'];
const names=colors.map((_,i)=>String(i+1).padStart(2,'0'));
const ratios=[[2,3],[3,2],[4,3],[3,4],[16,9],[9,16]];
async function input(color,i){
  const [w,h]=ratios[i%6].map(n=>n*720/Math.min(...ratios[i%6]));
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
    '<rect width="100%" height="100%" fill="#'+color+'"/><text x="50%" y="'+(h/2+103)+'" fill="white" font-family="Arial" font-size="290" font-weight="bold" text-anchor="middle">'+names[i]+'</text></svg>';
  return {name:names[i]+'.png',mimeType:'image/png',buffer:await sharp(Buffer.from(svg)).png().toBuffer()};
}
async function rows(bytes){
  const raw=await sharp(bytes).resize(360,640).removeAlpha().raw().toBuffer();
  const coords=colors.map((c,i)=>{
    const [r,g,b]=Buffer.from(c,'hex');
    let count=0;
    for(let k=0;k<raw.length;k+=3){
      if(k%1080===0)count=0;
      count=Math.abs(raw[k]-r)<5&&Math.abs(raw[k+1]-g)<5&&Math.abs(raw[k+2]-b)<5?count+1:0;
      const below=k+5*1080;
      if(count>=10&&Math.abs(raw[below]-r)<5&&Math.abs(raw[below+1]-g)<5&&Math.abs(raw[below+2]-b)<5)
        return {x:k/3%360,y:Math.floor(k/1080),name:names[i]};
    }
    assert.fail('Missing tile '+names[i]);
  }).sort((a,b)=>Math.abs(a.y-b.y)<4?a.x-b.x:a.y-b.y);
  assert.deepEqual(coords.map(c=>c.name),names);
  return coords.filter((c,i)=>!i||c.y>coords[i-1].y+4).map(c=>c.name).join('/');
}
(async()=>{
  const b=await chromium.launch({channel:'chrome'});
  try{
    const p=await b.newPage({isMobile:true,hasTouch:true,offline:true,viewport:{width:390,height:844},deviceScaleFactor:2});
    const errors=[];p.on('pageerror',err=>errors.push(err.message));
    const tap=async s=>{await p.tap(s);await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(0)))))};
    const settings=()=>p.evaluate(()=>[...document.querySelectorAll('.properties button[aria-pressed],.properties input,#visibility')].map(el=>[el.id,el.value,el.checked,el.ariaPressed,el.ariaChecked]));
    const order=()=>p.locator('.thumb').evaluateAll(els=>els.map(el=>el.title));
    const preview=()=>p.locator('#poster').evaluate(c=>c.toDataURL());
    const data=url=>Buffer.from(url.split(',')[1],'base64');
    await p.goto(pathToFileURL(path.resolve(root,process.argv[2]||'index.html')).href);
    await p.waitForFunction(()=>document.querySelectorAll('.thumb').length>0);
    const files=await Promise.all(colors.map(input));
    const chooser=p.waitForEvent('filechooser');
    await tap('.dock .upload');await (await chooser).setFiles(files);
    await p.waitForFunction(()=>document.querySelector('#count').textContent==='15');
    await tap('[data-sheet=yearPanel]');await p.fill('#year','2034');
    await tap('[data-face=italic]');await tap('#visibility');await tap('#yearPanel .sheetClose');
    const examples=[];
    for(const mode of ['natural','grid']){
      await tap('[data-sheet=paper]');await tap('[data-ratio="9:16"]');
      await tap('[data-pattern='+mode+']');await tap('#paper .sheetClose');
      const original=await order(),options=await settings();
      let previous=await preview(),last=await rows(data(previous));
      if(mode==='natural')examples.push(previous);
      for(let i=1;i<=4;i++){
        await tap('#shuffle');
        assert.deepEqual(await order(),original,'Photo library order changed');
        assert.deepEqual(await settings(),options,'Appearance settings changed');
        const current=await preview(),layout=await rows(data(current));
        assert.notEqual(layout,last,'Repeated the same row breaks');
        console.log(mode,i,'rows start at',layout);
        if(mode==='natural'&&i<=2)examples.push(current);
        if(i===1){
          await tap('#undo');assert.ok(await preview()===previous,'Undo mismatch');
          await tap('#redo');assert.ok(await preview()===current,'Redo mismatch');
        }
        previous=current;last=layout;
      }
      await tap('#export');await tap('[data-res="2"]');await tap('#generate');
      await p.waitForSelector('#saveDialog[open]');
      const url=await p.locator('#saveImage').evaluate(async img=>{
        const blob=await (await fetch(img.src)).blob();
        return new Promise(r=>{const rd=new FileReader();rd.onload=()=>r(rd.result);rd.readAsDataURL(blob)});
      });
      const meta=await sharp(data(url)).metadata();
      assert.deepEqual([meta.format,meta.width,meta.height],['jpeg',1152,2048]);
      assert.equal(await rows(data(url)),last);
      await tap('#saveDialog .close');
      console.log(mode,'2K JPG order and layout passed');
    }
    assert.deepEqual(errors,[]);
    if(!process.argv[2]){
      const report=await b.newPage({offline:true,viewport:{width:960,height:600}});
      await report.setContent('<meta charset="utf-8"><style>body{margin:0;display:flex;gap:24px;padding:24px;background:#f3f4f8;color:#202036;font:600 17px "Microsoft YaHei";text-align:center}img{display:block;width:288px;margin-top:14px}</style>'+examples.map((image,i)=>'<div>'+['原排版','换一版 · 第一次','换一版 · 第二次'][i]+'<img src="'+image+'"></div>').join(''));
      await report.screenshot({path:path.join(root,'previews/换一版_顺序对照.png')});
    }
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
