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

async function exportJpg(page, press, mobile, res) {
  const previous = await page.locator('#download').getAttribute('href')
  await press('#export')
  await press('[data-res="' + res + '"]')
  await press('#generate')
  await page.waitForFunction(previous => {
    const url = document.querySelector('#download').href
    return url.startsWith('blob:') && url !== previous
  }, previous)
  if (mobile) {
    await page.waitForSelector('#saveDialog[open]')
    await press('#saveDialog .close')
  }
}

async function verifyText(page, press, mobile) {
  if (mobile) await press('[data-sheet="yearPanel"]')
  await press('#visibility')
  await press('#customMode')
  const input = page.locator('#customText')
  const title = '四季\nDay / Night'
  const initial = await input.inputValue()
  const snapshot = () => page.locator('#poster').evaluate(canvas => canvas.toDataURL())
  const before = await snapshot()
  await input.fill(title)
  await input.blur()
  await press('#undo')
  assert.equal(await input.inputValue(), initial)
  assert.ok(await snapshot() === before, '撤销后画布应恢复')
  await press('#redo')
  assert.equal(await input.inputValue(), title)
  assert.ok(await snapshot() !== before, '输入自定义文字后画布应更新')
  await press('#crossYear')
  assert.equal(await page.locator('#year').inputValue(), '2026')
  assert.equal(await page.locator('[data-face="hand"]').getAttribute('aria-pressed'), 'true')
  await press('#customMode')
  assert.equal(await input.inputValue(), title, '切换模式后应保留自定义文字')
  if (mobile) await press('#yearPanel .sheetClose')
  await exportJpg(page, press, mobile, 1)
  assert.doesNotMatch(await page.locator('#download').getAttribute('download'), /[\\/:*?"<>|\r\n]|2026-2027/)
  await checkTitlePixels(page, false)
}

async function verifyEmoji(page, press, mobile) {
  const marks = await page.evaluate(async () => {
    await TitleEmoji.ready
    const canvas = document.createElement('canvas')
    const w = canvas.width = canvas.height = 384
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    return ['✈️', '🐈', '🧑🏽‍💻', '🇨🇳', '🐈🐈'].map(customText => {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, w, w)
      YearMark.draw(ctx, { ...Poster.defaults, customMode: true, customText }, { w, h: w })
      const data = ctx.getImageData(0, 0, w, w).data
      let color = 0, left = w, right = 0
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], x = i / 4 % w
        if (Math.max(r, g, b) - Math.min(r, g, b) > 30) color++
        if (Math.max(r, g, b) > 30) { left = Math.min(left, x); right = Math.max(right, x) }
      }
      return { customText, color, width: right - left + 1 }
    })
  })
  const pair = marks.pop()
  for (const mark of marks) {
    assert.ok(mark.color > 100, mark.customText + ' 缺少彩色像素')
    assert.ok(mark.width < .8 * pair.width, mark.customText + ' 应渲染为一个图标')
  }

  if (mobile) await press('[data-sheet="yearPanel"]')
  const input = page.locator('#customText')
  await input.fill('A和B')
  await input.evaluate(t => t.setSelectionRange(1, 2))
  await press('#emojiQuick [data-emoji="✈️"]')
  await press('#emojiMore')
  await press('#emojiGroups button:has-text("动物")')
  await press('#emojiGrid [data-emoji="🐈‍⬛"]')
  assert.equal(await input.inputValue(), 'A✈️🐈‍⬛B')
  await press('#undo')
  assert.equal(await input.inputValue(), 'A✈️B')
  await press('#redo')
  assert.equal(await input.inputValue(), 'A✈️🐈‍⬛B')
  const title = '又出发了 ✈️\n🐈 🧑🏽‍💻 🇨🇳'
  await input.fill(title)
  await input.blur()
  assert.equal(await input.inputValue(), title)
  if (mobile) await press('#yearPanel .sheetClose')
  await exportJpg(page, press, mobile, 1)
  await checkTitlePixels(page, true)
}

// 测试色块的蓝色通道均为 100，分别提取白字或国旗的红色区域。允许 JPG 压缩和缩放造成少量边缘差异。
async function checkTitlePixels(page, emoji) {
  const overlap = await page.evaluate(async emoji => {
    const jpg = await createImageBitmap(await (await fetch(document.querySelector('#download').href)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 320
    const ctx = canvas.getContext('2d')
    const pixels = source => {
      ctx.drawImage(source, 0, 0, 320, 320)
      return ctx.getImageData(0, 0, 320, 320).data
    }
    const a = pixels(document.querySelector('#poster')), b = pixels(jpg)
    jpg.close()
    let both = 0, either = 0
    const ink = (p, i) => emoji ? p[i] > 145 && p[i + 1] < 110 && p[i + 2] < 70 : p[i + 2] > 180
    for (let i = 0; i < a.length; i += 4) {
      const first = ink(a, i), second = ink(b, i)
      if (first || second) either++
      if (first && second) both++
    }
    return both / Math.max(either, 100)
  }, emoji)
  assert.ok(overlap > .65, (emoji ? '彩色表情' : '自定义文字') + ' 预览与 JPG 的重合率为 ' + overlap)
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
    assert.equal(await page.locator('[data-face="editorial"]').getAttribute('aria-pressed'), 'true')
    await press('#poster')
    assert.deepEqual(await page.locator('#customText').evaluate(t =>
      [document.activeElement===t, t.value, t.selectionStart, t.selectionEnd]),
      [true, '2026', 0, 4], '点击画布年份应聚焦并选中标题')
    assert.equal(await page.locator('[data-text-font="serif"]').getAttribute('aria-pressed'), 'true')
    await press('#undo')
    assert.equal(await page.locator('#crossYear').getAttribute('aria-pressed'), 'true')
    if (mobile) await press('#yearPanel .sheetClose')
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
    await exportJpg(page, press, mobile, 2)
    const jpg = await readRows(page, true)
    assert.deepEqual(jpg.size, mobile ? [1152, 2048] : [2048, 1152])
    assert.deepEqual(jpg.rows, after.rows, '预览与导出排版不一致')
    await verifyText(page, press, mobile)
    await verifyEmoji(page, press, mobile)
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
