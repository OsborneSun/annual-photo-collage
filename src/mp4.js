// 用导出帧号计算时间戳，照片解码和画布绘制耗时不会改变播放速度。
(() => {
  'use strict';
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const aac={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:160000};
  const supported=async (encoder,config)=>{
    try {return (await encoder.isConfigSupported(config)).supported}
    catch {return false}
  };
  async function configuration({canvas:{width,height},fps,bitrate,audio}) {
    if (!window.VideoEncoder||!window.VideoFrame||typeof Mp4Muxer==='undefined') return;
    if (audio&&(!window.AudioData||!await supported(window.AudioEncoder,aac))) return;
    // 1920 × 1280、1920 × 1440 超出 Level 4.0 的单帧宏块上限。
    for (const codec of ['avc1.640028','avc1.420028','avc1.42E01F','avc1.640032','avc1.420032']) {
      const config={codec,width,height,framerate:fps,bitrate,latencyMode:'realtime',avc:{format:'avc'}};
      if (await supported(VideoEncoder,config)) return config;
    }
  }

  async function render({canvas,fps,count,draw,audio,check},config) {
    const {width,height}=canvas;
    const target=new Mp4Muxer.ArrayBufferTarget();
    const muxer=new Mp4Muxer.Muxer({
      target,fastStart:'in-memory',
      video:{codec:'avc',width,height,frameRate:Number.isInteger(fps)?fps:undefined},
      audio:audio?{codec:'aac',sampleRate:aac.sampleRate,numberOfChannels:2}:undefined
    });
    let failure,video,sound,frames=0,samples=0;
    const error=e=>{failure??=e};
    const guard=()=>{check();if (failure) throw failure};
    const at=i=>Math.round(i*1e6/fps);
    const endTime=at(count);
    const output=fn=>(chunk,meta)=>{
      try {if (!failure) fn(chunk,meta)}
      catch (e) {error(e)}
    };
    try {
      if (audio) {
        // AAC 每包通常含 1024 个采样点。末包只记实际剩余时长，避免延长循环。
        let origin;
        sound=new AudioEncoder({error,output:output((chunk,meta)=>{
          origin??=chunk.timestamp;
          const t=chunk.timestamp-origin;
          if (t>=endTime) return;
          const data=new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          muxer.addAudioChunkRaw(data,chunk.type,t,Math.min(chunk.duration??21333,endTime-t),meta);
          samples++;
        })});
        sound.configure(aac);
        const left=audio.getChannelData(0),right=audio.getChannelData(1);
        for (let start=0;start<audio.length;start+=8192) {
          guard();
          const n=Math.min(8192,audio.length-start),data=new Float32Array(n*2);
          data.set(left.subarray(start,start+n));data.set(right.subarray(start,start+n),n);
          const block=new AudioData({format:'f32-planar',sampleRate:aac.sampleRate,numberOfChannels:2,
            numberOfFrames:n,timestamp:Math.round(start*1e6/aac.sampleRate),data});
          try {sound.encode(block)} finally {block.close()}
        }
        await sound.flush();
        guard();
        if (!samples) throw Error('未能生成 AAC 音轨');
      }
      video=new VideoEncoder({error,output:output((chunk,meta)=>{
        muxer.addVideoChunk(chunk,meta);
        frames++;
      })});
      video.configure(config);
      let yielded=performance.now();
      for (let i=0;i<count;i++) {
        guard();
        // 控制待编码图像数量，避免手机同时持有大量全分辨率帧。
        while (video.encodeQueueSize>=4) {await sleep(4);guard()}
        if (performance.now()-yielded>40) {await sleep(0);yielded=performance.now();guard()}
        await draw(i);
        guard();
        const frame=new VideoFrame(canvas,{timestamp:at(i),duration:at(i+1)-at(i)});
        try {video.encode(frame,{keyFrame:i%Math.max(1,Math.round(2*fps))===0})}
        finally {frame.close()}
      }
      await video.flush();
      guard();
      if (frames!==count) throw Error('视频编码丢帧，请降低导出分辨率');
      muxer.finalize();
      return new Blob([target.buffer],{type:'video/mp4'});
    } finally {
      if (video&&video.state!=='closed') video.close();
      if (sound&&sound.state!=='closed') sound.close();
    }
  }

  // 没有 WebCodecs 的浏览器仅在支持 H.264 MP4 录制时使用此路径。
  function recorderType(audio) {
    if (!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream) return;
    for (const codec of ['avc1.420028','avc1.42E028','avc1']) {
      const mime='video/mp4;codecs="'+codec+(audio?',mp4a.40.2':'')+'"';
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
  }
  async function record({canvas,fps,count,draw,audio,check,bitrate},mimeType) {
    let stream,recorder,context,source,failure;
    const parts=[];
    // 异步取帧期间主画布会被多次改写，录制画布只接收完整的一帧。
    const surface=document.createElement('canvas');
    surface.width=canvas.width;surface.height=canvas.height;
    const ctx=surface.getContext('2d',{alpha:false});
    try {
      // 先绘制主图，避免录入空白首帧。音轨只连至录制流，无扬声器输出。
      await draw(0);check();
      ctx.drawImage(canvas,0,0);
      stream=surface.captureStream(0);
      if (!stream.getVideoTracks()[0].requestFrame) {
        stream.getTracks().forEach(t=>t.stop());
        stream=surface.captureStream(fps);
      }
      const track=stream.getVideoTracks()[0];
      if (audio) {
        context=new AudioContext({sampleRate:aac.sampleRate,sinkId:{type:'none'}});
        const dest=context.createMediaStreamDestination();
        source=context.createBufferSource();source.buffer=audio;source.connect(dest);
        stream.addTrack(dest.stream.getAudioTracks()[0]);
        await Promise.race([context.resume(),sleep(2000)]);
        if (context.state!=='running') throw Error('浏览器没有启动音频，请重新点按导出');
      }
      check();
      recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:bitrate,audioBitsPerSecond:aac.bitrate});
      recorder.onerror=e=>{failure=e.error||Error('MP4 录制失败')};
      // 冷启动硬件编码可能耗时数秒，先录制并丢弃一小段静止画面，再开始播放音轨。
      const stop=()=>new Promise(resolve=>{
        recorder.onstop=resolve;
        if (recorder.state==='inactive') resolve();else recorder.stop();
      });
      const capture=()=>{
        track.requestFrame?.();
        ctx.drawImage(canvas,0,0);
      };
      let ready=false;
      recorder.onstart=()=>{ready=true};
      recorder.start();
      const deadline=performance.now()+5000;
      while (!ready&&performance.now()<deadline) {
        check();
        if (failure) throw failure;
        capture();
        await sleep(40);
      }
      await stop();
      if (failure) throw failure;
      check();
      recorder.ondataavailable=e=>{if (e.data.size) parts.push(e.data)};
      recorder.start();
      const start=performance.now();
      source?.start();
      for (let i=0;i<count;i++) {
        check();
        if (i) await draw(i);
        capture();
        await sleep(Math.max(0,start+(i+1)*1000/fps-performance.now()));
        if (failure) throw failure;
      }
      check();
      await stop();
      check();
      if (failure) throw failure;
      if (!parts.length) throw Error('浏览器未能录制 MP4');
      return new Blob(parts,{type:'video/mp4'});
    } finally {
      if (recorder&&recorder.state!=='inactive') recorder.stop();
      stream?.getTracks().forEach(t=>t.stop());
      surface.width=0;
      if (context&&context.state!=='closed') await context.close().catch(()=>{});
    }
  }

  async function encode({canvas,fps=20,count,draw,audio=null,check=()=>{}}) {
    check();
    const {width:w,height:h}=canvas;
    if (!w||!h||w%2||h%2||!Number.isInteger(count)||count<1||!Number.isFinite(fps)||fps<=0)
      throw Error('MP4 需要偶数宽高、有效帧率和至少一帧画面');
    if (audio&&(audio.sampleRate!==aac.sampleRate||audio.numberOfChannels!==2))
      throw Error('MP4 音轨需要 48 kHz 双声道音频');
    const bitrate=Math.round(Math.min(16000000,Math.max(1800000,w*h*fps*.28)));
    const job={canvas,fps,count,draw,audio,check,bitrate};
    const config=await configuration(job);
    check();
    if (config) return render(job,config);
    const mime=recorderType(audio);
    if (mime) return record(job,mime);
    throw Error(audio?'此浏览器不支持带声音的 MP4，请关闭声音或使用新版 Chrome。'
      :'此浏览器不支持 MP4 导出，请改用新版 Chrome 或导出 GIF。');
  }
  window.CollageMP4={encode};
})();
