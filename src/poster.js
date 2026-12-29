// 预览与导出共用绘制逻辑。排版时用短边为 1080 的逻辑画布，绘制时再映射到目标像素。
(() => {
  'use strict';
  const clamp = (n,a,b) => Math.min(b,Math.max(a,n));
  const defaults = Object.freeze({
    ratio:'2:3', pattern:'natural', seed:0, gap:0, paperColor:'#ffffff',
    visible:true, year:'2026', crossYear:true, feather:true, typeface:'editorial',
    customMode:false, customText:null, textFont:'serif',
    size:75, opacity:94, positionX:50, positionY:50
  });
  const crop = () => ({zoom:1, u:.5, v:.5, rotation:0,contain:false});
  const dims = (ratio, longSide) => {
    const [w,h] = ratio.split(':').map(Number);
    const unit = longSide ? longSide / Math.max(w,h) : 1080 / Math.min(w,h);
    return {w:Math.round(w*unit),h:Math.round(h*unit)};
  };
  function boxes(state, previous) {
    const {photos,opts,slots} = state;
    if (slots && slots.length === photos.length) return slots;
    const {w,h} = dims(opts.ratio);
    return MosaicLayout.arrange(photos.map(p => p.rotation % 2 ? {w:p.h,h:p.w} : p), w, h,
      {mode:opts.pattern,gap:opts.gap,seed:opts.seed,previous});
  }
  // 先对两端坐标取整，再相减得到宽高，让相邻矩形共用同一条像素边界。
  function project(r,base,output) {
    const sx = output.w/base.w, sy = output.h/base.h;
    const x = Math.round(r.x*sx), y = Math.round(r.y*sy);
    return {x,y,w:Math.round((r.x+r.w)*sx)-x,h:Math.round((r.y+r.h)*sy)-y};
  }
  // 从内嵌示例图裁出各张缩略图。遇到原图中的年份时，取样范围避开已有字形，
  // 让编辑器能独立更换年份和字体。
  async function samples() {
    const sheet = new Image();
    sheet.src = document.querySelector('#imageSource').content.querySelector('img').src;
    await sheet.decode();
    const slots = [], photos = [];
    const add = (x,y,w,h,sx=x,sy=y,sw=w,sh=h) => {
      slots.push({x,y,w,h});
      const thumb = document.createElement('canvas');
      thumb.width = sw-4; thumb.height = sh-4;
      thumb.getContext('2d').drawImage(sheet,sx+2,sy+2,sw-4,sh-4,0,0,sw-4,sh-4);
      photos.push({...crop(),sample:true,name:'风景 '+(photos.length+1),w,h,thumb});
    };
    function row(y,end,xs) {
      xs.slice(0,-1).forEach((x,i) => add(x,y,xs[i+1]-x,end-y));
    }
    row(0,140,[0,92,299,509,601,873,1080]);
    row(140,283,[0,213,442,655,868,1080]);
    row(283,460,[0,277,538,819,1080]);
    row(460,582,[0,335,530,716,898,1080]);
    add(0,582,293,168,0,582,293,107);
    add(293,582,252,168,293,582,252,107);
    add(545,582,165,168,545,582,165,107);
    add(710,582,122,84);
    add(832,582,248,168,832,582,248,107);
    add(710,666,122,84,747,666,74,84);
    add(0,750,210,142,0,750,91,142);
    add(210,750,292,142,260,750,75,142);
    add(502,750,163,142,503,750,75,142);
    add(665,750,157,142,746,750,76,142);
    // 从绿色湖面取样，避开白色数字后的雪地。
    add(822,750,258,142,869,834,74,51);
    add(0,892,105,70,0,892,91,70);
    add(105,892,209,141,105,932,209,101);
    add(314,892,205,141,314,932,205,101);
    add(519,892,258,141,519,932,258,101);
    add(777,892,92,141,777,932,92,101);
    add(869,892,211,141,869,932,211,101);
    add(0,962,105,71);
    row(1033,1172,[0,206,411,657,823,1080]);
    row(1172,1319,[0,222,436,532,624,863,1080]);
    row(1319,1487,[0,294,391,498,720,831,1080]);
    row(1487,1620,[0,197,397,593,797,993,1080]);
    return {photos,slots};
  }
  // 先确定旋转后的宽高，再计算完整显示或铺满所需的缩放。
  // u、v 是水平和垂直偏移占可移动距离的比例，换用高清原图时仍保留相同取景。
  function fit(photo,r,source=photo.thumb) {
    const odd = photo.rotation % 2;
    const sw=source.videoWidth || source.displayWidth || source.width;
    const sh=source.videoHeight || source.displayHeight || source.height;
    const w = odd ? sh : sw;
    const h = odd ? sw : sh;
    const k = photo.contain ? Math.min(r.w/w,r.h/h) : Math.max(r.w/w,r.h/h)*photo.zoom;
    const dw=w*k, dh=h*k;
    return {dw,dh, dx:(r.w-dw)*photo.u, dy:(r.h-dh)*photo.v};
  }
  function paintCell(ctx,photo,r,source=photo.thumb) {
    if (!r.w || !r.h) return;
    const {dw,dh,dx,dy} = fit(photo,r,source);
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x,r.y,r.w,r.h); ctx.clip();
    ctx.translate(r.x+dx+dw/2,r.y+dy+dh/2);
    ctx.rotate(photo.rotation*Math.PI/2);
    if (photo.rotation % 2) ctx.drawImage(source,-dh/2,-dw/2,dh,dw);
    else ctx.drawImage(source,-dw/2,-dh/2,dw,dh);
    ctx.restore();
  }
  const year=YearMark.draw;
  function setup(ctx,state,size) {
    ctx.fillStyle=state.opts.paperColor;
    ctx.fillRect(0,0,size.w,size.h);
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='high';
  }
  function paint(canvas,state,size,slots=boxes(state),previews=null) {
    if (canvas.width!==size.w) canvas.width=size.w;
    if (canvas.height!==size.h) canvas.height=size.h;
    const ctx=canvas.getContext('2d');
    setup(ctx,state,size);
    const base=dims(state.opts.ratio);
    state.photos.forEach((photo,i)=>paintCell(ctx,photo,project(slots[i],base,size),previews?.get(photo.thumb)));
    return state.photos.length ? year(ctx,state.opts,size) : [];
  }
  async function jpeg(state,size,progress,cancel) {
    // 先固定字库，避免 6K 分带导出过程中途切换表情字形。
    if (state.opts.customMode) await TitleEmoji.ready;
    const base=dims(state.opts.ratio);
    const cells=boxes(state).map(r=>project(r,base,size));
    // 分带导出时，同一张照片可能跨越多个区域。按解码后的像素数控制缓存，
    // 绘完照片所在的最后一个区域即可释放，减少大图同时驻留的数量。
    const cache=new Map();
    let used=0,done=0,highest=0;
    const budget=window.navigator.maxTouchPoints>1?5000000:13500000;
    const clear=key=>{
      const src=cache.get(key);
      if (!src) return;
      used-=src.width*src.height;
      if (src.close) src.close(); else src.width=0;
      cache.delete(key);
    };
    function report(v) {
      if (cancel()) throw new Error('cancel');
      highest=Math.min(1,Math.max(v,highest)); progress(highest);
    }
    const draw=async (ctx,region)=>{
      setup(ctx,state,size);
      for (let i=0;i<cells.length;i++) {
        const r=cells[i];
        if (r.x>=region.x+region.w || r.x+r.w<=region.x || r.y>=region.y+region.h || r.y+r.h<=region.y) continue;
        if (cancel()) throw new Error('cancel');
        const p=state.photos[i];
        let src=p.thumb;
        if (!p.sample) {
          const {dw,dh}=fit(p,r);
          const maxSide=Math.ceil(Math.max(dw,dh)*1.1);
          if (maxSide>Math.max(src.width,src.height)) {
            if (!cache.has(i)) {
              let decoded;
              try { decoded=await PhotoMedia.load(p,maxSide); }
              catch (err) { throw new Error('第 '+(i+1)+' 张照片读取失败。'+err.message); }
              used+=decoded.width*decoded.height;
              while (used>budget && cache.size) clear(cache.keys().next().value);
              cache.set(i,decoded);
            }
            src=cache.get(i);
          }
        }
        paintCell(ctx,p,r,src);
        if (region.y+region.h>=r.y+r.h && region.x+region.w>=r.x+r.w) {
          clear(i);
          done++;
          if (region.h===size.h) report(.94*done/cells.length);
        }
      }
      if (state.photos.length) year(ctx,state.opts,size);
    };
    try { return await PosterJPEG.encode(size.w,size.h,draw,report); }
    finally { for (const k of cache.keys()) clear(k); }
  }
  window.Poster={defaults,crop,dims,boxes,project,samples,fit,paintCell,paint,jpeg,clamp};
})();
