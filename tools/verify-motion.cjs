// 离线生成测试色块和短脉冲。静态封面故意与视频的每一帧不同。
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {project,launchBrowser}=require('./browser.cjs')

async function verify() {
  const browser=await launchBrowser()
  try {
    const page=await browser.newPage({offline:true,acceptDownloads:false,viewport:{width:1280,height:820}})
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(pathToFileURL(path.resolve(project,process.argv[2]||'index.html')).href)
    await page.waitForSelector('.thumb')
    const click=selector=>page.locator(selector).click()
    await click('#export')
    assert.equal(await page.locator('#motionSettings').isVisible(),false)
    await click('#exportDialog .close')
    await click('#visibility')
    await page.evaluate(async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=240;canvas.height=240
      const ctx=canvas.getContext('2d')
      const fill=color=>{ctx.fillStyle=color;ctx.fillRect(0,0,240,240)}
      async function still(name,color){
        fill(color)
        // 给封面加一条彩带，使 GIF 需要量化颜色，同时保留两个纯色采样点。
        for(let i=0;i<240;i++){
          ctx.fillStyle='hsl('+i+' 90% 50%)'
          ctx.fillRect(i,90,1,60)
        }
        return new File([await new Promise(resolve=>canvas.toBlob(resolve))],name,{type:'image/png'})
      }
      const red=await still('live.png','#f00'),green=await still('ordinary.png','#0f0')
      const audio=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:2})
      audio.getChannelData(0).fill(.85,12000,12200)
      const movie=await CollageMP4.encode({canvas,audio,fps:20,count:20,draw:i=>fill(i<10?'#00f':'#ff0')})
      const input=new DataTransfer()
      input.items.add(new File([movie],'live.mp4',{type:movie.type}))
      input.items.add(red);input.items.add(green)
      const files=document.querySelector('#files')
      files.files=input.files;files.dispatchEvent(new Event('change'))
    })
    await page.waitForFunction(()=>document.querySelectorAll('.thumb').length===2)
    assert.equal(await page.locator('.thumb em').count(),1)
    const results={}
    for(const format of ['live','mp4','gif','jpg']){
      await click('#export')
      assert.equal(await page.locator('[data-format=live]').getAttribute('aria-pressed'),'true')
      assert.equal(await page.isChecked('#includeAudio'),false)
      await click('[data-format='+format+']')
      if(format==='live'||format==='jpg')await click('[data-res="1"]')
      if(format==='live')await page.check('#includeAudio')
      if(format==='gif')assert.equal(await page.locator('#soundSettings').isVisible(),false)
      await click('#generate')
      await page.waitForFunction(()=>!document.querySelector('#progress').open)
      if(format!=='jpg')assert.ok(await page.locator('#saveDialog').isVisible(),await page.locator('#notice').textContent())
      results[format]=await page.evaluate(async format=>{
        const link=document.querySelector('#download')
        const file=await (await fetch(link.href)).blob()
        const item=await PhotoMedia.prepare(new File([file],link.download,{type:file.type}))
        // 左上角属于实况，右下角属于普通照片。每个颜色通道用一个二进制位表示。
        function pixels(source){
          const canvas=document.createElement('canvas')
          canvas.width=canvas.height=100
          const ctx=canvas.getContext('2d',{willReadFrequently:true})
          ctx.drawImage(source,0,0,100,100)
          return [10,90].map(n=>{
            const [r,g,b]=ctx.getImageData(n,n,1,1).data
            return 4*(r>128)+2*(g>128)+(b>128)
          })
        }
        const info={mime:file.type,cover:pixels(item.thumb),frames:[],sound:item.motion?.hasAudio||false}
        if(format==='live'||format==='jpg'){
          info.width=item.w
        }
        if(format==='gif'){
          const decoder=new ImageDecoder({type:file.type,data:await file.arrayBuffer()})
          await decoder.tracks.ready
          const last=decoder.tracks.selectedTrack.frameCount-1
          let first
          for(const i of [0,5,11,last]){
            const {image}=await decoder.decode({frameIndex:i})
            if(i===0||i===last){
              const bytes=new Uint8Array(image.allocationSize())
              await image.copyTo(bytes)
              if(i===0)first=bytes
              else info.sameCover=bytes.length===first.length&&bytes.every((value,k)=>value===first[k])
            }
            info.frames.push(pixels(image));image.close()
          }
          decoder.close()
        }else if(item.motion){
          const video=document.createElement('video')
          const src=URL.createObjectURL(item.motion.file)
          video.muted=true
          try{
            await new Promise((r,j)=>{video.onloadeddata=r;video.onerror=j;video.src=src})
            for(const t of [.001,format==='live' ? .06 : .11,.32,.83,video.duration-.01]){
              await new Promise(r=>{video.onseeked=r;video.currentTime=t})
              info.frames.push(pixels(video))
            }
            if(info.sound){
              const audio=await new OfflineAudioContext(2,1,48000).decodeAudioData(await item.motion.file.arrayBuffer())
              info.pulse=audio.getChannelData(0).some(v=>Math.abs(v)>.15)
            }
          } finally {URL.revokeObjectURL(src)}
        }
        return info
      },format)
      const out=results[format]
      console.log(format,JSON.stringify(out))
      assert.equal(out.mime,({live:'image/jpeg',mp4:'video/mp4',gif:'image/gif',jpg:'image/jpeg'})[format])
      assert.deepEqual(out.cover,[4,2])
      assert.equal(out.sound,format==='live')
      if(format==='live')assert.equal(out.pulse,true)
      if(format==='gif')assert.equal(out.sameCover,true)
      if(format!=='jpg')assert.deepEqual(out.frames,format==='gif'?[[4,2],[1,2],[6,2],[4,2]]:[[4,2],[1,2],[1,2],[6,2],[4,2]])
      else assert.equal(out.frames.length,0)
      if(format!=='jpg')await click('#saveDialog .close')
    }
    assert.equal(results.live.width,results.jpg.width)
    const previous=await page.locator('#download').getAttribute('href')
    await click('#export')
    await page.evaluate(()=>{document.querySelector('#generate').click();document.querySelector('#stop').click()})
    await page.waitForFunction(()=>!document.querySelector('#progress').open)
    assert.equal(await page.locator('#download').getAttribute('href'),previous)
    // 可播放但读不到原声的片段与损坏的视频同时出现时，仍可静音导出。
    const partial=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=120
      const silent=await CollageMP4.encode({canvas,fps:20,count:3,draw(){}})
      const broken=new Blob(['bad'],{type:'video/mp4'})
      const photos=[silent,broken].map(file=>({
        ...Poster.crop(),sample:true,w:120,h:120,thumb:canvas,motion:{kind:'video',file}
      }))
      const state={photos,opts:{...Poster.defaults,visible:false}}
      const render=sound=>MotionPoster.render(state,{
        format:'mp4',size:{w:120,h:180},sound,progress(){},check(){}
      })
      const message=await render('all').then(()=>'',error=>error.message)
      const result=await render(null)
      return {message,warnings:result.warnings,type:result.blob.type}
    })
    assert.match(partial.message,/未能读取所选原声/)
    assert.deepEqual(partial.warnings,['第 2 张使用静态主图'])
    assert.equal(partial.type,'video/mp4')
    assert.deepEqual(errors,[])
    console.log('动态照片、静音 MP4、GIF、静态 JPG 的封面、画面、声音与取消操作验证通过')
  } finally {await browser.close()}
}
verify().catch(e=>{console.error(e);process.exitCode=1})
