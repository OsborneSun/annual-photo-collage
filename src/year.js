// 年份数字统一按 245 个单位的字高排版，字体选择器、预览和 JPG 分块绘制共用同一套轮廓。
(() => {
  'use strict';
  // 跨年时，主数字的水平中线平分上下两组尾数之间的空隙。
  const H=245, rowGap=17, step=H+rowGap, referenceWidth=800;
  const numeral=(w,d)=>({w,h:H,d});
  const round={
    id:'round',name:'几何粗体',label:'几何粗体',
    digits:[
      numeral(185,'M92 0C156 0 185 42 185 122.5S156 245 92 245C29 245 0 203 0 122.5S29 0 92 0Z M92 53C66 53 57 74 57 122.5S66 192 92 192C119 192 128 171 128 122.5S119 53 92 53Z'),
      numeral(110,'M0 51Q42 38 58 0H110V245H52V76Q31 90 0 95Z'),
      numeral(165,'M0 85C0 31 32 0 83 0C135 0 163 30 163 75C163 118 136 151 77 199H165V245H0V204C62 152 106 115 106 79C106 60 98 49 81 49C64 49 54 60 53 85Z'),
      numeral(174,'M4 78C5 30 39 0 89 0C138 0 169 27 169 68C169 95 152 111 134 118C160 125 174 145 174 173C174 216 139 245 88 245C34 245 1 216 0 164H56C57 185 67 196 87 196C106 196 116 187 116 168C116 148 101 141 78 141H64V96H80C101 96 111 88 111 72C111 58 102 49 87 49C69 49 60 59 59 78Z'),
      numeral(191,'M0 151L105 0H167V145H191V194H167V245H111V194H0Z M55 145H114V59Z'),
      numeral(172,'M8 0H159V49H57V95Q72 82 99 82C143 82 172 113 172 162C172 213 139 245 86 245C36 245 2 218 0 172H56Q60 196 86 196C106 196 116 184 116 163C116 141 104 130 85 130Q65 130 56 147H4Z'),
      numeral(175,'M166 69H112Q108 46 86 46C64 46 51 65 50 108C62 91 80 84 102 84C145 84 175 115 175 162C175 211 140 245 87 245C28 245 0 207 0 125C0 43 26 0 87 0C135 0 162 27 166 69Z M87 128C67 128 54 141 54 162S67 196 87 196C107 196 121 183 121 162S107 128 87 128Z'),
      numeral(162,'M0 0H162V42L70 245H9L105 50H0Z'),
      numeral(180,'M41 118Q8 101 8 65C8 25 42 0 90 0C138 0 172 25 172 65Q172 101 139 118Q180 135 180 174C180 218 143 245 90 245C37 245 0 218 0 174Q0 135 41 118Z M90 45C72 45 62 55 62 71S72 97 90 97C108 97 118 87 118 71S108 45 90 45Z M90 140C69 140 56 151 56 170S69 200 90 200C111 200 124 189 124 170S111 140 90 140Z'),
      numeral(175,'M9 176H63Q67 199 89 199C111 199 124 180 125 137C113 154 95 161 73 161C30 161 0 130 0 83C0 34 35 0 88 0C147 0 175 38 175 120C175 202 149 245 88 245C40 245 13 218 9 176Z M88 117C108 117 121 104 121 83S108 49 88 49C68 49 54 62 54 83S68 117 88 117Z')
    ]
  };
  const faces=[round,...JSON.parse(document.getElementById('serifs').textContent)];
  for (const face of faces) {
    // 保留导入字体原有的轮廓绕向，避免交叠的笔画出现空洞。
    face.rule=face===round?'evenodd':'nonzero';
    for (const g of face.digits) {
      g.path=new Path2D(g.d);
      g.advance=g.w*H/g.h;
    }
  }
  const next=y=>String((Number(y)+1)%10000).padStart(4,'0');
  // 跨年时共用开头相同的数字，从首个变化的位置开始分上下两排。
  // 例如 2029 到 2030 共用「20」，而 1999 到 2000 需要将四位数字全部分排。
  function composition(opts) {
    const face=faces.find(f=>f.id===opts.typeface)||round;
    const upcoming=next(opts.year);
    const split=opts.crossYear?[...opts.year].findIndex((d,i)=>d!==upcoming[i]):4;
    const digits=[];
    const stack=split<4;
    const gap=face===round?27:22;
    const measure=(str,y,edge)=>{
      let x=0;
      const items=[];
      for (const c of str) {
        const g=face.digits[+c];
        items.push({g,x,y,edge});
        x+=g.advance+gap;
      }
      return {items,width:items.length?x-gap:0};
    };
    const prefix=measure(opts.year.slice(0,split),stack?step/2:0,0);
    digits.push(...prefix.items);
    let width=prefix.width;
    if (stack) {
      const outgoing=measure(opts.year.slice(split),0,-1);
      const incoming=measure(upcoming.slice(split),step,1);
      const start=width+(split?gap+26:0);
      const column=Math.max(outgoing.width,incoming.width);
      for (const part of [outgoing,incoming]) {
        const inset=(column-part.width)/2;
        digits.push(...part.items.map(d=>({...d,x:start+inset+d.x})));
      }
      width=start+column;
    }
    return {digits,width,height:stack?H+step:H,rule:face.rule};
  }
  // 自定义标题用本机字体。统一在固定字号下量出墨迹边界，预览和分块导出只改变绘制比例。
  const textFaces=[
    {id:'serif',label:'衬线',tracking:.05,font:px=>'700 '+px+'px "Noto Serif SC","Source Han Serif SC","Noto Serif CJK SC","Times New Roman","Songti SC",STZhongsong,SimSun,serif'},
    {id:'sans',label:'黑体',font:px=>'800 '+px+'px "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'},
    {id:'song',label:'宋体',font:px=>'700 '+px+'px Georgia,"Songti SC",SimSun,"Noto Serif CJK SC",serif'},
    {id:'kai',label:'楷体',font:px=>'600 '+px+'px KaiTi,STKaiti,"Kaiti SC","FangSong",cursive'}
  ];
  function drawText(ctx,opts,w,h) {
    const text=(opts.customText??opts.year).trim();
    if (!text) return [];
    ctx.save();
    const em=160, stride=em*1.22;
    const face=textFaces.find(f=>f.id===opts.textFont)||textFaces[0];
    const normalFont=face.font(em), emojiFont='normal '+(em*.88)+'px '+TitleEmoji.family;
    const setFont=emoji=>{
      ctx.font=emoji?emojiFont:normalFont;
      // 表情单独使用常规字重和零字距，连字不受标题字体的粗细与字距影响。
      if ('letterSpacing' in ctx) ctx.letterSpacing=emoji?'0px':(face.tracking||0)*em+'px';
    };
    ctx.textAlign='left';
    ctx.textBaseline='alphabetic';
    ctx.fillStyle='#fff';
    ctx.globalAlpha=opts.opacity/100;
    let width=0,top=Infinity,bottom=-Infinity;
    const lines=[];
    text.split(/\r\n?|\n/).forEach((line,i)=>{
      if (!line.trim()) return;
      let pen=0,minX=Infinity,maxX=-Infinity;
      const parts=TitleEmoji.runs(line);
      for (const part of parts) {
        setFont(part.emoji);
        const m=ctx.measureText(part.text);
        const asc=m.actualBoundingBoxAscent, desc=m.actualBoundingBoxDescent;
        part.x=pen;
        // 表情以自身的可见中心对齐汉字，避免不同系统字库的基线偏移。
        part.y=i*stride+(part.emoji?(asc-desc)/2-em*.38:0);
        minX=Math.min(minX,pen-m.actualBoundingBoxLeft);
        maxX=Math.max(maxX,pen+m.actualBoundingBoxRight);
        top=Math.min(top,part.y-asc);
        bottom=Math.max(bottom,part.y+desc);
        pen+=m.width;
      }
      const len=maxX-minX;
      width=Math.max(width,len);
      lines.push({parts,minX,len});
    });
    // 每行独立居中，整组等比缩小。为贴边时的抗锯齿留出少量空间。
    const pad=Math.min(w,h)*.008, height=bottom-top;
    const k=Math.min((w-2*pad)/Math.max(width,em*2.65),(h-2*pad)/Math.max(height,1))*opts.size/100;
    const x0=pad+(w-2*pad-width*k)*opts.positionX/100;
    const y0=pad+(h-2*pad-height*k)*opts.positionY/100;
    ctx.translate(x0,y0);
    ctx.scale(k,k);
    for (const {parts,minX,len} of lines) {
      for (const part of parts) {
        setFont(part.emoji);
        ctx.fillText(part.text,(width-len)/2+part.x-minX,part.y-top);
      }
    }
    ctx.restore();
    // 一整段标题都是编辑区，点到两行之间也能继续编辑。
    return [{x:x0,y:y0,w:width*k,h:height*k}];
  }
  function draw(ctx,opts,{w,h}) {
    if (!opts.visible||!opts.opacity) return [];
    if (opts.customMode) return drawText(ctx,opts,w,h);
    const {digits,width,height,rule}=composition(opts);
    // 先按画布确定统一字高。窄体保留原比例，过宽的字体仅横向收窄，切换时上下边界不变。
    const sy=Math.min(w/referenceWidth,h/height)*opts.size/100;
    const sx=sy*Math.min(1,referenceWidth/width);
    ctx.save();
    const x0=(w-width*sx)*opts.positionX/100,y0=(h-height*sy)*opts.positionY/100;
    ctx.translate(x0,y0);
    ctx.scale(sx,sy);
    ctx.globalAlpha=opts.opacity/100;
    for (const {g,x,y,edge} of digits) {
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(H/g.h,H/g.h);
      // 白色保持不变，只在上排顶部和下排底部减小不透明度。
      if (opts.feather && edge) {
        // 同款字体的各个数字也可能有不同的原始高度。用各自的局部坐标计算渐变，
        // 让上、下两排从外缘向内的淡出范围都占字高的 38%。
        const span=g.h*.38;
        const white=ctx.createLinearGradient(0,edge<0?0:g.h,0,edge<0?span:g.h-span);
        white.addColorStop(0,'rgba(255,255,255,0)');
        white.addColorStop(.25,'rgba(255,255,255,.28)');
        white.addColorStop(.60,'rgba(255,255,255,.78)');
        white.addColorStop(1,'#fff');
        ctx.fillStyle=white;
      } else ctx.fillStyle='#fff';
      ctx.fill(g.path,rule);
      ctx.restore();
    }
    ctx.restore();
    // 分开记录各个数字，跨年尾数上下的空白处仍可点选背后的照片。
    return digits.map(({g,x,y})=>({x:x0+(x-14)*sx,y:y0+(y-rowGap/2)*sy,w:(g.advance+28)*sx,h:step*sy}));
  }
  function specimen(face,year) {
    const {digits,width}=composition({typeface:face.id,year,crossYear:false});
    return '<svg aria-hidden="true" viewBox="-6 -8 '+(width+12)+' '+(H+16)+'" fill="currentColor" fill-rule="'+face.rule+'">'+
      digits.map(({g,x})=>'<path transform="translate('+x+' 0) scale('+H/g.h+')" d="'+g.d+'"/>').join('')+'</svg>';
  }
  window.YearMark={draw,specimen,faces,next,textFaces};
})();
