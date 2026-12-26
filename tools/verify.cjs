const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { launchBrowser, project } = require('./browser.cjs')

const ratios = ['2:3', '3:2', '4:3', '3:4', '16:9', '9:16']
const colors = Array.from({ length: 15 }, (_, i) => [32 + 48 * (i % 5), 48 + 80 * Math.floor(i / 5), 100])

// 用不同颜色标记照片顺序，全部在内存中生成，无需读取相册或下载测试素材。
async function photos(page) {
  const images = await page.evaluate(({ colors, ratios }) => colors.map((color, i) => {
    const canvas = document.createElement('canvas')
    const [w, h] = ratios[i % ratios.length].split(':').map(Number)
    canvas.width = w * 32
    canvas.height = h * 32
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'rgb(' + color.join(',') + ')'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(',')[1]
  }), { colors, ratios })
  return images.map((image, i) => ({
    name: 'photo-' + (i + 1) + '.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
  }))
}

// 直接看成图中各色块的中心位置，避免只验证照片库顺序，漏掉画布按列排列的问题。
async function readRows(page, exported = false) {
  const result = await page.evaluate(async ({ colors, exported }) => {
    let source = document.querySelector('#poster')
    if (exported) {
      const blob = await (await fetch(document.querySelector('#download').href)).blob()
      if (blob.type !== 'image/jpeg') throw Error('导出格式应为 JPEG')
      source = await createImageBitmap(blob)
    }
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 320
    const ctx = canvas.getContext('2d')
    ctx.drawImage(source, 0, 0, 320, 320)
    const data = ctx.getImageData(0, 0, 320, 320).data
    const tiles = colors.map((_, i) => ({ i, x: 0, y: 0, count: 0 }))
    for (let k = 0; k < data.length; k += 4) {
      const i = colors.findIndex(c => c.every((v, n) => Math.abs(data[k + n] - v) < 5))
      if (i < 0) continue
      tiles[i].x += (k / 4) % 320
      tiles[i].y += Math.floor(k / 4 / 320)
      tiles[i].count++
    }
    for (const t of tiles) {
      if (!t.count) throw Error('缺少第 ' + (t.i + 1) + ' 张照片')
      t.x /= t.count
      t.y /= t.count
    }
    tiles.sort((a, b) => Math.abs(a.y - b.y) < 3 ? a.x - b.x : a.y - b.y)
    return {
      size: [source.width, source.height],
      order: tiles.map(t => t.i),
      rows: tiles.filter((t, i) => !i || t.y - tiles[i - 1].y >= 3).map(t => t.i),
    }
  }, { colors, exported })
  assert.deepEqual(result.order, colors.map((_, i) => i), '照片应从左到右逐行排列')
  return result
}

async function verify(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, offline: true, acceptDownloads: false,
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  const press = async selector => {
    const button = page.locator(selector)
    await (mobile ? button.tap() : button.click())
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  }
  try {
    await page.goto(pathToFileURL(path.join(project, 'index.html')).href)
    await page.waitForSelector('.thumb', { state: 'attached' })
    assert.equal(await page.title(), '年度照片拼图')
    const chooser = page.waitForEvent('filechooser')
    await press(mobile ? '.dock .upload' : '.libHead .upload')
    await (await chooser).setFiles(await photos(page))
    await page.waitForFunction(n => document.querySelectorAll('.thumb').length === n, colors.length)
    if (mobile) await press('[data-sheet="yearPanel"]')
    assert.equal(await page.locator('[data-face] svg').count(), 9)
    await press('[data-face="hand"]')
    await press('#visibility')
    if (mobile) await press('[data-sheet="paper"]')
    for (const ratio of ratios) {
      await press('[data-ratio="' + ratio + '"]')
      const [w, h] = ratio.split(':').map(Number)
      const [a, b] = (await readRows(page)).size
      assert.ok(Math.abs(a / b - w / h) < .01, '画布比例错误 ' + ratio)
    }
    if (!mobile) await press('[data-ratio="16:9"]')
    else {
      await press('[data-pattern="grid"]')
      await press('#paper .sheetClose')
    }
    const before = await readRows(page)
    await press('#shuffle')
    const after = await readRows(page)
    assert.notDeepEqual(after.rows, before.rows, '换一版应调整每行的照片数量')
    assert.equal(await page.locator('[data-face="hand"]').getAttribute('aria-pressed'), 'true')
    await press('#export')
    await press('[data-res="2"]')
    await press('#generate')
    await page.waitForSelector('#download[href^="blob:"]', { state: 'attached' })
    if (mobile) await page.waitForSelector('#saveDialog[open]')
    const jpg = await readRows(page, true)
    assert.deepEqual(jpg.size, mobile ? [1152, 2048] : [2048, 1152])
    assert.deepEqual(jpg.rows, after.rows, '预览与导出排版不一致')
    assert.deepEqual(errors, [], '发现脚本错误或外部请求')
    console.log(mobile ? '手机触控模拟' : '桌面', '离线验证通过，JPG', jpg.size.join(' × '))
  } finally {
    await page.close()
  }
}

async function main() {
  const browser = await launchBrowser()
  try {
    await verify(browser, false)
    await verify(browser, true)
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
