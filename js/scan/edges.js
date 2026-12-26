// Finds the four corners of a receipt in a small picture, fast enough to follow it live.
// It only guides the person taking the photo, so a wrong guess does no harm.

// `picture` is { data, width, height } with RGBA bytes. Returns corners as [x, y] from 0 to 1, or null.
export function findEdges({ data, width, height }) {
  const size = width * height;
  // Paper is bright in every colour, so the darkest channel separates it from wood, cloth and skin.
  const bright = new Uint8Array(size);
  const counts = new Uint32Array(256);
  for (let i = 0; i < size; i += 1) {
    const value = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    bright[i] = value;
    counts[value] += 1;
  }
  const level = splitLevel(counts, size);
  if (level === null) return null;

  // Grow outwards from the middle over everything bright.
  const seen = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  const add = (index) => { if (!seen[index] && bright[index] > level) { seen[index] = 1; queue[tail] = index; tail += 1; } };
  for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) add(Math.floor(height / 2 + dy * height * 0.06) * width + Math.floor(width / 2 + dx * width * 0.05));
  while (head < tail) {
    const index = queue[head];
    head += 1;
    const x = index % width;
    if (x > 0) add(index - 1);
    if (x < width - 1) add(index + 1);
    if (index >= width) add(index - width);
    if (index < size - width) add(index + width);
  }
  if (tail < size * 0.07 || tail > size * 0.9) return null;

  const hull = outline(queue.subarray(0, tail), width);
  const corners = fourCorners(hull);
  if (!corners) return null;
  const area = Math.abs(corners.reduce((sum, [x, y], i) => { const [nx, ny] = corners[(i + 1) % 4]; return sum + x * ny - nx * y; }, 0)) / 2;
  // Print leaves holes, but a real sheet of paper still fills most of its outline.
  if (tail / area < 0.62) return null;
  return corners.map(([x, y]) => [x / (width - 1), y / (height - 1)]);
}

// Otsu's method: the brightness that best splits the picture in two.
function splitLevel(counts, size) {
  let total = 0;
  counts.forEach((count, value) => { total += count * value; });
  let below = 0;
  let sum = 0;
  let best = 0;
  let level = 0;
  for (let value = 0; value < 255; value += 1) {
    below += counts[value];
    sum += counts[value] * value;
    if (!below || below === size) continue;
    const gap = (total * (below / size) - sum) ** 2 / (below * (size - below));
    if (gap > best) { best = gap; level = value; }
  }
  // Too little difference between paper and table to tell them apart.
  return Math.sqrt(best) < 22 ? null : level;
}

function outline(indexes, width) {
  const rows = new Map();
  indexes.forEach((index) => {
    const x = index % width;
    const y = (index - x) / width;
    const row = rows.get(y);
    if (!row) rows.set(y, [x, x]);
    else { if (x < row[0]) row[0] = x; if (x > row[1]) row[1] = x; }
  });
  const points = [...rows].flatMap(([y, [left, right]]) => [[left, y], [right, y]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const chain = [];
    list.forEach((point) => {
      while (chain.length > 1 && turn(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop();
      chain.push(point);
    });
    chain.pop();
    return chain;
  };
  return [...half(points), ...half(points.reverse())];
}

// The smallest rectangle around the hull gives the direction, then each corner snaps to the hull.
function fourCorners(hull) {
  if (hull.length < 4) return null;
  let best = null;
  hull.forEach(([x, y], i) => {
    const [nx, ny] = hull[(i + 1) % hull.length];
    const angle = Math.atan2(ny - y, nx - x);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    hull.forEach(([px, py]) => {
      const u = px * cos + py * sin;
      const v = py * cos - px * sin;
      left = Math.min(left, u); right = Math.max(right, u); top = Math.min(top, v); bottom = Math.max(bottom, v);
    });
    const area = (right - left) * (bottom - top);
    if (!best || area < best.area) best = { area, corners: [[left, top], [right, top], [right, bottom], [left, bottom]].map(([u, v]) => [u * cos - v * sin, u * sin + v * cos]) };
  });
  const corners = best.corners.map(([cx, cy]) => hull.reduce((near, point) => (Math.hypot(point[0] - cx, point[1] - cy) < Math.hypot(near[0] - cx, near[1] - cy) ? point : near)));
  // Start from the top left and go clockwise.
  const [mx, my] = [0, 1].map((axis) => corners.reduce((sum, corner) => sum + corner[axis], 0) / 4);
  corners.sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx));
  return corners;
}
