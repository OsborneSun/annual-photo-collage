// 静态底图、逐格动画、文字分层绘制。每次只打开一份视频，避免几十个解码器同时占用显存。
(() => {
  'use strict';
  const rate=48000;
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  function surface({w,h},read=false) {
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{willReadFrequently:read});
    if (!ctx) throw Error('画布内存不足，请降低分辨率');
    ctx.imageSmoothingQuality='high';
    return ctx;
  }

  function waitFor(video,event,check) {
    return new Promise((resolve,reject)=>{
      function done(error) {
        clearInterval(timer);
        video.onloadeddata=video.onseeked=video.onerror=null;
        error?reject(error):resolve();
      }
      const start=performance.now();
      const timer=setInterval(()=>{
        try {check()} catch(e) {done(e);return}
        if (performance.now()-start>15000) done(Error('读取视频超时'));
      },120);
      video['on'+event]=()=>done();
      video.onerror=()=>done(Error('浏览器无法解码这段视频'));
    });
  }

  async function sampleVideo(motion,job,save) {
    const video=document.createElement('video'), url=URL.createObjectURL(motion.file);
    video.preload='auto';video.muted=true;video.playsInline=true;
    try {
      const ready=waitFor(video,'loadeddata',job.check);
      video.src=url;
      await ready;
      if (!video.videoWidth || !(video.duration>0)) throw Error('视频没有可读取的画面');
      const count=Math.min(job.limit,Math.max(1,Math.round(video.duration*job.fps)));
      for (let i=0;i<count;i++) {
        job.check();
        // loadeddata 可能早于第一帧可绘制的时刻。首帧也要等待定位完成，避免开头闪黑。
        const seek=waitFor(video,'seeked',job.check);
        video.currentTime=i?i/job.fps:Math.min(.001,video.duration/2);
        await seek;
        await save(video,i,1);
      }
    } finally {
      video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
    }
  }

  async function sampleImage(motion,job,save) {
    if (!window.ImageDecoder || !await ImageDecoder.isTypeSupported(motion.mime))
      throw Error('请用新版 Chrome 或 Edge 本地打开网页以读取动图');
    const decoder=new ImageDecoder({type:motion.mime,preferAnimation:true,data:await motion.file.arrayBuffer()});
    try {
      await decoder.tracks.ready;
      const track=decoder.tracks.selectedTrack;
      if (!track || track.frameCount<2) throw Error('浏览器未能读取动画帧');
      let time=0,first=0;
      // 按输入帧的实际时长采样，长帧共享同一份像素。
      for (let i=0;i<track.frameCount && first<job.limit;i++) {
        job.check();
        const {image}=await decoder.decode({frameIndex:i});
        try {
          time+=(image.duration || 100000)/1e6;
          const end=Math.min(job.limit,Math.max(Math.min(2,i+1),Math.round(time*job.fps)));
          if (end>first) {
            await save(image,first,end-first);
            first=end;
          }
        } finally {image.close()}
      }
    } finally {decoder.close()}
  }

  function mixer(seconds,offset) {
    const channels=[new Float32Array(Math.ceil(seconds*rate)),new Float32Array(Math.ceil(seconds*rate))];
    const decoder=new OfflineAudioContext(2,1,rate);
    let tracks=0;
    return {
      async add(file,duration) {
        const src=await decoder.decodeAudioData(await file.arrayBuffer());
        const len=Math.min(src.length,Math.round(duration*rate));
        for (let c=0;c<2;c++) {
          const data=src.getChannelData(Math.min(c,src.numberOfChannels-1));
          for (let j=0;j<len;j++) channels[c][j]+=data[j];
        }
        tracks++;
      },
      finish(seconds) {
        if (!tracks) return null;
        const out=new AudioBuffer({numberOfChannels:2,length:Math.round(seconds*rate),sampleRate:rate});
        let peak=Math.sqrt(tracks);
        for (const ch of channels) for (let i=0;i<ch.length;i++) peak=Math.max(peak,Math.abs(ch[i]));
        for (let c=0;c<2;c++) {
          const data=out.getChannelData(c);
          const n=Math.min(data.length-offset,channels[c].length);
          for (let i=0;i<n;i++) data[offset+i]=channels[c][i]/peak;
        }
        return out;
      }
    };
  }

  async function render(state,{format,size,coverSize,sound,progress,check}) {
    const live=format==='live',gif=format==='gif',fps=gif?12.5:20;
    const limit=live?62:10*fps, pad=live?1:2;
    const layout=Poster.boxes(state),base=Poster.dims(state.opts.ratio);
    const cells=layout.map(r=>Poster.project(r,base,size));
    const tracks=[],warnings=[];
    const dynamic=state.photos.filter(p=>p.motion).length;
    let cover,score;
    const start=live ? .2 : .06;
    if (state.opts.customMode) await TitleEmoji.ready;
    if (live) {
      cover=await Poster.jpeg(state,coverSize,
        f=>progress(f*start,'正在拼合原始主图 · '+Math.round(100*f)+'%'),()=>{check();return false});
    }
    check();
    if (!gif && sound!=null) score=mixer(limit/fps,Math.round(pad/fps*rate));
    const still=surface(size),title=surface(size),output=surface(size,gif);
    const paper=state.opts.paperColor;
    still.fillStyle=paper;still.fillRect(0,0,size.w,size.h);
    YearMark.draw(title,state.opts,size);
    // 预览缩略图只在分辨率足够时使用。主图始终来自照片文件，绝不以视频帧覆盖。
    for (let i=0;i<cells.length;i++) {
      check();
      if (!live) progress(start*(i+1)/cells.length,'正在拼合原始主图');
      const p=state.photos[i],r=cells[i];
      const {dw,dh}=Poster.fit(p,r),side=Math.ceil(Math.max(dw,dh)*1.1);
      const source=p.sample || side<=Math.max(p.thumb.width,p.thumb.height)?p.thumb:await PhotoMedia.load(p,side);
      Poster.paintCell(still,p,r,source);
      if (source!==p.thumb) source.width=0;
    }

    // 限制未压缩的帧缓存。达到预算后仅保存相应格子的高质量 JPEG，逐帧解码后立即释放。
    let available=(matchMedia('(max-width:900px)').matches?32:112)*1024*1024;
    let total=0,longest=0,lastFrameError='';
    for (let i=0;i<cells.length;i++) {
      const p=state.photos[i],m=p.motion,r=cells[i];
      if (!m || !r.w || !r.h) continue;
      check();
      const ctx=surface(r,true),frames=[];
      const save=async(source,first,n)=>{
        check();
        ctx.fillStyle=paper;ctx.fillRect(0,0,r.w,r.h);
        Poster.paintCell(ctx,p,{x:0,y:0,w:r.w,h:r.h},source);
        const bytes=r.w*r.h*4;
        let pixels;
        if (available>=bytes) {
          pixels=ctx.getImageData(0,0,r.w,r.h);available-=bytes;
        } else {
          pixels=await new Promise(resolve=>ctx.canvas.toBlob(resolve,'image/jpeg',.95));
          if (!pixels) throw Error('暂存画面失败，请降低分辨率');
        }
        for (let k=0;k<n;k++) frames[first+k]=pixels;
        progress(start+(.72-start)*(total+(first+n)/limit)/dynamic,'正在读取动态画面 · '+(total+1)+' / '+dynamic);
      };
      try {
        await (m.kind==='image'?sampleImage:sampleVideo)(m,{fps,limit,check},save);
        if (!frames.length) throw Error('没有可读取的画面');
      } catch(e) {
        check();
        warnings.push('第 '+(i+1)+' 张使用静态主图');
        lastFrameError=e.message;
        continue;
      } finally {ctx.canvas.width=0;total++}
      tracks.push({r,frames});longest=Math.max(longest,frames.length);
      if (score && m.kind==='video' && m.hasAudio!==false && (sound==='all' || sound===String(i))) {
        check();
        try {await score.add(m.file,frames.length/fps)}
        catch(e) {warnings.push('第 '+(i+1)+' 张的原声无法读取')}
      }
    }
    if (!tracks.length) {
      if (lastFrameError) throw Error('无法读取动态画面。'+lastFrameError+'，也可以导出静态 JPG。');
      throw Error('未读取到动态片段，请选择静态 JPG');
    }
    const count=longest+pad*2,duration=count/fps;
    const audio=score?.finish(duration) || null;
    if (score && !audio) throw Error('未能读取所选原声，请更换音源或取消勾选「保留原声」');
    const draw=async i=>{
      check();
      output.drawImage(still.canvas,0,0);
      // 首尾显示原始主图。较短的片段播放完毕后自动回到该照片的主图。
      for (const {r,frames} of tracks) {
        const frame=frames[i-pad];
        if (frame instanceof ImageData) output.putImageData(frame,r.x,r.y);
        else if (frame) {
          const bitmap=await createImageBitmap(frame);
          output.drawImage(bitmap,r.x,r.y);bitmap.close();
        }
      }
      output.drawImage(title.canvas,0,0);
      progress(.72+.27*(i+1)/count,'正在合成'+(gif?'动图':'视频')+' · '+(i+1)+' / '+count);
      if (i%4===0) await tick();
    };
    let video,blob;
    try {
      if (gif) {
        const encoder=new CollageGIF(size.w,size.h);
        for (let i=0;i<count;i++) {
          await draw(i);
          // 回到封面时用整幅画面生成与首帧一致的调色板，防止循环衔接时偏色。
          encoder.add(output,1000/fps,i===count-pad);
        }
        blob=encoder.finish();
      } else {
        video=await CollageMP4.encode({canvas:output.canvas,fps,count,draw,audio,check});
        check();
        blob=live?await LiveJPEG.pack(cover,video,duration,0):video;
      }
      return {blob,video,duration,hasAudio:!!audio,warnings};
    } finally {
      tracks.length=0;
      still.canvas.width=title.canvas.width=output.canvas.width=0;
    }
  }
  window.MotionPoster={render};
})();
