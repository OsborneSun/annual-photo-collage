// Each rectangle belongs to the item at the same index. Keep edges fractional
// until painting, so the same layout can be used at preview and print size.
(function (root) {
  'use strict';

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const sum = values => values.reduce((a, b) => a + b, 0);
  // Equivalent cuts can differ by rounding when the export scale changes.
  const EPS = 1e-10;

  // A very large requested gutter must still leave room for every photo.
  function safeGap(n, width, height, requested) {
    if (!(requested > 0) || n <= 1) return 0;
    let maxGap = 0;
    for (let rows = 1; rows <= n; rows++) {
      const cols = Math.ceil(n / rows);
      maxGap = Math.max(maxGap, Math.min(width / (cols - 1), height / (rows - 1)));
    }
    return Math.min(requested, maxGap * 0.65);
  }

  // All cells in a grid row share a width. Distribute the remainder over
  // several rows so there is no oversized final photo or empty trailing cell.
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

  // Dynamic programming finds contiguous row breaks. For a given row, the
  // height at which no cropping is needed is usableWidth / sum(aspectRatios).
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
    // Estimate the row count by solving for rows of equal height, including
    // gutters. Search both sides of that estimate, then score the actual crop.
    const b = (n - prefix[n]) * gap / (2 * (width + gap));
    const ideal = clamp(b + Math.sqrt(b * b + prefix[n] * (height + gap) / (width + gap)), minRows, maxRows);
    let best;
    for (let r = Math.max(minRows, Math.floor(ideal) - 2); r <= Math.min(maxRows, Math.ceil(ideal) + 2); r++) {
      const usable = height - gap * (r - 1);
      // With a seed, vary the preferred heights while retaining the order.
      const targets = Array.from({ length: r }, (_, i) =>
        seed ? 1 + 0.23 * Math.sin(seed * 73.15 + i * 10.37 + r) : 1);
      const factor = usable / sum(targets);
      const counts = partition(prefix, width, gap, maxCols, targets.map(t => t * factor));
      let choice = fitRows(prefix, counts, width, usable, gap);
      // A balanced partition may clip every image after fitting to height.
      // Try nudging each boundary by one image before accepting that crop.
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

    // A different seed can yield identical breaks, especially in even grids.
    // In that case use the better-fitting adjacent row count, keeping every
    // photo at its original index. Only the explicit layout switch passes previous.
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
    // Keep the library's reading order, even on tall canvases. The optimizer
    // can change row breaks and heights, but never switch to filling columns.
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
