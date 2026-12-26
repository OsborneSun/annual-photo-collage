'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../src/layout.js');
const { arrange } = window.MosaicLayout;
const shapes = [[2, 3], [3, 2], [4, 3], [3, 4], [16, 9], [9, 16]];
const photo = ([w, h]) => ({ w, h });
const near = (a, b) => Math.abs(a - b) < 1e-6;
let runs = 0, totalCrop = 0, totalGridCrop = 0, totalPhotos = 0;

function inspect(items, width, height, opts) {
  const boxes = arrange(items, width, height, opts);
  const gap = opts.gap || 0;
  assert.equal(boxes.length, items.length);
  let area = 0;
  const edges = [false, false, false, false];
  for (let i = 0; i < boxes.length; i++) {
    const { x, y, w, h } = boxes[i];
    const prev = boxes[i - 1];
    if (!prev) {
      assert(near(x, 0) && near(y, 0));
    } else if (near(y, prev.y)) {
      assert(near(x, prev.x + prev.w + gap) && near(h, prev.h),
        'Adjacent photos must fill a row from left to right');
    } else {
      assert(near(prev.x + prev.w, width) && near(x, 0) && near(y, prev.y + prev.h + gap),
        'The next photo must wrap to the left edge below a completed row');
    }
    assert(x >= 0 && y >= 0 && w > 0 && h > 0);
    assert(x + w <= width + 1e-6 && y + h <= height + 1e-6);
    edges[0] ||= near(x, 0);
    edges[1] ||= near(y, 0);
    edges[2] ||= near(x + w, width);
    edges[3] ||= near(y + h, height);
    // Expanding every tile by one gap should exactly tile the larger canvas.
    area += (w + gap) * (h + gap);
    for (let j = 0; j < i; j++) {
      const other = boxes[j];
      const dx = Math.max(x - other.x - other.w, other.x - x - w);
      const dy = Math.max(y - other.y - other.h, other.y - y - h);
      if (Math.max(dx, dy) < gap - 1e-6) assert.fail('Tile overlap or undersized gutter');
    }
  }
  assert(edges.every(Boolean));
  assert(near(area / ((width + gap) * (height + gap)), 1));
  runs++;
  return boxes;
}

function crop(boxes, items) {
  return boxes.reduce((result, { w, h }, i) => {
    const ratio = (w / h) / (items[i].w / items[i].h);
    return result + 1 - Math.min(ratio, 1 / ratio);
  }, 0);
}

let rng = 367;
function randomShape() {
  rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
  return photo(shapes[Math.floor(rng / 2 ** 32 * shapes.length)]);
}

// This mixed portrait example used to switch to columns to reduce cropping.
inspect(Array.from({ length: 15 }, (_, i) => photo(shapes[i % 6])), 1080, 1920, {});

for (const [a, b] of shapes) {
  const width = a * 317.5, height = b * 317.5;
  for (let n = 1; n <= 100; n++) {
    const items = Array.from({ length: n }, randomShape);
    const natural = inspect(items, width, height, {});
    const grid = inspect(items, width, height, { mode: 'grid' });
    if (n >= 20) {
      totalPhotos += n;
      totalCrop += crop(natural, items);
      totalGridCrop += crop(grid, items);
    }
    for (const mode of ['natural', 'grid']) {
      const opts = { mode, seed: 1009 + n, gap: 7.34 };
      const boxes = inspect(items, width, height, opts);
      assert.deepEqual(arrange(items, width, height, opts), boxes);
      const bigger = arrange(items, 4 * width, 4 * height, { ...opts, gap: opts.gap * 4 });
      bigger.forEach((box, i) => {
        for (const key of ['x', 'y', 'w', 'h']) assert(near(box[key], 4 * boxes[i][key]));
      });
    }
  }
  for (const shape of shapes) {
    const items = Array.from({ length: 100 }, () => photo(shape));
    inspect(items, width, height, { gap: 2.7 });
    inspect(items, width, height, { mode: 'grid', gap: 1.2 });
  }
  const exact = Array.from({ length: 100 }, () => photo([a, b]));
  assert(Math.abs(crop(arrange(exact, width, height), exact)) < 1e-6);
}

// Repeated aspect ratios often produce exact ties in partition costs.
// The same photo should stay in place between a phone preview and 4K export.
for (let n = 1; n <= 100; n++) {
  const items = Array.from({ length: n }, (_, i) => photo(shapes[[1, 1, 4, 0, 2][i % 5]]));
  const original = arrange(items, 1080, 1620);
  for (const scale of [330 / 1080, 4096 / 1620]) {
    const resized = arrange(items, 1080 * scale, 1620 * scale);
    resized.forEach((box, i) => {
      for (const key of ['x', 'y', 'w', 'h']) assert(near(box[key], original[i][key] * scale));
    });
  }
}

assert.deepEqual(arrange([], 300, 200), []);
assert.deepEqual(arrange([{ w: 2, h: 3 }], 300, 200), [{ x: 0, y: 0, w: 300, h: 200 }]);
const extremes = Array.from({ length: 97 }, (_, i) =>
  [{ w: 1, h: 5000 }, { w: 2000, h: 1 }, { w: 0, h: 0 }][i % 3]);
for (const mode of ['natural', 'grid']) {
  for (const gap of [0, 1.8, 1e8]) {
    const out = arrange(extremes, 130, 75, { mode, gap });
    assert.equal(out.length, extremes.length);
    assert(out.every(({ w, h }) => w > 0 && h > 0));
  }
}
const mixed = Array.from({ length: 70 }, randomShape);
assert.notDeepEqual(arrange(mixed, 2, 3), arrange(mixed, 2, 3, { seed: 93 }));
assert(totalCrop / totalPhotos < 0.10);
assert(totalCrop < totalGridCrop);
console.log('Layout checks passed:', runs, 'cases. Mean area cropped on mixed sets of 20-100 photos:',
  (100 * totalCrop / totalPhotos).toFixed(2) + '% natural,',
  (100 * totalGridCrop / totalPhotos).toFixed(2) + '% grid.');
