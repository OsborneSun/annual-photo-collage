const {chromium}=require('playwright')
const path=require('node:path'),{pathToFileURL}=require('node:url')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true})
 try{
 for(const [width,height,name] of [[1440,900,'desktop'],[390,844,'mobile'],[1280,720,'laptop'],[320,600,'small'],[812,375,'landscape']]){
 const m=width<901
 const p=await b.newPage({offline:true,viewport:{width,height},deviceScaleFactor:m&&height>720?2:1,isMobile:m,hasTouch:m})
 p.on('pageerror',e=>console.error(e));p.on('console',e=>{if(e.type()==='error')console.log(e.text())})
 await p.goto(pathToFileURL(path.resolve('年度照片拼图.html')).href)
 await p.waitForSelector('.thumb',{state:'attached',timeout:4000})
 const shot=async i=>{
 await p.waitForTimeout(150);
 console.log(i,await p.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight,...['stage','board','yearPanel','paper','workspace','poster','thumbs'].map(id=>{let el=document.getElementById(id);return [el.clientWidth,el.clientHeight,el.scrollWidth,el.scrollHeight].join(',')})]))
 await p.screenshot({path:'previews/'+i+'.png'})}
 await shot(name);
 if(name==='mobile'||name==='landscape'){
 for(const id of ['paper','yearPanel','library']){await p.locator('[data-sheet='+id+']').click();await shot(name+'-'+id)}
 }
 if(name==='desktop'){
 await p.locator('#manual').click()
 await p.locator('canvas#poster').click({position:{x:130,y:130}})
 await shot('manual')
 await p.locator('#export').click()
 await shot('export')
 }
 await p.close()
 }
 }finally{await b.close()}
})()
