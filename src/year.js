// Geometric display numerals. Master units refer to a 245-unit cap height.
// The same outlines are used for the font picker, preview, and JPEG tiles.
(() => {
  'use strict';
  // Use a common height for every outline. The central line bisects the
  // gap between the last two digits, including at decade boundaries.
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
    // Preserving the winding of the original font keeps overlapping strokes solid.
    face.rule=face===round?'evenodd':'nonzero';
    for (const g of face.digits) {
      g.path=new Path2D(g.d);
      g.advance=g.w*H/g.h;
    }
  }
  const next=y=>String((Number(y)+1)%10000).padStart(4,'0');
  // The unchanging digits sit on one line. Stack only the digits that roll
  // over, including both final digits in 2029 / 2030 and all four in 1999 / 2000.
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
  function draw(ctx,opts,{w,h}) {
    if (!opts.visible||!opts.opacity) return;
    const {digits,width,height,rule}=composition(opts);
    // Font switches must not move the top or bottom of the mark. Preserve
    // condensed forms and constrain wide faces independently of cap height.
    const sy=Math.min(w/referenceWidth,h/height)*opts.size/100;
    const sx=sy*Math.min(1,referenceWidth/width);
    ctx.save();
    ctx.translate((w-width*sx)*opts.positionX/100,(h-height*sy)*opts.positionY/100);
    ctx.scale(sx,sy);
    ctx.globalAlpha=opts.opacity/100;
    for (const {g,x,y,edge} of digits) {
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(H/g.h,H/g.h);
      // Only opacity varies at the two outer edges. The pigment stays pure white.
      if (opts.feather && edge) {
        // Canvas samples gradients in the path's local coordinates. Each
        // outline has its own native height, even within a single font.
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
  }
  function specimen(face,year) {
    const {digits,width}=composition({typeface:face.id,year,crossYear:false});
    return '<svg aria-hidden="true" viewBox="-6 -8 '+(width+12)+' '+(H+16)+'" fill="currentColor" fill-rule="'+face.rule+'">'+
      digits.map(({g,x})=>'<path transform="translate('+x+' 0) scale('+H/g.h+')" d="'+g.d+'"/>').join('')+'</svg>';
  }
  window.YearMark={draw,specimen,faces,next};
})();
