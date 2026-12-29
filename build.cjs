// 在项目根目录运行 node build.cjs，将模板、样式、资源和脚本合成可离线打开的 HTML。
const fs = require('node:fs');
const path = require('node:path');
process.chdir(__dirname);
const read = name => fs.readFileSync(name, 'utf8');
const icons = JSON.parse(read('assets/icons.json'));
let html = read('src/shell.html');
// 用回调插入原文，避免压缩后的脚本里的 $& 等字符被当成替换指令。
const insert = (name, value) => {
  if (!html.includes('@@' + name + '@@')) throw new Error('Missing template slot ' + name);
  html = html.replace('@@' + name + '@@', () => value);
};
insert('icons', Object.entries(icons).map(([name, paths]) =>
  '<symbol id="i-' + name + '" viewBox="0 0 24 24">' + paths + '</symbol>').join(''));
insert('styles', read('src/style.css')+'\n'+read('src/emoji-picker.css'));
insert('sample', 'data:image/png;base64,' + fs.readFileSync('assets/reference.png').toString('base64'));
insert('emoji', fs.readFileSync('assets/fonts/Noto-COLRv1.woff2').toString('base64'));
// 数字轮廓与预览、导出共用同一份几何数据，构建时检查 0–9 是否齐全。
const faces = ['serifs','additional'].flatMap(name=>JSON.parse(read('models/'+name+'.json')));
for (const face of faces) {
  if (face.digits.length !== 10 || face.digits.some(g=>!g.d || !(g.w>0 && g.h>0))) {
    throw new Error('无效的数字轮廓：'+face.id);
  }
}
insert('serifs', JSON.stringify(faces).replace(/</g,'\\u003c'));
insert('licences', ['assets/icons-LICENSE.txt', 'assets/libheif-js-LICENSE.txt', 'assets/libheif-LICENSE.txt',
  'assets/fonts/emoji-OFL.txt', 'assets/mp4-muxer-LICENSE.txt', ...faces.map(f=>'assets/fonts/'+f.id+'-OFL.txt')].map(read).join('\n\n'));
insert('heif', read('assets/libheif-bundle.js').replace(/<\/script/gi, '<\\/script'));
// 脚本按依赖顺序执行。先注册排版、解码和绘制模块，最后启动编辑器。
insert('js', ['layout','jpeg','media','emoji','emoji-picker','year','poster','mp4-muxer','mp4','gif','live-jpeg','motion','editor'].map(k => {
  const js = read((k==='mp4-muxer'?'assets/':'src/') + k + '.js');
  new Function(js);
  return js.replace(/<\/script/gi, '<\\/script');
}).join('\n;\n'));
if (/@@\w+@@/.test(html)) throw new Error('Unfilled template slot');
fs.writeFileSync('index.html', html);
console.log('Standalone HTML', (Buffer.byteLength(html) / 1048576).toFixed(2), 'MiB');
