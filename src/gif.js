// GIF89a。首帧写整幅图，此后只保留上一帧原始像素和当前帧的工作缓冲区。
(() => {
  'use strict';
  const unchanged=65535;
  const order=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];

  // 在 5 位 RGB 直方图上沿三个轴试切，优先拆分能最大幅度降低加权色差的区域。
  function quantize(hist,keys,count,map) {
    const palette=new Uint8Array(768);
    const set=(i,n,r,g,b)=>{
      palette[i*3]=Math.round(r/n);
      palette[i*3+1]=Math.round(g/n);
      palette[i*3+2]=Math.round(b/n);
    };
    if (count<=255) {
      for (let i=0;i<count;i++) {
        const k=keys[i], j=k*4;
        set(i,hist[j],hist[j+1],hist[j+2],hist[j+3]);
        map[k]=i;
      }
      return palette;
    }
    const slices=new Float64Array(3*32*4);
    function box(from,to) {
      slices.fill(0);
      let n=0,r=0,g=0,b=0;
      for (let i=from;i<to;i++) {
        const key=keys[i], k=key*4;
        n+=hist[k]; r+=hist[k+1]; g+=hist[k+2]; b+=hist[k+3];
        for (let axis=0;axis<3;axis++) {
          const j=axis*128+((key>>>(axis*5))&31)*4;
          slices[j]+=hist[k]; slices[j+1]+=hist[k+1];
          slices[j+2]+=hist[k+2]; slices[j+3]+=hist[k+3];
        }
      }
      let gain=0,shift=0,cut=0;
      for (let axis=0;axis<3;axis++) {
        let m=0,x=0,y=0,z=0;
        for (let v=0;v<31;v++) {
          const j=axis*128+v*4;
          if (!slices[j]) continue;
          m+=slices[j]; x+=slices[j+1]; y+=slices[j+2]; z+=slices[j+3];
          if (m===n) break;
          const dr=x-r*m/n,dg=y-g*m/n,db=z-b*m/n;
          const score=(3*dr*dr+4*dg*dg+2*db*db)*n/(m*(n-m));
          if (score>gain) {gain=score;shift=axis*5;cut=v}
        }
      }
      return {from,to,n,r,g,b,gain,shift,cut};
    }
    const boxes=[box(0,count)];
    while (boxes.length<255) {
      let pick=0;
      for (let i=1;i<boxes.length;i++) if (boxes[i].gain>boxes[pick].gain) pick=i;
      const {from,to,shift,cut}=boxes[pick];
      let mid=from;
      for (let i=from;i<to;i++) {
        const k=keys[i];
        if (((k>>>shift)&31)<=cut) {keys[i]=keys[mid];keys[mid++]=k}
      }
      boxes[pick]=box(from,mid);
      boxes.push(box(mid,to));
    }
    boxes.forEach(({n,r,g,b},i)=>set(i,n,r,g,b));
    // 两个近邻之间按投影距离混色。抖动以画布坐标为准，移动的裁剪框不会使纹理跟着抖。
    for (let i=0;i<count;i++) {
      const k=keys[i],j=k*4,n=hist[j],r=hist[j+1]/n,g=hist[j+2]/n,b=hist[j+3]/n;
      let first=0,second=0,d1=Infinity,d2=Infinity;
      for (let t=0;t<765;t+=3) {
        const dr=r-palette[t],dg=g-palette[t+1],db=b-palette[t+2];
        const d=3*dr*dr+4*dg*dg+2*db*db;
        if (d<d1) {second=first;d2=d1;first=t;d1=d}
        else if (d<d2) {second=t;d2=d}
      }
      const x=palette[first]-palette[second],y=palette[first+1]-palette[second+1],z=palette[first+2]-palette[second+2];
      const gap=3*x*x+4*y*y+2*z*z;
      const mix=gap&&d1>24?Math.max(0,Math.round(8*(1+(d1-d2)/gap))):0;
      map[k]=(first/3)|((second/3)<<8)|(mix<<16);
    }
    return palette;
  }

  // LZW 码按低位在前打包，每个数据子块最多 255 字节。
  function compress(out,indices,depth,table) {
    const clear=1<<depth, end=clear+1;
    let next=end+1,width=depth+1,buffer=0,bits=0;
    out.byte(depth);
    const packet=new Uint8Array(255);
    let used=0;
    function flush() {
      out.byte(used);
      out.write(packet.subarray(0,used));
      used=0;
    }
    function emit(code) {
      buffer|=code<<bits;
      bits+=width;
      while (bits>=8) {
        packet[used++]=buffer&255;
        if (used===255) flush();
        buffer>>>=8;
        bits-=8;
      }
      if (next===(1<<width)&&width<12) width++;
    }
    table.fill(0);
    emit(clear);
    let prefix=indices[0];
    for (let i=1;i<indices.length;i++) {
      const c=indices[i],key=(prefix<<8)|c;
      let slot=Math.imul(key,0x9e3779b1)>>>18;
      while (table[slot]&&(table[slot]>>>12)!==key) slot=(slot+1)&16383;
      if (table[slot]) {prefix=table[slot]&4095;continue}
      emit(prefix);
      if (next<4096) table[slot]=(key<<12)|next++;
      else {emit(clear);table.fill(0);next=end+1;width=depth+1}
      prefix=c;
    }
    emit(prefix);emit(end);
    if (bits) packet[used++]=buffer;
    if (used) flush();
    out.byte(0);
  }

  class CollageGIF {
    constructor(width,height) {
      if (![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=65535)) throw Error('动图尺寸无效');
      this.width=width;this.height=height;
      this.hist=new Uint32Array(32768*4);
      this.map=new Uint32Array(32768);
      this.keys=new Uint16Array(32768);
      this.bins=new Uint16Array(width*height);
      this.indices=new Uint8Array(width*height);
      this.table=new Uint32Array(16384);
      this.chunks=[];
      this.chunk=new Uint8Array(65536);
      this.offset=0;
      this.remainder=0;
    }
    byte(value) {
      if (this.offset===this.chunk.length) {
        this.chunks.push(this.chunk);
        this.chunk=new Uint8Array(65536);
        this.offset=0;
      }
      this.chunk[this.offset++]=value;
    }
    word(value) {this.byte(value);this.byte(value>>>8)}
    write(data) {
      if (this.offset+data.length<=this.chunk.length) {
        this.chunk.set(data,this.offset);this.offset+=data.length;
      } else for (const b of data) this.byte(b);
    }
    add(ctx,delayMs=100,fullFrame=false) {
      if (this.blob) throw Error('动图已结束');
      const {width:w,height:h,hist,keys,map,bins,indices,previous}=this;
      const rgba=ctx.getImageData(0,0,w,h).data;
      const words=new Uint32Array(rgba.buffer,rgba.byteOffset,w*h);
      hist.fill(0);
      let left=w,top=h,right=-1,bottom=-1,count=0;
      for (let y=0,i=0;y<h;y++) {
        for (let x=0;x<w;x++,i++) {
          if (previous&&!fullFrame&&words[i]===previous[i]) {bins[i]=unchanged;continue}
          if (x<left) left=x;
          if (x>right) right=x;
          if (y<top) top=y;
          bottom=y;
          const j=i*4,a=rgba[j+3];
          let r=rgba[j],g=rgba[j+1],b=rgba[j+2];
          if (a!==255) {
            r=255-Math.round((255-r)*a/255);
            g=255-Math.round((255-g)*a/255);
            b=255-Math.round((255-b)*a/255);
          }
          const k=((r>>3)<<10)|((g>>3)<<5)|(b>>3),p=k*4;
          bins[i]=k;
          if (!hist[p]++) keys[count++]=k;
          hist[p+1]+=r;hist[p+2]+=g;hist[p+3]+=b;
        }
      }
      const colors=Math.min(255,count), depth=Math.max(2,Math.ceil(Math.log2(colors+1)));
      const palette=quantize(hist,keys,count,map).subarray(0,3<<depth);
      if (!previous) {
        this.write([71,73,70,56,57,97]); // GIF89a
        this.word(w);this.word(h);
        this.write([0xf0|(depth-1),0,0]);
        this.write(palette);
        this.write([0x21,0xff,11,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0]); // NETSCAPE2.0
      }
      // 百分之一秒的舍入余量留给下一帧，12 fps 等帧率不会随时间累积偏差。
      const exact=Math.max(1,Math.min(65535,Number(delayMs)/10||1))+this.remainder;
      const delay=Math.round(exact);
      this.remainder=exact-delay;
      this.write([0x21,0xf9,4,previous?5:4]);
      this.word(delay);
      this.write([colors,0,0x2c]);
      if (!count) left=right=top=bottom=0; // 重复帧保留原时长
      this.word(left);this.word(top);this.word(right-left+1);this.word(bottom-top+1);
      this.byte(previous?0x80|(depth-1):0);
      if (previous) this.write(palette);
      let pos=0;
      for (let y=top;y<=bottom;y++) {
        for (let x=left,i=y*w+left;x<=right;x++,i++) {
          const k=bins[i];
          if (k===unchanged) {indices[pos++]=colors;continue}
          const pair=map[k];
          indices[pos++]=order[(y&3)*4+(x&3)]<(pair>>>16)?pair>>>8:pair;
        }
      }
      compress(this,indices.subarray(0,pos),depth,this.table);
      this.previous=words;
    }
    finish() {
      if (this.blob) return this.blob;
      if (!this.previous) throw Error('动图中没有画面');
      this.byte(0x3b);
      this.chunks.push(this.chunk.subarray(0,this.offset));
      this.blob=new Blob(this.chunks,{type:'image/gif'});
      this.chunks=this.chunk=this.previous=this.hist=this.keys=this.map=this.bins=this.indices=this.table=null;
      return this.blob;
    }
  }
  window.CollageGIF=CollageGIF;
})();
