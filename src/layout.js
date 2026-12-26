// 自动排版返回的第 i 个矩形始终对应照片库中的第 i 张照片。
// 坐标保留小数，到实际绘制时再取整，预览和不同分辨率的导出共用同一版面。
(function (root) {
  'use strict';

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const sum = values => values.reduce((a, b) => a + b, 0);
  // 缩放可能引入微小的浮点误差，分数接近时保留先找到的分行方案。
  const EPS = 1e-10;

  // 根据张数和画幅限制间距，确保每张照片都有可用空间。
  function safeGap(n, width, height, requested) {
    if (!(requested > 0) || n <= 1) return 0;
    let maxGap = 0;
    for (let rows = 1; rows <= n; rows++) {
      const cols = Math.ceil(n / rows);
      maxGap = Math.max(maxGap, Math.min(width / (cols - 1), height / (rows - 1)));
    }
    return Math.min(requested, maxGap * 0.65);
  }

  // 网格模式下同行等宽。张数不能整除行数时，把多出的照片分摊到多行，
  // 避免最后一行只剩一张过宽的照片或出现空格。
  function grid(aspects, width, height, gap, minRows, maxRows, seed) {
    const n = aspects.length;
    const mean = sum(aspects.map(Math.log)) / n;
    let best;
    for (let r = minRows; r <= maxRows; r++) {
      const extra = n % r;
      const h = (height - (r - 1) * gap) / r;
      const counts = [];
      let score = extra ? 0.015 : 0;
      for (let row = 0; row < r; row++) {
        const count = Math.floor(n / r) + Number((row + seed) % r < extra);
        const w = (width - (count - 1) * gap) / count;
        const logAspect = Math.log(w / h);
        score += (count / n) * ((logAspect - mean) ** 2 + 0.18 * logAspect ** 2);
        counts.push(count);
      }
      if (!best || score < best.score - EPS) best = { score, counts, heights: counts.map(() => h) };
    }
    return best;
  }

  // 动态规划只在连续照片之间选择换行点。扣除间距后的行宽除以照片宽高比之和，
  // 就是该行无需裁剪的高度。用前缀和快速计算它与目标行高的偏差。
  function partition(prefix, width, gap, maxCols, targets) {
    const n = prefix.length - 1, rows = targets.length;
    const back = new Uint16Array((rows + 1) * (n + 1));
    let costs = new Float64Array(n + 1).fill(Infinity);
    costs[0] = 0;
    for (let r = 1; r <= rows; r++) {
      const next = new Float64Array(n + 1).fill(Infinity);
      const first = Math.max(r, n - (rows - r) * maxCols);
      const last = Math.min(r * maxCols, n - (rows - r));
      for (let end = first; end <= last; end++) {
        const lower = Math.max(r - 1, end - maxCols);
        for (let start = Math.min(end - 1, (r - 1) * maxCols); start >= lower; start--) {
          const usable = width - (end - start - 1) * gap;
          const ratio = targets[r - 1] * (prefix[end] - prefix[start]) / usable;
          const cost = costs[start] + (ratio - 1) ** 2 / ratio;
          if (cost < next[end] - EPS) {
            next[end] = cost;
            back[r * (n + 1) + end] = start;
          }
        }
      }
      costs = next;
    }
    const counts = [];
    let end = n;
    for (let r = rows; r > 0; r--) {
      const start = back[r * (n + 1) + end];
      counts[r - 1] = end - start;
      end = start;
    }
    return counts;
  }

  // 限制过高和过矮的行，再按比例铺满画布。评分同时考虑裁剪程度和行高差异。
  function fitRows(prefix, counts, width, usable, gap) {
    const avg = usable / counts.length;
    let start = 0;
    const heights = counts.map(count => {
      const ratioSum = prefix[start + count] - prefix[start];
      start += count;
      return (width - (count - 1) * gap) / ratioSum;
    });
    const limited = heights.map(h => clamp(h, avg * 0.55, avg * 1.65));
    const scale = usable / sum(limited);
    const final = limited.map(h => h * scale);
    let crop = 0, variance = 0;
    for (let i = 0; i < counts.length; i++) {
      crop += counts[i] * Math.abs(Math.log(final[i] / heights[i])) / (prefix.length - 1);
      variance += Math.log(final[i] / avg) ** 2 / counts.length;
    }
    return { score: crop + 0.27 * Math.sqrt(variance), counts, heights: final };
  }

  function natural(aspects, width, height, gap, minRows, maxRows, maxCols, seed) {
    const n = aspects.length;
    const prefix = [0];
    for (const a of aspects) prefix.push(prefix[prefix.length - 1] + a);
    // 先按等高行和指定间距估算行数，再比较附近几种行数的排版效果。
    const b = (n - prefix[n]) * gap / (2 * (width + gap));
    const ideal = clamp(b + Math.sqrt(b * b + prefix[n] * (height + gap) / (width + gap)), minRows, maxRows);
    let best;
    for (let r = Math.max(minRows, Math.floor(ideal) - 2); r <= Math.min(maxRows, Math.ceil(ideal) + 2); r++) {
      const usable = height - gap * (r - 1);
      // 「换一版」用 seed 改变目标行高，照片的先后顺序不变。
      const targets = Array.from({ length: r }, (_, i) =>
        seed ? 1 + 0.23 * Math.sin(seed * 73.15 + i * 10.37 + r) : 1);
      const factor = usable / sum(targets);
      const counts = partition(prefix, width, gap, maxCols, targets.map(t => t * factor));
      let choice = fitRows(prefix, counts, width, usable, gap);
      // 初次排版时尝试把相邻行的分界前后移动一张，减少铺满画布后的裁剪。
      if (!seed && Math.abs(ideal - r) < 1.5) {
        for (let i = 1; i < r; i++) {
          const current = choice.counts;
          for (const d of [-1, 1]) {
            const a = current[i - 1] + d, b = current[i] - d;
            if (a < 1 || b < 1 || a > maxCols || b > maxCols) continue;
            const shifted = current.slice();
            shifted[i - 1] = a;
            shifted[i] = b;
            const trial = fitRows(prefix, shifted, width, usable, gap);
            if (trial.score < choice.score - EPS) choice = trial;
          }
        }
      }
      if (!best || choice.score < best.score - EPS) best = choice;
    }
    return best;
  }

  function plan(aspects, width, height, gap, gridMode, seed, previous) {
    const maxCells = length => gap ? Math.min(aspects.length, 1 + Math.floor(0.66 * length / gap + EPS)) : aspects.length;
    const maxCols = maxCells(width);
    const minRows = Math.ceil(aspects.length / maxCols);
    const maxRows = maxCells(height);
    const solve = (lo, hi) => gridMode
      ? grid(aspects, width, height, gap, lo, hi, seed)
      : natural(aspects, width, height, gap, lo, hi, maxCols, seed);
    const best = solve(minRows, maxRows);
    if (!previous || previous.length !== aspects.length || minRows === maxRows) return best;

    // 仅「换一版」传入上一版矩形。若新旧分行相同（常见于均匀网格），
    // 试着增减一行，保留评分更好的可行方案。
    const counts = [];
    for (const box of previous) {
      if (box.x === 0) counts.push(0);
      counts[counts.length - 1]++;
    }
    const rows = best.counts.length;
    if (counts.length !== rows || best.counts.some((n, i) => n !== counts[i])) return best;
    if (rows === minRows) return solve(rows + 1, rows + 1);
    if (rows === maxRows) return solve(rows - 1, rows - 1);
    const fewer = solve(rows - 1, rows - 1);
    const more = solve(rows + 1, rows + 1);
    return fewer.score < more.score - EPS ? fewer : more;
  }

  function arrange(items, width, height, opts = {}) {
    if (!items.length || !(width > 0) || !(height > 0)) return [];
    const gap = safeGap(items.length, width, height, Number(opts.gap));
    const gridMode = opts.mode === 'grid';
    const seed = Number(opts.seed) >>> 0;
    const aspects = items.map(({ w, h }) => w > 0 && h > 0 ? clamp(w / h, 0.4, 2.5) : 1);
    // 所有画幅都按从左到右、从上到下的顺序填充，9:16 等竖幅也逐行排满。
    const { counts, heights } = plan(aspects, width, height, gap, gridMode, seed, opts.previous);
    const boxes = [];
    let y = 0;
    for (let row = 0; row < counts.length; row++) {
      const count = counts[row];
      const weights = aspects.slice(boxes.length, boxes.length + count);
      const unit = (width - (count - 1) * gap) / (gridMode ? count : sum(weights));
      const h = row + 1 === counts.length ? height - y : heights[row];
      let x = 0;
      for (let i = 0; i < count; i++) {
        const w = i + 1 === count ? width - x : unit * (gridMode ? 1 : weights[i]);
        boxes.push({ x, y, w, h });
        x += w + gap;
      }
      y += h + gap;
    }
    return boxes;
  }

  root.MosaicLayout = { arrange };
})(window);
