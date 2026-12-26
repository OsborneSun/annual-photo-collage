// Run with Playwright available on NODE_PATH. Drives real pointer/touch events.
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const source = pathToFileURL(resolve(__dirname, '..', 'index.html')).href;

async function exercise(browser, touch, width, height) {
  const page = await browser.newPage({
    offline: true, viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1,
    hasTouch: touch, isMobile: touch
  });
  const errors = [];
  const label = (touch ? 'touch ' : 'desktop ') + width + 'x' + height;
  const log = (...args) => console.log('[' + label + ']', ...args);
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(4500);
  const session = await page.context().newCDPSession(page);
  const find = selector => page.locator(selector);
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const act = async selector => {
    if (touch) { await find(selector).tap(); await frame(); }
    else await find(selector).click();
  };
  const tap = async ({x, y}) => {
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await frame();
  };
  async function pos(selector, xp = 0.5, yp = 0.5) {
    const box = await find(selector).boundingBox();
    assert(box, selector + ' not visible');
    return { x: box.x + box.width * xp, y: box.y + box.height * yp };
  }
  const finger = (type, ...pts) => session.send('Input.dispatchTouchEvent', {
    type: 'touch' + type, touchPoints: pts.map(({x, y}, i) => ({x, y, id: i+1, radiusX: 1, radiusY: 1}))
  });
  async function drag(a, b) {
    if (touch) await finger('Start', a);
    else { await page.mouse.move(a.x, a.y); await page.mouse.down(); }
    for (let i = 1; i <= 8; i++) {
      const x = a.x + i * (b.x - a.x) / 8, y = a.y + i * (b.y - a.y) / 8;
      if (touch) await finger('Move', {x, y});
      else await page.mouse.move(x, y);
      await page.waitForTimeout(18);
    }
    if (touch) {
      await finger('End');
      // Allow Chromium's post-swipe tap suppression to end.
      await page.waitForTimeout(450);
    } else await page.mouse.up();
    await frame();
  }
  const names = () => find('.thumb').evaluateAll(list => list.map(el => el.title.split(' · ').slice(1).join(' · ')));
  async function signature(selector = '#poster') {
    await frame();
    return find(selector).evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let signature = 0;
      for (let i = 0; i < pixels.length; i += 31) signature = Math.imul(signature, 31) + pixels[i] | 0;
      return [canvas.width, canvas.height, signature].join('/');
    });
  }
  async function history(initial, edited) {
    assert.notEqual(initial, edited, 'canvas unchanged after edit');
    await act('#undo'); assert.equal(await signature(), initial, 'undo');
    await act('#redo'); assert.equal(await signature(), edited, 'redo');
    await act('#undo'); assert.equal(await signature(), initial, 'undo again');
  }
  try {
    await page.goto(source);
    await find('.thumb').first().waitFor({state: 'attached'});
    await frame();
    const first = await names();
    const swapped = first.slice();
    [swapped[1], swapped[4]] = [swapped[4], swapped[1]];
    await act('#manual');
    await frame();
    const a = await pos('#poster', 195/1080, 70/1620);
    const b = await pos('#poster', 737/1080, 70/1620);
    const initial = await signature();
    await tap(a);
    assert.equal(await find('.thumb.selected').getAttribute('data-index'), '1');
    await tap(b);
    assert.deepEqual(await names(), swapped);
    await history(initial, await signature());
    await drag(a, b);
    assert.deepEqual(await names(), swapped);
    await act('#undo');
    assert.deepEqual(await names(), first);
    log('tap swap, pointer drag and history OK');
    if (!touch) {
      await find('.thumb').nth(1).dragTo(find('.thumb').nth(4));
      assert.deepEqual(await names(), swapped);
      await page.keyboard.press('Control+z');
      assert.deepEqual(await names(), first);
      await page.keyboard.press('Control+Shift+z');
      assert.deepEqual(await names(), swapped);
      await act('#undo');
      await find('.thumb').nth(1).dragTo(find('#poster'), {targetPosition: {
        x: b.x - (await find('#poster').boundingBox()).x, y: b.y - (await find('#poster').boundingBox()).y
      }});
      assert.deepEqual(await names(), swapped);
      await act('#undo');
      log('thumbnail drag to library and to poster, keyboard undo/redo OK');
    }
    for (const axis of ['x', 'y']) {
      await tap(a);
      const grip = find('.grip.' + axis).last();
      const button = await grip.boundingBox();
      assert(button, 'resize grip missing');
      const before = await find('#focusBox').boundingBox();
      const pt = {x: button.x + button.width/2, y: button.y + button.height/2};
      const delta = Math.min(20, Math.floor(before.width/3), Math.floor(before.height * .55));
      await drag(pt, {...pt, [axis]: pt[axis] + delta});
      const after = await find('#focusBox').boundingBox();
      assert(after);
      const change = axis === 'x' ? after.width - before.width : after.height - before.height;
      assert(Math.abs(change - delta) < 1, axis + ' resize expected ' + delta + ' got ' + change);
      await history(initial, await signature());
      log(axis + ' edge resize and history OK');
    }
    await tap(a);
    await act('#cropBtn');
    const original = await signature('#cropCanvas');
    await act('#rotate');
    assert.notEqual(await signature('#cropCanvas'), original);
    await tap(await pos('#magnify', .52));
    assert(+(await find('#magnify').inputValue()) > 180);
    const zoomed = await signature('#cropCanvas');
    await drag(await pos('#cropCanvas'), await pos('#cropCanvas', .7, .63));
    assert.notEqual(zoomed, await signature('#cropCanvas'));
    await act('#recenter');
    assert.equal(await signature('#cropCanvas'), original);
    if (touch) {
      const c = await pos('#cropCanvas');
      await finger('Start', {...c, x: c.x-20}, {...c, x: c.x+20});
      for (let i = 1; i <= 8; i++) {
        await finger('Move', {...c, x: c.x-20-i*3}, {...c, x: c.x+20+i*3});
      }
      await finger('End');
      await page.waitForTimeout(450);
      assert(+(await find('#magnify').inputValue()) > 180, 'pinch failed');
      log('two-finger zoom OK');
    }
    await act('#rotate');
    await act('#cropApply');
    assert.equal(await find('.thumb canvas').nth(1).evaluate(n => n.style.transform), 'rotate(90deg)');
    await history(initial, await signature());
    log('crop, pan, rotate, reset, apply and history OK');
    await tap(a);
    await act('#remove');
    assert.equal((await names()).length, first.length - 1);
    await history(initial, await signature());
    await act('#automatic');
    await frame();
    const natural = await signature();
    if (touch) await act('[data-sheet=library]');
    await act('.thumb[data-index="1"]');
    assert(await find('#cropDialog').isVisible());
    await act('#rotate');
    await act('#cropDialog .close');
    if (touch) await act('#library .sheetClose');
    assert.equal(await signature(), natural);
    await act('#zoomIn'); await frame();
    assert.equal(await find('#scale').innerText(), '120%');
    await act('#fit');
    assert.equal(await signature(), natural);
    await act('#preview');
    assert(await find('#fullCanvas').isVisible());
    await act('#fullCanvas');
    assert(!(await find('#previewDialog').isVisible()));
    assert.deepEqual(errors, []);
    log('delete, crop cancel, preview and fit checks passed');
  } catch (error) {
    log('ERROR', error.message, errors);
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const runs = await Promise.allSettled([[false,1440,900], [true,390,844], [true,320,600], [true,812,375]].map(args => exercise(browser, ...args)));
    for (const result of runs) if (result.status === 'rejected') throw result.reason;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
