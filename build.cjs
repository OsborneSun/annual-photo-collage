// 在项目根目录运行 node build.cjs，将模板、样式、资源和脚本合成可离线打开的 HTML。
const fs = require('node:fs');
const path = require('node:path');
process.chdir(__dirname);
const read = name => fs.readFileSync(name, 'utf8');
const icons = JSON.parse(read('assets/icons.json'));
let html = read('src/editor.html');
// 用回调插入原文，避免压缩后的脚本里的 $& 等字符被当成替换指令。
const insert = (name, value) => {
  if (!html.includes('@@' + name + '@@')) throw new Error('Missing template slot ' + name);
  html = html.replace('@@' + name + '@@', () => value);
};
insert('icons', Object.entries(icons).map(([name, paths]) =>
  '<symbol id="i-' + name + '" viewBox="0 0 24 24">' + paths + '</symbol>').join(''));
insert('styles', read('src/app.css'));
insert('sample', 'data:image/png;base64,' + fs.readFileSync('assets/reference.png').toString('base64'));
const faces = ['serifs','additional'].flatMap(name=>JSON.parse(read('assets/'+name+'.json')));
insert('serifs', JSON.stringify(faces).replace(/</g,'\\u003c'));
insert('licences', ['assets/icons-LICENSE.txt', 'vendor/libheif-js-LICENSE.txt', 'vendor/libheif-LICENSE.txt',
  ...faces.map(f=>'assets/fonts/'+f.id+'-OFL.txt')].map(read).join('\n\n'));
insert('heif', read('vendor/libheif-bundle.js').replace(/<\/script/gi, '<\\/script'));
// 脚本按依赖顺序执行。先注册排版、解码和绘制模块，最后启动编辑器。
insert('js', ['layout','jpeg','media','year','poster','editor'].map(k => {
  const js = read('src/' + k + '.js');
  new Function(js);
  return js.replace(/<\/script/gi, '<\\/script');
}).join('\n;\n'));
if (/@@\w+@@/.test(html)) throw new Error('Unfilled template slot');
// 保留旧版书签使用的文件名。GitHub Pages 只使用 index.html。
for (const filename of ['index.html','年度照片拼图.html','拾光拼图.html']) fs.writeFileSync(path.join(__dirname, filename), html);
console.log('Standalone HTML', (Buffer.byteLength(html) / 1048576).toFixed(2), 'MiB');
