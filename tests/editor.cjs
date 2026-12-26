// Offline end-to-end tests with generated photos. Pass webkit or msedge as argv[2].
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright')
const {pathToFileURL}=require('node:url')
const path=require('node:path'),fs=require('node:fs'),sharp=require('sharp')
const channel=process.argv[2]||'chrome'
const ratios=[[2,3],[3,2],[4,3],[3,4],[16,9],[9,16]]
const wait=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(null)))))
const photos=async count=>{
  const result=[]
  for (let i=0;i<count;i++){
    const [w,h]=ratios[i%ratios.length]
    const type=['jpg','jpeg','png','webp'][i%4]
    const scale=Math.floor(750/Math.max(w,h))
    const width=w*scale,height=h*scale
    const buffer=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 300 300" preserveAspectRatio="none"><rect width="300" height="300" fill="hsl('+(i*59%360)+',49%,48%)"/><circle cx="150" cy="150" r="67" fill="#28334b"/><path d="M30 0V300 M253 0V300" stroke="white" stroke-width="8"/><text x="150" y="176" font-size="80" text-anchor="middle" fill="white">'+(i+1)+'</text></svg>')).toFormat(type==='jpg'?'jpeg':type).toBuffer()
    result.push({name:'test-'+i+'.'+type,mimeType:'image/'+(type==='jpg'?'jpeg':type),buffer})
  }
  return result
}
async function check(browser,mobile,inputs){
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:860},offline:channel!=='webkit',acceptDownloads:true,isMobile:mobile,hasTouch:mobile})
  if(channel==='webkit')await p.route(/^https?:/,route=>route.abort())
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  p.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())})
  await p.goto(pathToFileURL(path.resolve(__dirname,'../年度照片拼图.html')).href)
  p.setDefaultTimeout(7500)
  await p.waitForFunction(()=>document.querySelectorAll('.thumb').length===61)
  const click=async sel=>{await p.locator(sel).click();await wait(p)}
  const field=async sel=>p.locator(sel).textContent()
  const set=async(sel,value)=>{await p.locator(sel).evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'))},value);await wait(p)}
  const result=async(res,w,h,saveExample=false)=>{
    await click('#export')
    await click('[data-res="'+res+'"]')
    const download=mobile?null:p.waitForEvent('download',{timeout:45000})
    await click('#generate')
    let data
    if (mobile) {
      await p.waitForSelector('#saveDialog[open]',{timeout:45000})
      const size=await p.locator('#saveImage').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})
      assert.deepEqual(size,[w,h])
      await click('#saveDialog .close')
    } else {
      const d=await download
      data=fs.readFileSync(await d.path())
      const m=await sharp(data).metadata()
      assert.deepEqual([m.format,m.width,m.height],['jpeg',w,h])
      assert.ok(d.suggestedFilename().endsWith(res+'K.jpg'))
      if (saveExample&&channel==='chrome') fs.writeFileSync('previews/示例拼图_2K.jpg',data)
      const preview=await p.locator('#poster').evaluate(el=>el.toDataURL().split(',')[1])
      const mean=async src=>sharp(src).resize(200,200,{fit:'fill'}).removeAlpha().raw().toBuffer()
      const a=await mean(Buffer.from(preview,'base64')),b=await mean(data)
      const diff=a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length
      assert.ok(diff<6,'Preview vs export error '+diff)
      console.log('export',w,h,d.suggestedFilename(),data.length,'mean difference',diff.toFixed(2))
    }
    assert.equal(await p.locator('#progress').isVisible(),false)
  }
  if(!mobile) await result(2,1365,2048,true)
  const choose=async files=>{
    const waiter=p.waitForEvent('filechooser')
    await p.locator(mobile?'.dock .upload':'.libHead .upload').click()
    await (await waiter).setFiles(files)
    await p.waitForSelector('#progress',{state:'hidden',timeout:60000})
    await wait(p)
  }
  await choose([{name:'bad.heic',mimeType:'image/heic',buffer:Buffer.from('bad image')}])
  assert.equal(await field('#count'),'61')
  await choose(inputs)
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='100',null,{timeout:60000})
  assert.ok((await field('#notice')).includes('跳过 1 张'))
  assert.equal(await field('#libTitle'),'我的照片')
  assert.equal(await p.locator('.thumb').count(),100)
  await click('#undo')
  assert.equal(await field('#count'),'61')
  await click('#redo')
  assert.equal(await field('#count'),'100')
  if (mobile) await click('[data-sheet=paper]')
  for (const [w,h] of ratios){
    await click('[data-ratio="'+w+':'+h+'"]')
    const [cw,ch]=await p.locator('#poster').evaluate(el=>[el.width,el.height])
    assert.ok(Math.abs(cw/ch-w/h)<.009)
  }
  await click('[data-ratio="4:3"]')
  await click('[data-pattern="grid"]')
  await set('#gap',10)
  await set('#paperColor','#14192a')
  if (mobile) await click('[data-sheet=yearPanel]')
  await p.locator('#year').fill('2038')
  assert.equal(await field('#nextYear'),'→ 2039')
  await click('#singleYear')
  assert.equal(await p.locator('#featherRow').isVisible(),false)
  await click('#crossYear')
  await click('#feather')
  assert.equal(await p.locator('#feather').isChecked(),false)
  await click('#feather')
  await set('#opacity',80);await set('#positionY',34)
  await click('[data-face=editorial]')
  await click('#visibility')
  assert.equal(await p.locator('#yearOptions').isVisible(),false)
  await click('#visibility')
  if(mobile)await click('#yearPanel .sheetClose')
  await click('#shuffle')
  await click('#preview')
  assert.equal(await p.locator('#previewDialog').isVisible(),true)
  await click('#previewDialog .close')
  await result(4,4096,3072)
  if (!mobile) {
    await click('[data-ratio="9:16"]')
    await click('[data-pattern="natural"]')
    await set('#gap',0)
    await click('[data-face=round]')
    await result(6,3456,6144)
  }
  if(mobile) await click('[data-sheet=library]')
  await click('#clear');await click('#confirmOK')
  assert.equal(await field('#count'),'0')
  assert.equal(await p.locator('#export').isDisabled(),true)
  await choose(inputs.slice(0,1))
  if(mobile)await click('[data-sheet=paper]')
  await click('[data-ratio="16:9"]')
  if(mobile)await click('#paper .sheetClose')
  await click('#poster')
  await click('#fitCrop')
  assert.equal(await p.locator('#magnify').isDisabled(),true)
  await click('#cropApply')
  const corner=await p.locator('#poster').evaluate(el=>Array.from(el.getContext('2d').getImageData(0,0,1,1).data))
  assert.deepEqual(corner,[20,25,42,255])
  await result(1,1024,576)
  await choose(inputs.slice(1,6))
  assert.equal(await field('#count'),'6')
  if(mobile)await click('[data-sheet=paper]')
  await click('[data-ratio="16:9"]')
  if(mobile) await click('#paper .sheetClose')
  await result(2,2048,1152)
  assert.deepEqual(errors,[])
  console.log(channel,mobile?'mobile':'desktop','all checks passed')
  await p.close()
}
;(async()=>{
  const browser=channel==='webkit'?await webkit.launch({headless:true}):await chromium.launch({channel,headless:true})
  try {
    const inputs=await photos(101)
    if (channel!=='webkit') await check(browser,false,inputs)
    await check(browser,true,inputs)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
