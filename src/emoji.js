// 设备有 Apple Color Emoji 时优先使用。彩色备用字库随网页一起打包，断网仍可用。
(() => {
  'use strict';
  const family='"Apple Color Emoji","Collage Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif';
  document.documentElement.style.setProperty('--emoji-font',family);
  async function loadFont() {
    if (!window.FontFace || !document.fonts) return;
    const data=document.getElementById('emojiFont').textContent.trim();
    const face=new FontFace('Collage Emoji','url(data:font/woff2;base64,'+data+') format("woff2")');
    await face.load();
    document.fonts.add(face);
    // 有些引擎能读入字体，却无法着色 COLRv1。此时交回系统字体绘制。
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=48;
    const ctx=canvas.getContext('2d');
    ctx.font='32px "Collage Emoji"';
    ctx.fillText('😊',2,36);
    const pixels=ctx.getImageData(0,0,48,48).data;
    for (let i=0;i<pixels.length;i+=4) {
      if (pixels[i+3]>128 && pixels[i]-pixels[i+2]>50) return;
    }
    document.fonts.delete(face);
  }
  const ready=loadFont().catch(()=>{}); // 旧浏览器保留系统字体。

  // 按字素分段，避免把肤色、国旗、键帽和零宽连接符组合拆成多个图标。
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  const cluster=/\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?|./gsu;
  function* graphemes(text) {
    if (segmenter) {
      for (const item of segmenter.segment(text)) yield item.segment;
    } else yield* text.match(cluster)||[];
  }
  function runs(line) {
    const parts=[];
    let plain='';
    for (const c of graphemes(line)) {
      if (c.includes('\uFE0E') || !/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u20E3]/u.test(c)
          || /^[©®™]$/u.test(c)) {
        plain+=c;
        continue;
      }
      if (plain) parts.push({text:plain,emoji:false});
      plain='';
      parts.push({text:c,emoji:true});
    }
    if (plain) parts.push({text:plain,emoji:false});
    return parts;
  }
  function shortLabel(text) {
    let name='',count=0;
    for (const c of graphemes(text.trim().replace(/\s+/g,' '))) {
      if (count++===24 || name.length+c.length>48) break;
      name+=c;
    }
    return name;
  }
  window.TitleEmoji={family,ready,runs,shortLabel};
})();
