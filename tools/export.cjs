// 离线包只收录成稿、使用说明与素材声明，避免带入本地照片或测试文件。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

require('../build.cjs');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'work', 'offline');
fs.mkdirSync(output, {recursive:true});

for (const [source, name] of [
  ['index.html', '年度照片拼图.html'],
  ['docs/使用说明.md', '使用说明.md'],
  ['ASSETS.md', 'ASSETS.md'],
]) {
  fs.copyFileSync(path.join(root,source), path.join(output,name));
}
assert.ok(fs.readFileSync(path.join(output,'年度照片拼图.html')).equals(fs.readFileSync(path.join(root,'index.html'))));
console.log('离线网页已导出到 work/offline/年度照片拼图.html');
