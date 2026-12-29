// 编辑器负责照片库、交互和撤销记录。排版、绘制和文件解码分别交给独立模块。
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const all=(selector,root=document)=>[...root.querySelectorAll(selector)];
  const {defaults,dims,crop,clamp}=Poster;
  const ratios=['16:9','9:16','2:3','3:2','4:3','3:4'];
  const mobile=matchMedia('(max-width:900px)');
  const icon=name=>'<svg class="i" aria-hidden="true"><use href="#i-'+name+'"></use></svg>';
  all('[data-i]').forEach(node=>node.outerHTML=icon(node.dataset.i));
  all('button[title]').forEach(node=>{if (!node.textContent.trim()) node.setAttribute('aria-label',node.title)});
  $('ratios').innerHTML=ratios.map(r=>{
    const [w,h]=r.split(':').map(Number), factor=(w>h?29:24)/Math.max(w,h);
    return '<button data-ratio="'+r+'"><span class="shape"><span style="width:'+Math.round(w*factor)+'px;height:'+Math.round(h*factor)+'px"></span></span><span>'+r+'</span></button>';
  }).join('');
  const fontButtons=YearMark.faces.map(face=>{
    const b=document.createElement('button');
    b.dataset.face=face.id;
    b.setAttribute('aria-label',face.label);
    b.title=face.name;
    const label=document.createElement('span');
    label.textContent=face.label;
    b.appendChild(label);
    $('typeface').appendChild(b);
    return b;
  });
  const textButtons=YearMark.textFaces.map(face=>{
    const b=document.createElement('button');
    b.textContent=face.label;
    b.style.font=face.font(17);
    b.dataset.textFont=face.id;
    b.onclick=()=>{if (s.opts.textFont!==face.id) options({textFont:face.id})};
    $('textFonts').appendChild(b);
    return b;
  });
  const titleInput=$('customText');
  let titleAreas=[],typing=false;
  let sample, s={photos:[],opts:{...defaults},slots:[],sample:false,name:'我的年度回忆'};
  const previews=new Map();
  let loadingPreviews=false;
  let past=[],future=[],active=-1,manual=false,zoom=100,frame=0,busy=false,stopped=false;
  let toastTimer,editStart=null,replaceIndex=-1,res=4,savedURL='';
  const pressed=(btn,bool)=>btn.setAttribute('aria-pressed',String(bool));
  const hide=(id,bool)=>$(id).hidden=Boolean(bool);
  function notice(text,ms=2900) {
    clearTimeout(toastTimer);
    $('notice').textContent=text; hide('notice',false);
    toastTimer=setTimeout(()=>hide('notice',true),ms);
  }
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  function historyButtons() {
    $('undo').disabled=!past.length;
    $('redo').disabled=!future.length;
  }
  function remember(old) {
    if (old===s) return;
    past.push(old);
    future=[];
    // 多次替换整组照片时，历史记录仍会持有旧图。按缩略图去重后限制总量和撤销步数。
    const ids=new Set(s.photos.map(p=>p.thumb));
    for (let i=past.length-1;i>=0;i--) {
      for (const p of past[i].photos) if (!p.sample) ids.add(p.thumb);
      if (ids.size>170 || past.length-i>40) {past.splice(0,i+1);break}
    }
    historyButtons();
  }
  function relayout(state) {
    const slots=Poster.boxes({...state,slots:null});
    return {...state,slots};
  }
  // 只在版面需要重算时传入 layout=true。调整年份等操作应保留手动修改过的格子。
  function change(patch,layout=false) {
    typing=false;
    const previous=s;
    s={...s,...patch};
    if (layout) s=relayout(s);
    remember(previous);
    if (s.photos!==previous.photos) library();
    sync(); repaint();
  }
  function options(patch,layout=false) {
    change({opts:{...s.opts,...patch}},layout);
  }
  function restore(from,to) {
    if (!from.length || busy) return;
    editStart=null;active=-1;typing=false;
    to.push(s);s=from.pop();zoom=100;
    library();sync();repaint();
  }
  $('undo').onclick=()=>restore(past,future);
  $('redo').onclick=()=>restore(future,past);
  function styleRange(id,value,unit='%') {
    const input=$(id);
    input.value=value;
    input.style.setProperty('--pct',(value-input.min)/(input.max-input.min)*100+'%');
    input.nextElementSibling.textContent=value+unit;
  }
  const ranges=['gap','size','opacity','positionY','positionX'];
  const colors=['paperColor'];
  function sync() {
    const o=s.opts, n=s.photos.length;
    $('projectName').textContent=s.name;
    document.title=s.name==='我的年度回忆'?'年度照片拼图':'年度照片拼图 · '+s.name;
    $('count').textContent=n;
    $('libTitle').textContent=s.sample?'示例照片':n?'我的照片':'暂无照片';
    all('.upload').forEach(b=>b.title=(s.sample?'添加后自动替换示例。':'')+'可选择普通照片、实况照片、动图和短视频。');
    hide('libEmpty',n);hide('blank',n);hide('gapColor',!o.gap&&!s.photos.some(p=>p.contain));
    $('gapColor').firstElementChild.textContent=o.gap?'间距颜色':'背景颜色';
    $('shuffle').disabled=n<2;
    $('clear').disabled=$('preview').disabled=$('export').disabled=!n;
    all('[data-ratio]').forEach(b=>pressed(b,b.dataset.ratio===o.ratio));
    all('[data-pattern]').forEach(b=>pressed(b,b.dataset.pattern===o.pattern));
    for (const key of ranges) styleRange(key,o[key],key==='gap'?'':'%');
    for (const key of colors) {
      const input=$(key);
      input.value=o[key];
      input.previousElementSibling.textContent=o[key].toUpperCase();
      input.parentElement.firstElementChild.style.backgroundColor=o[key];
    }
    $('visibility').setAttribute('aria-checked',String(o.visible));
    hide('yearOptions',!o.visible);
    hide('yearFields',o.customMode);hide('yearFonts',o.customMode);
    hide('textFields',!o.customMode);
    pressed($('customMode'),o.customMode);
    const title=o.customText??o.year;
    if (titleInput.value!==title) titleInput.value=title;
    textButtons.forEach(b=>pressed(b,b.dataset.textFont===o.textFont));
    $('year').value=o.year;
    $('nextYear').textContent=o.crossYear?'→ '+YearMark.next(o.year):'';
    pressed($('crossYear'),!o.customMode&&o.crossYear);
    pressed($('singleYear'),!o.customMode&&!o.crossYear);
    hide('featherRow',!o.crossYear);$('feather').checked=o.feather;
    fontButtons.forEach((btn,i)=>{
      pressed(btn,btn.dataset.face===o.typeface);
      if (btn.dataset.year===o.year) return;
      btn.dataset.year=o.year;
      btn.querySelector('svg')?.remove();
      btn.insertAdjacentHTML('afterbegin',YearMark.specimen(YearMark.faces[i],o.year));
    });
    $('scale').textContent=zoom+'%';
    $('zoomOut').disabled=zoom<=40;
    $('zoomIn').disabled=zoom>=300;
    document.body.classList.toggle('manual',manual);
    pressed($('manual'),manual);pressed($('automatic'),!manual);
    hide('zoomBar',manual);hide('manualBar',!manual);
    historyButtons();highlight();
  }
  function library() {
    const fragment=document.createDocumentFragment();
    s.photos.forEach((p,i)=>{
      const button=document.createElement('button');
      button.className='thumb';button.dataset.index=i;
      button.title=(i+1)+' · '+p.name;
      button.setAttribute('aria-label','编辑第 '+(i+1)+' 张照片');
      button.draggable=true;
      p.thumb.style.transform='rotate('+(p.rotation*90)+'deg)';
      button.appendChild(p.thumb);
      if (p.motion) {
        const tag=document.createElement('em');tag.textContent=p.motion.kind==='image'?'动图':p.video?'视频':'实况';button.appendChild(tag);
      }
      fragment.appendChild(button);
    });
    $('thumbs').replaceChildren(fragment);
    improvePreview();
  }
  // 照片较少时按需提高预览清晰度。超过 10 张就释放大预览，只保留文件和缩略图。
  async function improvePreview() {
    if (loadingPreviews) return;
    loadingPreviews=true;
    try {
      const skipped=new Set();
      while (true) {
        const limit=Math.min(1800,Math.floor(1950/Math.sqrt(s.photos.length||1)));
        const visible=s.photos.length<=10 ? s.photos.filter(p=>!p.sample&&Math.max(p.w,p.h)>440) : [];
        const ids=new Set(visible.map(p=>p.thumb));
        for (const [key,img] of previews) if (!ids.has(key)||Math.max(img.width,img.height)>limit*1.4) {
          previews.delete(key);img.width=0;
        }
        const next=visible.find(p=>{
          if (skipped.has(p.thumb)) return false;
          const cur=previews.get(p.thumb);
          return !cur||Math.max(cur.width,cur.height)<Math.min(limit,Math.max(p.w,p.h))*.83;
        });
        if (!next) break;
        skipped.add(next.thumb);
        try {
          const src=await PhotoMedia.load(next,limit);
          const prev=previews.get(next.thumb);
          if (prev) prev.width=0;
          previews.set(next.thumb,src);repaint();
          if ($('cropDialog').open) drawCrop();
          if ($('previewDialog').open) fullView();
        } catch (_) { /* 原图暂时无法读取时，继续显示缩略图。 */ }
      }
    } finally {loadingPreviews=false}
  }
  function repaint() {
    if (frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      const stage=$('stage'),style=getComputedStyle(stage);
      const inner=(a,b)=>parseFloat(style[a])+parseFloat(style[b]);
      const w=stage.clientWidth-inner('paddingLeft','paddingRight');
      const h=stage.clientHeight-inner('paddingTop','paddingBottom');
      if (w<=1 || h<=1) return;
      const base=dims(s.opts.ratio);
      const k=Math.min(w/base.w,h/base.h)*zoom/100;
      $('board').style.width=base.w*k+'px';
      $('board').style.height=base.h*k+'px';
      const long=Math.min(3000,Math.max(1,Math.ceil(Math.max(base.w,base.h)*k*Math.max(1.65,devicePixelRatio))));
      titleAreas=Poster.paint($('poster'),s,dims(s.opts.ratio,long),s.slots,previews);
      highlight();
    });
  }
  new ResizeObserver(repaint).observe($('stage'));
  function mark(id,index) {
    const r=s.slots[index]; hide(id,!r);
    if (!r) return;
    const {w,h}=dims(s.opts.ratio);
    Object.assign($(id).style,{left:100*r.x/w+'%',top:100*r.y/h+'%',width:100*r.w/w+'%',height:100*r.h/h+'%'});
  }
  function highlight() {
    const picked=manual && !!s.photos[active];
    hide('picked',!picked);hide('manualHint',picked);
    $('manualHint').textContent=s.photos.length>1?'拖动照片换位，点按后可调边框或裁剪':'点按照片可调整取景';
    mark('focusBox',picked?active:-1);
    all('.thumb').forEach((b,i)=>b.classList.toggle('selected',picked&&active===i));
    $('handles').replaceChildren();
    if (picked) handles();
  }
  function setZoom(z) {
    zoom=clamp(z,40,300);sync();repaint();
    requestAnimationFrame(()=>{
      const stage=$('stage');
      stage.scrollTop=(stage.scrollHeight-stage.clientHeight)/2;
      stage.scrollLeft=(stage.scrollWidth-stage.clientWidth)/2;
    });
  }
  $('zoomIn').onclick=()=>setZoom(zoom+20);
  $('zoomOut').onclick=()=>setZoom(zoom-20);
  $('scale').onclick=$('fit').onclick=()=>setZoom(100);
  function mode(on) {
    manual=on;active=-1;
    if (manual) zoom=100;
    sync();repaint();
  }
  $('manual').onclick=()=>mode(true);
  $('automatic').onclick=()=>{
    const wasManual=manual;
    mode(false);
    if (wasManual && s.photos.length>1) change({},true);
    else if (!wasManual && s.photos.length>1) options({seed:s.opts.seed+1},true);
  };
  // 「换一版」只提交排版种子和新矩形，沿用原照片数组及每张照片的取景参数。
  $('shuffle').onclick=()=>{
    const opts={...s.opts,seed:s.opts.seed+1};
    const slots=Poster.boxes({photos:s.photos,opts},s.slots);
    change({opts,slots});
  };
  all('[data-ratio]').forEach(b=>b.onclick=()=>{
    const ratio=b.dataset.ratio;
    if (s.opts.ratio===ratio) return;
    zoom=100;options({ratio},true);
  });
  all('[data-pattern]').forEach(b=>b.onclick=()=>{
    if (b.dataset.pattern!==s.opts.pattern) options({pattern:b.dataset.pattern},true);
  });
  $('visibility').onclick=()=>options({visible:!s.opts.visible});
  $('crossYear').onclick=()=>{if (s.opts.customMode||!s.opts.crossYear) options({customMode:false,crossYear:true})};
  $('singleYear').onclick=()=>{if (s.opts.customMode||s.opts.crossYear) options({customMode:false,crossYear:false})};
  function editTitle() {
    if (mobile.matches) sheet('yearPanel');
    if (!s.opts.customMode) options({customMode:true,customText:s.opts.customText??s.opts.year});
    titleInput.focus({preventScroll:true});
    titleInput.select();
    titleInput.scrollIntoView({block:'nearest'});
  }
  $('customMode').onclick=editTitle;
  initEmojiPicker(titleInput,symbol=>{
    const start=titleInput.selectionStart,end=titleInput.selectionEnd;
    titleInput.focus({preventScroll:true});
    titleInput.setRangeText(symbol,start,end,'end');
    typing=false;
    titleInput.dispatchEvent(new Event('input',{bubbles:true}));
    typing=false;
  });
  TitleEmoji.ready.then(()=>{
    if (!s.opts.customMode) return;
    repaint();
    if ($('previewDialog').open) fullView();
    if ($('exportDialog').open) Poster.paint($('miniature'),s,dims(s.opts.ratio,200));
  });
  // 连续输入合并为一次撤销。只重绘画布，避免覆盖输入法组合文字或改变光标位置。
  titleInput.oninput=()=>{
    if (titleInput.value===s.opts.customText) return;
    const previous=s;
    s={...s,opts:{...s.opts,customText:titleInput.value}};
    if (!typing) remember(previous);
    typing=true;
    repaint();
  };
  titleInput.onblur=()=>{typing=false};
  titleInput.onkeydown=e=>{
    if (e.isComposing) return;
    if (e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))) {
      e.preventDefault();titleInput.blur();
      if (mobile.matches) sheet();
    }
  };
  $('feather').onchange=e=>options({feather:e.target.checked});
  fontButtons.forEach(b=>b.onclick=()=>{
    if (b.dataset.face!==s.opts.typeface) options({typeface:b.dataset.face});
  });
  $('year').oninput=e=>{
    const y=e.target.value=e.target.value.replace(/[^0-9]/g,'').slice(0,4);
    if (y.length===4 && y!==s.opts.year) options({year:y});
  };
  $('year').onfocus=e=>e.target.select();
  $('year').onblur=e=>e.target.value=s.opts.year;
  $('year').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
  const stepYear=d=>options({year:String((+s.opts.year+10000+d)%10000).padStart(4,'0')});
  $('yearUp').onclick=()=>stepYear(1);
  $('yearDown').onclick=()=>stepYear(-1);
  for (const key of [...ranges,...colors]) {
    const el=$(key);
    el.oninput=()=>{
      if (!editStart) editStart=s;
      const value=colors.includes(key)?el.value:+el.value;
      s={...s,opts:{...s.opts,[key]:value}};
      if (key==='gap') s=relayout(s);
      sync();repaint();
    };
    el.onchange=el.onblur=()=>{if(editStart){remember(editStart);editStart=null}};
  }
  $('reset').onclick=()=>{
    active=-1;zoom=100;
    change({opts:{...defaults}},true);
  };
  $('rename').onclick=()=>{
    $('projectInput').value=s.name;
    $('renameDialog').returnValue='';$('renameDialog').showModal();$('projectInput').select();
  };
  $('renameDialog').onclose=()=>{
    const value=$('projectInput').value.trim();
    if ($('renameDialog').returnValue==='ok' && value && value!==s.name) change({name:value});
  };
  $('projectInput').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing) {e.preventDefault();$('renameDialog').close('ok')}
  };
  function sheet(id) {
    all('.pane').forEach(b=>b.classList.toggle('open',b.id===id));
    all('[data-sheet]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.sheet===id)));
    document.body.classList.toggle('sheet',!!id);
    repaint();
  }
  all('[data-sheet]').forEach(b=>b.onclick=()=>sheet($(b.dataset.sheet).classList.contains('open')?'':b.dataset.sheet));
  all('.sheetClose').forEach(b=>b.onclick=()=>sheet());
  all('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  mobile.addEventListener('change',()=>sheet());
  $('stage').onclick=e=>{if(e.target===$('stage')){sheet();active=-1;highlight()}};
  function confirmAction(title,text,label='确定') {
    $('confirmTitle').textContent=title;$('confirmText').textContent=text;$('confirmOK').textContent=label;
    const d=$('confirmDialog');d.returnValue='';d.showModal();
    return new Promise(resolve=>d.onclose=()=>resolve(d.returnValue==='ok'));
  }
  function begin(title) {
    busy=true;stopped=false;
    hide('notice',true);$('operation').textContent=title;
    progress(0,'正在准备…');$('progress').showModal();
  }
  function progress(fraction,label) {
    $('progressFill').style.width=100*fraction+'%';
    $('progressText').textContent=label||Math.round(fraction*100)+'%';
  }
  function end() {busy=false;$('progress').close()}
  $('progress').oncancel=e=>{e.preventDefault();stopped=true};
  $('stop').onclick=()=>{stopped=true;progress(0,'正在取消…')};
  function selectFiles(i=-1) {
    if (i<0 && !s.sample && s.photos.length>=100) return notice('已达到 100 张上限，可删除或替换照片');
    replaceIndex=i;
    $('files').multiple=true;$('files').value='';$('files').click();
  }
  all('.upload').forEach(b=>b.onclick=()=>selectFiles());
  $('files').onchange=e=>importFiles(e.target.files,replaceIndex);
  // 按文件选择器返回的顺序逐个解码，整批处理后一次性更新编辑状态，方便中途取消。
  async function importFiles(list,index=-1) {
    if (busy || !list.length) return;
    const {files,unsupported}=PhotoMedia.pairFiles(list);
    const replace=index>=0;
    const room=replace?1:s.sample?100:100-s.photos.length;
    if (!room) return notice('最多添加 100 张照片，请先删除部分照片');
    if (!files.length) return notice('未找到可读取的照片，请选择 JPG、PNG、HEIC 等文件');
    const imported=[];
    let failed=unsupported,skipped=0,firstError='';
    begin(replace?'正在替换照片':'正在添加照片');
    await nextFrame();
    try {
      for (let i=0;i<files.length && !stopped;i++) {
        if (imported.length>=room) {skipped=files.length-i;break}
        const total=Math.min(files.length,room+i-imported.length);
        progress(i/total,'正在读取第 '+(i+1)+' / '+total+' 张');
        try {imported.push({...await PhotoMedia.prepare(files[i]),...crop()})}
        catch(err) {failed++;if(!firstError)firstError=err.message}
        if (i%8===7) await new Promise(resolve=>setTimeout(resolve,0));
      }
      if (stopped) return notice('已取消添加，原拼图已保留');
      if (!imported.length) return notice(firstError||'未能读取所选照片，请换用其他图片',5000);
      const photos=replace?s.photos.map((p,i)=>i===index?imported[0]:p)
        :(s.sample?[]:s.photos).concat(imported);
      sheet();active=-1;zoom=100;
      change({photos,sample:false},!replace);
      const msg=[replace?'照片已替换':'已添加 '+imported.length+' 张照片'];
      const moving=imported.filter(p=>p.motion).length;
      if (moving) msg.push('识别到 '+moving+' 张动态照片');
      if (skipped) msg.push('已达上限，跳过 '+skipped+' 张');
      if (failed) msg.push(failed+' 个文件无法读取');
      notice(msg.join(' · '),failed||skipped?5200:2300);
    } finally {end()}
  }
  $('clear').onclick=async()=>{
    if (!await confirmAction('清空照片库？','将从拼图中移除当前的 '+s.photos.length+' 张照片。设备中的原照片会保留。','清空')) return;
    active=-1;zoom=100;change({photos:[],slots:[],sample:false});sheet();
  };
  $('restore').onclick=()=>{
    if (!sample) return;
    active=-1;
    change({...sample,sample:true},s.opts.ratio!=='2:3'||s.opts.gap!==0||s.opts.pattern!=='natural');
    sheet();
  };
  function removePhoto(index) {
    if (!s.photos[index]) return;
    active=-1;
    const photos=s.photos.filter((p,i)=>index!==i);
    change({photos,sample:s.sample&&!!photos.length},true);
  }
  function exchange(i,j) {
    if (i===j || !s.photos[i] || !s.photos[j]) return;
    const photos=s.photos.slice();
    [photos[i],photos[j]]=[photos[j],photos[i]];
    active=-1;change({photos});
  }

  // 用拖放数据的类型区分外部文件导入和照片库内部换位。
  let dragged=-1,leaving;
  const fromThumb=e=>e.target.closest('.thumb');
  const isFile=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  $('thumbs').onclick=e=>{
    const b=fromThumb(e);
    if (!b) return;
    const i=+b.dataset.index;
    if (manual) {sheet();choose(i)} else openCrop(i);
  };
  $('thumbs').ondragstart=e=>{
    const b=fromThumb(e);if(!b) return;
    dragged=+b.dataset.index;
    e.dataTransfer.setData('text/plain',String(dragged));e.dataTransfer.effectAllowed='move';
  };
  function clearDrag() {
    dragged=-1;hide('drop',true);mark('targetBox',-1);
    all('.thumb.target').forEach(b=>b.classList.remove('target'));
  }
  window.addEventListener('dragover',e=>{
    if (busy || document.querySelector('dialog[open]')) {e.preventDefault();return}
    if (isFile(e)) {
      e.preventDefault();hide('drop',false);e.dataTransfer.dropEffect='copy';
      clearTimeout(leaving);leaving=setTimeout(()=>hide('drop',true),350);
    } else if (dragged!==-1) {
      e.preventDefault();
      const b=fromThumb(e);
      all('.thumb.target').forEach(n=>n.classList.remove('target'));
      if (b) b.classList.add('target');
      mark('targetBox',hit(e));
    }
  });
  window.addEventListener('drop',e=>{
    e.preventDefault();
    if (!busy&&!document.querySelector('dialog[open]')) {
      if (isFile(e)) importFiles(e.dataTransfer.files);
      else if (dragged!==-1) {
        const b=fromThumb(e);exchange(dragged,b?+b.dataset.index:hit(e));
      }
    }
    clearDrag();
  });
  window.addEventListener('dragend',clearDrag);
  window.addEventListener('paste',e=>{
    if (e.target!==titleInput&&!document.querySelector('dialog[open]') && e.clipboardData?.files.length) importFiles(e.clipboardData.files);
  });
  // 将指针在屏幕上的位置换算到排版坐标，缩放预览后仍可准确选中格子。
  function coords(e) {
    const r=$('poster').getBoundingClientRect(),base=dims(s.opts.ratio);
    return {x:(e.clientX-r.left)/r.width*base.w,y:(e.clientY-r.top)/r.height*base.h};
  }
  function hit(e) {
    const {x,y}=coords(e);
    return s.slots.findIndex(r=>x>=r.x && x<r.x+r.w && y>=r.y && y<r.y+r.h);
  }
  function onTitle(e) {
    if (manual||!titleAreas.length) return false;
    const c=$('poster'),r=c.getBoundingClientRect();
    const x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
    return titleAreas.some(a=>x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h);
  }
  function choose(i) {
    if (i<0) {active=-1;highlight();return}
    if (active===i) openCrop(i);
    else if (active>=0) exchange(active,i);
    else {active=i;highlight()}
  }
  let pointer=null;
  $('poster').onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0 || !s.photos.length) return;
    const title=onTitle(e);
    if (!title&&document.body.classList.contains('sheet')) {sheet();return}
    // 触屏点按后合成的鼠标按下事件会让刚聚焦的输入框失焦。
    if (title) e.preventDefault();
    const index=hit(e); if(index===-1&&!title) return;
    pointer={id:e.pointerId,index,title,x:e.clientX,y:e.clientY,moved:false};
    $('poster').setPointerCapture(e.pointerId);
  };
  $('poster').onpointermove=e=>{
    if (!pointer&&e.pointerType==='mouse') {
      const title=onTitle(e);
      $('poster').style.cursor=title?'text':'';
      $('poster').title=title?'点击编辑文字':'';
    }
    if (!pointer || pointer.id!==e.pointerId) return;
    if (Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>6) pointer.moved=true;
    if (!pointer.moved || !manual) return;
    if (active!==pointer.index) {active=pointer.index;highlight()}
    const i=hit(e);mark('targetBox',i===pointer.index?-1:i);
  };
  $('poster').onpointerup=e=>{
    if (!pointer || pointer.id!==e.pointerId) return;
    const {index,moved,title}=pointer;
    pointer=null;mark('targetBox',-1);
    if (title&&!moved&&onTitle(e)) {editTitle();return}
    if (manual) {
      if (moved) exchange(index,hit(e));
      else choose(index);
    } else if (!moved && hit(e)===index) openCrop(index);
  };
  $('poster').onpointercancel=()=>{pointer=null;mark('targetBox',-1)};
  $('cropBtn').onclick=()=>openCrop(active);
  $('unselect').onclick=()=>{active=-1;highlight()};
  $('replace').onclick=()=>selectFiles(active);
  $('remove').onclick=()=>removePhoto(active);

  // 找出同一条连续分隔线两侧的所有格子。遇到 T 形交界时一起移动边界，防止留缝或重叠。
  function boundary(index,axis,trailing) {
    const dim=axis==='x'?'w':'h',cross=axis==='x'?'y':'x',span=axis==='x'?'h':'w';
    const r=s.slots[index],gap=s.opts.gap;
    const line=r[axis]+(trailing?r[dim]:-gap);
    let start=r[cross],finish=start+r[span];
    const before=[],after=[];
    for (let changed=true;changed;) {
      changed=false;
      s.slots.forEach((c,j)=>{
        if (c[cross]>=finish-.01 || c[cross]+c[span]<=start+.01) return;
        let group=null;
        if (Math.abs(c[axis]+c[dim]-line)<.02) group=before;
        if (Math.abs(c[axis]-line-gap)<.02) group=after;
        if (!group || group.includes(j)) return;
        group.push(j);
        start=Math.min(start,c[cross]);finish=Math.max(finish,c[cross]+c[span]);
        changed=true;
      });
    }
    if (!before.length || !after.length) return null;
    const shrink=list=>Math.min(...list.map(j=>Math.max(0,s.slots[j][dim]-42)));
    return {before,after,dim,lo:-shrink(before),hi:shrink(after)};
  }
  function handles() {
    const r=s.slots[active],base=dims(s.opts.ratio);
    const bw=$('poster').getBoundingClientRect().width;
    const factor=bw/base.w;
    const targetW=clamp(r.w*factor*.86,5,26),targetH=clamp(r.h*factor*.86,5,26);
    for (const axis of ['x','y']) for (const end of [false,true]) {
      const adj=boundary(active,axis,end);
      if (!adj) continue;
      const el=document.createElement('div');el.className='grip '+axis;
      el.style.width=targetW+'px';el.style.height=targetH+'px';
      el.style.setProperty('--grip-length',clamp((axis==='x'?r.h:r.w)*factor*.52,6,19)+'px');
      const x=r.x+(axis==='x'?+end:.5)*r.w,y=r.y+(axis==='y'?+end:.5)*r.h;
      el.style.left=100*x/base.w+'%';el.style.top=100*y/base.h+'%';
      el.title=axis==='x'?'左右拖动调整宽度':'上下拖动调整高度';
      el.onpointerdown=e=>{
        if(!e.isPrimary || e.button!==0) return;
        e.preventDefault();e.stopPropagation();
        const start=coords(e)[axis],original=s;
        const move=ev=>{
          if (ev.pointerId!==e.pointerId) return;
          const delta=clamp(coords(ev)[axis]-start,adj.lo,adj.hi);
          const slots=original.slots.map((box,j)=>{
            if (adj.before.includes(j)) return {...box,[adj.dim]:box[adj.dim]+delta};
            if (adj.after.includes(j)) return {...box,[axis]:box[axis]+delta,[adj.dim]:box[adj.dim]-delta};
            return box;
          });
          s={...s,slots};repaint();
        };
        const done=ev=>{
          if (ev.pointerId!==e.pointerId) return;
          if (ev.type==='pointercancel') {s=original;repaint()} else remember(original);
          window.removeEventListener('pointermove',move);
          window.removeEventListener('pointerup',done);window.removeEventListener('pointercancel',done);
        };
        window.addEventListener('pointermove',move);
        window.addEventListener('pointerup',done);window.addEventListener('pointercancel',done);
      };
      $('handles').appendChild(el);
    }
  }
  let editing=-1,draft=null,pointers=new Map(),lastTouch=null;
  function openCrop(i) {
    if (!s.photos[i]) return;
    editing=i;draft={...s.photos[i]};pointers.clear();lastTouch=null;
    $('cropDialog').showModal();drawCrop();
  }
  function drawCrop() {
    if (!$('cropDialog').open) return;
    const canvas=$('cropCanvas'),parent=canvas.parentElement,slot=s.slots[editing];
    const k=Math.min(parent.clientWidth/slot.w,parent.clientHeight/slot.h);
    const w=Math.max(1,Math.round(slot.w*k)),h=Math.max(1,Math.round(slot.h*k));
    canvas.style.width=w+'px';canvas.style.height=h+'px';
    canvas.width=w*2;canvas.height=h*2;
    const ctx=canvas.getContext('2d');
    ctx.scale(2,2);
    ctx.fillStyle=s.opts.paperColor;ctx.fillRect(0,0,w,h);
    Poster.paintCell(ctx,draft,{x:0,y:0,w,h},previews.get(draft.thumb));
    ctx.strokeStyle='rgba(255,255,255,.42)';ctx.lineWidth=.8;
    for (let i=1;i<=2;i++) {
      ctx.beginPath();ctx.moveTo(w*i/3,0);ctx.lineTo(w*i/3,h);
      ctx.moveTo(0,h*i/3);ctx.lineTo(w,h*i/3);ctx.stroke();
    }
    styleRange('magnify',Math.round(draft.zoom*100));
    pressed($('fitCrop'),draft.contain);pressed($('fillCrop'),!draft.contain);
    $('magnify').disabled=draft.contain;
    $('cropNote').textContent=draft.contain?'保留完整画面，空白处使用画布背景色':'拖动照片调整取景，可用双指缩放';
  }
  $('fitCrop').onclick=()=>{Object.assign(draft,{contain:true,zoom:1,u:.5,v:.5});drawCrop()};
  $('fillCrop').onclick=()=>{draft.contain=false;drawCrop()};
  window.addEventListener('resize',drawCrop);
  $('rotate').onclick=()=>{draft.rotation=(draft.rotation+1)%4;draft.u=draft.v=.5;drawCrop()};
  $('magnify').oninput=e=>{draft.zoom=+e.target.value/100;drawCrop()};
  $('recenter').onclick=()=>{Object.assign(draft,crop());drawCrop()};
  function gesture() {
    const [a,b]=[...pointers.values()];
    if (!a) return null;
    return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(b.x-a.x,b.y-a.y)}:{...a,d:0};
  }
  $('cropCanvas').onpointerdown=e=>{
    if(e.button!==0||draft.contain) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});lastTouch=gesture();
  };
  $('cropCanvas').onpointermove=e=>{
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const now=gesture(),prev=lastTouch;lastTouch=now;
    if (!now||!prev) return;
    if (prev.d>1 && now.d>1) draft.zoom=clamp(draft.zoom*now.d/prev.d,1,4);
    const r={w:e.currentTarget.clientWidth,h:e.currentTarget.clientHeight};
    const {dw,dh}=Poster.fit(draft,r);
    if (dw>r.w+.1) draft.u=clamp(draft.u-(now.x-prev.x)/(dw-r.w),0,1);
    if (dh>r.h+.1) draft.v=clamp(draft.v-(now.y-prev.y)/(dh-r.h),0,1);
    drawCrop();
  };
  $('cropCanvas').onpointerup=$('cropCanvas').onpointercancel=e=>{pointers.delete(e.pointerId);lastTouch=gesture()};
  $('cropApply').onclick=()=>{
    const photos=s.photos.slice();photos[editing]=draft;
    $('cropDialog').close();change({photos});
  };
  $('cropRemove').onclick=()=>{$('cropDialog').close();removePhoto(editing)};
  $('cropReplace').onclick=()=>{$('cropDialog').close();selectFiles(editing)};
  function fullView() {
    const size=dims(s.opts.ratio,Math.min(3000,Math.ceil(Math.max(innerWidth,innerHeight)*Math.max(1.5,devicePixelRatio))));
    Poster.paint($('fullCanvas'),s,size,s.slots,previews);
  }
  $('preview').onclick=()=>{fullView();$('previewDialog').showModal()};
  $('previewDialog').onclick=()=>$('previewDialog').close();
  $('previewDialog').onclose=()=>{$('fullCanvas').width=0};
  const formats={live:'动态照片',jpg:'JPG',mp4:'MP4',gif:'GIF'};
  let format='jpg',movieSide=1080,gifSide=720,savedFile,videoURL='';
  const photoOutput=()=>format==='live'||format==='jpg';
  function motionSize(side) {
    const {w,h}=dims(s.opts.ratio,side);
    return {w:w+w%2,h:h+h%2};
  }
  function exportSize() {
    return photoOutput()?dims(s.opts.ratio,res*1024):motionSize(format==='gif'?gifSide:movieSide);
  }
  function resolutions() {
    const still=photoOutput(),gif=format==='gif';
    const selected=still?res:gif?gifSide:movieSide;
    const sizes=still?[1,2,4,6]:gif?[720,960]:[1080,1920];
    $('resolutionLabel').textContent=format==='live'?'封面分辨率':'选择分辨率';
    $('resolutions').innerHTML=sizes.map(n=>{
      const {w,h}=still?dims(s.opts.ratio,n*1024):motionSize(n);
      const label=still?n+'K':n===sizes[0]?'标准':'高清';
      return '<button data-res="'+n+'" aria-pressed="'+(n===selected)+'">'+label+'<small>'+w+' × '+h+' px</small></button>';
    }).join('');
    all('[data-res]').forEach(b=>b.onclick=()=>{
      if (still) res=+b.dataset.res;
      else if (gif) gifSide=+b.dataset.res;
      else movieSide=+b.dataset.res;
      all('[data-res]').forEach(x=>pressed(x,x===b));
    });
  }
  function filename(output=format) {
    const o=s.opts;
    const label=o.customMode?TitleEmoji.shortLabel(o.customText)
      :o.year+(o.crossYear?'-'+YearMark.next(o.year):'');
    const name=s.name+(o.visible&&label?'_'+label:'');
    const suffix={live:res+'K_MP.jpg',jpg:res+'K.jpg',mp4:'动态拼图.mp4',gif:'动态拼图.gif'};
    return name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')+'_'+suffix[output];
  }
  function soundControls() {
    const count=$('audioSource').options.length-1;
    const enabled=count>0 && $('includeAudio').checked;
    hide('soundSettings',format==='jpg'||format==='gif');
    $('includeAudio').disabled=count<=0;
    hide('audioSource',!enabled||count<2);
    hide('audioHint',enabled&&count>1);
    $('audioHint').textContent=!count?'未检测到音轨':enabled?'输出原声':'静音导出';
  }
  function chooseFormat(value) {
    format=value;
    all('[data-format]').forEach(b=>pressed(b,b.dataset.format===value));
    $('formatHelp').textContent={
      live:'原始主图拼成封面，内含最长 3.2 秒的动态片段。普通照片始终静止。',
      mp4:'从原始主图开始播放，最长取 10 秒。普通照片保持静止。',
      gif:'循环播放，最长取 10 秒。GIF 不支持声音，带声请选动态照片或 MP4。',
      jpg:'只保存各张照片的原始静态主图，不包含视频和声音。'
    }[format];
    $('generateLabel').textContent=format==='jpg'?'导出并保存':'生成并预览'+(format==='live'?'动态照片':' '+formats[format]);
    soundControls();resolutions();
  }
  all('[data-format]').forEach(b=>b.onclick=()=>chooseFormat(b.dataset.format));
  $('includeAudio').onchange=soundControls;
  $('export').onclick=()=>{
    if(!s.photos.length||busy) return;
    Poster.paint($('miniature'),s,dims(s.opts.ratio,200));
    $('exportName').textContent=s.name;
    const n=s.photos.length,moving=s.photos.filter(p=>p.motion).length;
    $('exportInfo').textContent=(moving?moving+' 张动态 · '+(n-moving)+' 张静态':n+' 张静态 · JPG')+' · '+s.opts.ratio;
    hide('motionSettings',!moving);
    const sources=$('audioSource');
    sources.replaceChildren(new Option('混合全部原声','all'));
    s.photos.forEach((p,i)=>{
      if (p.motion?.kind==='video' && p.motion.hasAudio!==false) sources.add(new Option('第 '+(i+1)+' 张 · '+p.name,String(i)));
    });
    $('includeAudio').checked=false;
    chooseFormat(!moving?'jpg':s.photos.some(p=>p.motion?.kind==='video')?'live':'gif');
    $('exportDialog').showModal();
  };
  function showResult(result,size) {
    const {blob,video,duration,hasAudio,warnings=[]}=result;
    const name=filename(),link=$('download'),live=format==='live';
    if (savedURL) URL.revokeObjectURL(savedURL);
    savedURL=URL.createObjectURL(blob);
    link.href=savedURL;link.download=name;
    const handheld=mobile.matches || /iPad|iPhone|Android|HarmonyOS/i.test(navigator.userAgent)
        || (navigator.maxTouchPoints>1 && /Macintosh/.test(navigator.userAgent));
    if (format==='jpg' && !handheld && 'download' in link) {
      link.click();notice('已生成 JPG · '+size.w+' × '+size.h+' px');return;
    }
    hide('saveImage',!!video);hide('saveVideo',!video);hide('videoDownload',!live);
    if (video) {
      const player=$('saveVideo');
      if (live) {
        videoURL=URL.createObjectURL(video);
        $('videoDownload').href=videoURL;$('videoDownload').download=filename('mp4');
        player.poster=savedURL;
      }
      player.src=live?videoURL:savedURL;
    } else $('saveImage').src=savedURL;
    const meta=[size.w+' × '+size.h+' px',(blob.size/1048576).toFixed(2)+' MB'];
    if (duration) meta.push(duration.toFixed(2)+' 秒',hasAudio?'有声':'静音');
    $('savedInfo').textContent=meta.join(' · ');
    const tip={live:'请用下方按钮保存完整动态照片。若相册只显示封面，可另存为 MP4。',
      mp4:'点播放检查画面和声音，再保存视频。',gif:'循环动图已生成，可保存到本机。',jpg:'可长按图片保存，或使用下方按钮。'};
    const detail=warnings.slice(0,3).join('，')+(warnings.length>3?'，另有 '+(warnings.length-3)+' 项未能读取':'');
    $('saveHelp').textContent=(detail?detail+'。':'')+tip[format];
    $('saveHelp').title=warnings.join('\n');
    $('saveLabel').textContent='保存'+(live?'':' ')+formats[format];
    savedFile=new File([blob],name,{type:blob.type});
    hide('share',!navigator.canShare?.({files:[savedFile]}));
    $('saveDialog').showModal();
  }
  $('generate').onclick=async()=>{
    if (busy) return;
    $('exportDialog').close();
    const size=exportSize(),state=s;
    const check=()=>{if (stopped) throw Error('cancel')};
    const sound=$('includeAudio').checked && !$('includeAudio').disabled?$('audioSource').value:null;
    begin('正在导出 '+formats[format]);
    await nextFrame();
    try {
      const result=format==='jpg'?{blob:await Poster.jpeg(state,size,f=>progress(f),()=>stopped)}
        :await MotionPoster.render(state,{format,coverSize:size,sound,progress,check,
          size:format==='live'?motionSize(res===1||mobile.matches?1080:1920):size});
      check();end();showResult(result,size);
    } catch(err) {
      end();notice(stopped||err.message==='cancel'?'已取消导出':err.message||'导出失败，请尝试较低分辨率',6500);
    }
  };
  $('share').onclick=async()=>{
    try { await navigator.share({files:[savedFile]}) }
    catch(e) {if(e.name!=='AbortError') $('saveHelp').textContent='请使用下方保存按钮。'}
  };
  $('saveDialog').onclose=()=>{
    const player=$('saveVideo');
    player.pause();player.removeAttribute('src');player.removeAttribute('poster');player.load();
    if (videoURL) {URL.revokeObjectURL(videoURL);videoURL=''}
    $('saveImage').removeAttribute('src');savedFile=null;
  };
  window.addEventListener('keydown',e=>{
    if (document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const key=e.key.toLowerCase();
    if (e.ctrlKey||e.metaKey) {
      if (key==='z'||key==='y') {e.preventDefault();$(key==='y'||e.shiftKey?'redo':'undo').click()}
    } else if (key==='escape') {active=-1;sheet();highlight()}
    else if (key==='delete'&&active>=0) removePhoto(active);
  });
  Poster.samples().then(data=>{
    sample=data;
    if (busy||s.photos.length) return;
    s={...s,...sample,sample:true};
    library();sync();repaint();
  }).catch(error=>{
    console.error(error);
    library();sync();repaint();
  });
})();
