// Optional same-LAN launcher. No file listing or write routes, no photo upload.
'use strict'
const fs=require('node:fs'),http=require('node:http'),os=require('node:os')
const path=require('node:path'), {randomBytes}=require('node:crypto')
const QRCode=require('../vendor/QRCode')
const offline=fs.readFileSync(path.join(__dirname,'../年度照片拼图.html'))
const privateIPv4=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(ip)
const token=()=>'/'+randomBytes(12).toString('hex')
function code(address) {
  const qr=new QRCode(-1,0)
  qr.addData(address);qr.make()
  let path=''
  qr.modules.forEach((row,y)=>row.forEach((black,x)=>{if(black)path+='M'+x+' '+y+'h1v1h-1z'}))
  const n=qr.getModuleCount()+8
  return '<svg viewBox="-4 -4 '+n+' '+n+'" shape-rendering="crispEdges" aria-label="手机访问二维码"><rect x="-4" y="-4" width="'+n+'" height="'+n+'" fill="white"/><path d="'+path+'"/></svg>'
}
function page(urls) {
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>年度照片拼图 · 手机扫码</title>'+
    '<style>*{box-sizing:border-box}body{text-align:center;margin:0;padding:7vh 20px;color:#182b42;font:15px/1.7 "Microsoft YaHei",system-ui,sans-serif;background:#f2f6fb}h1{font-size:26px;margin:0 0 12px}p{color:#475f76;max-width:540px;margin:12px auto}b{color:#126de1}section{background:white;padding:18px 20px 24px;max-width:416px;margin:26px auto;border-radius:22px;box-shadow:0 6px 30px #0c457912}svg{width:100%;max-width:292px;display:block;margin:auto}a{display:block;color:#095fc7;font-size:13px;overflow-wrap:anywhere}footer{font-size:13px;color:#60758d}summary{cursor:pointer}</style>'+
    '<h1><b>年度照片拼图</b> · 手机访问</h1><p>让手机和电脑连上同一 Wi-Fi，用手机相机扫码，<br>选择在系统浏览器中打开。</p>'+
    urls.map((url,i)=>(i===0?'':'<details><summary>其他网络地址 '+(i+1)+'</summary>')+'<section>'+code(url)+'<a href="'+url+'">'+url+'</a></section>'+(i===0?'':'</details>')).join('')+
    '<p>手机端会打开一份新的示例拼图。请在手机上添加照片，编辑内容仅保留在当前页面。</p><footer>页面载入后即可关闭电脑上的命令窗口，停止共享。<br>请在可信的家庭或个人网络中使用。</footer></html>'
}
function listen(host,route,content,accept) {
  return new Promise((resolve,reject)=>{
    const server=http.createServer((req,res)=>{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('X-Frame-Options','DENY')
      if (!accept(req.socket.remoteAddress)||req.url!==route||!['GET','HEAD'].includes(req.method)) {
        res.writeHead(404);res.end();return
      }
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':content.length})
      res.end(req.method==='HEAD'?undefined:content)
    })
    server.on('error',reject)
    server.listen(0,host,()=>resolve({server,url:'http://'+host+':'+server.address().port+route}))
  })
}
async function main(test=false) {
  const ips=Object.entries(os.networkInterfaces()).flatMap(([name,list])=>
    list.filter(n=>n.family==='IPv4'&&!n.internal&&privateIPv4(n.address))
      .map(n=>({address:n.address,rank:/wi-?fi|无线|wlan/i.test(name)?0:/vmware|virtual|vpn|vEthernet|WSL/i.test(name)?2:1})))
    .sort((a,b)=>a.rank-b.rank).map(n=>n.address)
  const addresses=test?['127.0.0.1']:[...new Set(ips)]
  if (!addresses.length) throw Error('未找到可用的内网地址。请让电脑接入家庭 Wi-Fi 后重试。')
  const shared=[]
  for (const ip of addresses) {
    try {shared.push(await listen(ip,token(),offline,test?ip=>ip==='127.0.0.1':privateIPv4))}
    catch (e) {console.warn('地址不可用',ip,e.code)}
  }
  if (!shared.length) throw Error('无法开启手机访问，请检查本机网络设置。')
  const urls=shared.map(item=>item.url)
  const local=await listen('127.0.0.1',token(),Buffer.from(page(urls)),ip=>ip==='127.0.0.1')
  if (test) {
    const assert=require('node:assert/strict')
    try {
      const addr=urls[0]
      const data=Buffer.from(await (await fetch(addr)).arrayBuffer())
      assert.ok(data.equals(offline))
      assert.equal((await fetch(addr,{method:'POST',body:'x'})).status,404)
      assert.equal((await fetch(new URL('/src/editor.js',addr))).status,404)
      assert.equal((await fetch(new URL('/',addr))).status,404)
      assert.ok((await (await fetch(local.url)).text()).includes(addr))
      assert.ok(privateIPv4('192.168.50.1')&&!privateIPv4('100.100.100.100'))
      console.log('Phone launcher loopback tests passed.')
    } finally {for (const item of [...shared,local]) item.server.close()}
    return
  }
  console.log('\n年度照片拼图 · 手机访问已开启。关闭本窗口即可停止。')
  console.log('电脑扫码页  '+local.url)
  console.log('手机浏览器  '+urls.join('\n            '))
  console.log('\n仅发送拼图网页，不接收照片。请在可信的个人网络中使用。')
  if (process.platform==='win32') {
    const child=require('node:child_process').spawn('explorer.exe',[local.url],{stdio:'ignore',detached:true})
    child.on('error',()=>console.log('请手动在电脑浏览器打开扫码页。'));child.unref()
  }
}
if (require.main===module) main(process.argv.includes('--test')).catch(e=>{console.error(e.message);process.exit(1)})
else module.exports={code,page}
