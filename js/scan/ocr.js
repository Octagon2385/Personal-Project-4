// Finds and reads lines of text in a photo with two small neural networks (PP-OCRv6 tiny).
// Pure code with no DOM, so the worker and the tests run exactly the same thing.
//
// A picture is { data, width, height } with RGBA bytes.
// A line is { text, confidence, digits, quad, chars }, where quad is [x, y] top left, top right,
// bottom right and bottom left in picture pixels, and chars holds how far along the line each letter sits (0 to 1).

const DETECT = { side: 1280, step: 32, threshold: 0.25, boxThreshold: 0.45, unclip: 1.5, minSide: 3 };
const READ = { height: 48, minWidth: 48, maxWidth: 2400, batch: 6 };
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];
const NUMBER_CHARS = '0123456789.,-+()$€£¥%@xX ';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/* ---------- Finding lines ---------- */

// Shrinks by averaging and enlarges by blending, into the blue, green, red planes the network expects.
export function toDetectorInput(picture, side = DETECT.side) {
  const { data, width, height } = picture;
  const scale = Math.min(1, side / Math.max(width, height));
  const outWidth = Math.max(DETECT.step, Math.round((width * scale) / DETECT.step) * DETECT.step);
  const outHeight = Math.max(DETECT.step, Math.round((height * scale) / DETECT.step) * DETECT.step);
  const planes = new Float32Array(3 * outWidth * outHeight);
  const size = outWidth * outHeight;
  const stepX = width / outWidth;
  const stepY = height / outHeight;
  const samplesX = Math.max(1, Math.round(stepX));
  const samplesY = Math.max(1, Math.round(stepY));
  const share = 1 / (samplesX * samplesY * 255);
  for (let y = 0; y < outHeight; y += 1) {
    for (let x = 0; x < outWidth; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let j = 0; j < samplesY; j += 1) {
        const sourceY = Math.min(height - 1, ((y + (j + 0.5) / samplesY) * stepY) | 0);
        for (let i = 0; i < samplesX; i += 1) {
          const sourceX = Math.min(width - 1, ((x + (i + 0.5) / samplesX) * stepX) | 0);
          const at = (sourceY * width + sourceX) * 4;
          red += data[at];
          green += data[at + 1];
          blue += data[at + 2];
        }
      }
      const to = y * outWidth + x;
      planes[to] = (blue * share - MEAN[0]) / SPREAD[0];
      planes[to + size] = (green * share - MEAN[1]) / SPREAD[1];
      planes[to + 2 * size] = (red * share - MEAN[2]) / SPREAD[2];
    }
  }
  return { planes, width: outWidth, height: outHeight, scaleX: width / outWidth, scaleY: height / outHeight };
}

function convexHull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const chain = [];
    for (const point of list) {
      while (chain.length > 1 && cross(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop();
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return [...half(points), ...half([...points].reverse())];
}

// The tightest rectangle around a hull, at any angle.
function tightestBox(hull) {
  let best = null;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-6) continue;
    const ux = (b[0] - a[0]) / length;
    const uy = (b[1] - a[1]) / length;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const [x, y] of hull) {
      const u = x * ux + y * uy;
      const v = -x * uy + y * ux;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const area = (maxU - minU) * (maxV - minV);
    if (!best || area < best.area) best = { area, ux, uy, minU, maxU, minV, maxV };
  }
  return best;
}

// Turns the network's heat map into boxes: one per patch of hot pixels, grown a little to cover whole letters.
export function heatToQuads(heat, width, height, scaleX, scaleY) {
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const quads = [];
  for (let start = 0; start < heat.length; start += 1) {
    if (seen[start] || heat[start] < DETECT.threshold) continue;
    let top = 0;
    let count = 0;
    let sum = 0;
    const rows = new Map();
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const at = stack[--top];
      const x = at % width;
      const y = (at / width) | 0;
      count += 1;
      sum += heat[at];
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      if (x > 0 && !seen[at - 1] && heat[at - 1] >= DETECT.threshold) { seen[at - 1] = 1; stack[top++] = at - 1; }
      if (x < width - 1 && !seen[at + 1] && heat[at + 1] >= DETECT.threshold) { seen[at + 1] = 1; stack[top++] = at + 1; }
      if (y > 0 && !seen[at - width] && heat[at - width] >= DETECT.threshold) { seen[at - width] = 1; stack[top++] = at - width; }
      if (y < height - 1 && !seen[at + width] && heat[at + width] >= DETECT.threshold) { seen[at + width] = 1; stack[top++] = at + width; }
    }
    if (count < 8 || sum / count < DETECT.boxThreshold) continue;
    const outline = [];
    rows.forEach(([left, right], y) => outline.push([left, y], [right + 1, y], [left, y + 1], [right + 1, y + 1]));
    const box = tightestBox(convexHull(outline));
    if (!box) continue;
    let along = box.maxU - box.minU;
    let across = box.maxV - box.minV;
    if (Math.min(along, across) < DETECT.minSide) continue;
    const grow = (along * across * DETECT.unclip) / (2 * (along + across));
    const centreU = (box.minU + box.maxU) / 2;
    const centreV = (box.minV + box.maxV) / 2;
    let { ux, uy } = box;
    let cx = centreU * ux - centreV * uy;
    let cy = centreU * uy + centreV * ux;
    along += 2 * grow;
    across += 2 * grow;
    // Point the long side to the right, so letters come out upright.
    if (Math.abs(ux) < Math.abs(uy)) { [ux, uy] = [uy, -ux]; [along, across] = [across, along]; }
    if (ux < 0) { ux = -ux; uy = -uy; }
    const corner = (u, v) => [
      clamp((cx + u * ux - v * uy) * scaleX, 0, width * scaleX - 1),
      clamp((cy + u * uy + v * ux) * scaleY, 0, height * scaleY - 1),
    ];
    quads.push([
      corner(-along / 2, -across / 2), corner(along / 2, -across / 2),
      corner(along / 2, across / 2), corner(-along / 2, across / 2),
    ]);
  }
  return quads;
}

/* ---------- Reading lines ---------- */

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Tall, narrow boxes hold sideways text, so turn them a quarter.
function upright(quad) {
  const across = distance(quad[0], quad[1]);
  const down = distance(quad[0], quad[3]);
  return down > across * 1.8 ? [quad[3], quad[0], quad[1], quad[2]] : quad;
}

function cropWidth(quad) {
  const across = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2;
  const down = Math.max(1, (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2);
  return clamp(Math.round((READ.height * across) / down), 8, READ.maxWidth);
}

// Copies one slanted box out of the picture, straightened, into its slot in the batch.
function fillCrop(picture, quad, width, planes, slot, batchWidth) {
  const { data, width: w, height: h } = picture;
  const { height } = READ;
  const size = batchWidth * height;
  const base = slot * 3 * size;
  const [a, b, c, d] = quad;
  const down = distance(a, d) / height;
  const taps = Math.max(1, Math.min(4, Math.round(down)));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let t = 0; t < taps; t += 1) {
        const u = (x + (t + 0.5) / taps) / width;
        const v = (y + (t + 0.5) / taps) / height;
        const px = clamp((a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + c[0] * u) * v - 0.5, 0, w - 1.001);
        const py = clamp((a[1] * (1 - u) + b[1] * u) * (1 - v) + (d[1] * (1 - u) + c[1] * u) * v - 0.5, 0, h - 1.001);
        const x0 = px | 0;
        const y0 = py | 0;
        const fx = px - x0;
        const fy = py - y0;
        const at = (y0 * w + x0) * 4;
        const under = at + w * 4;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        red += data[at] * w00 + data[at + 4] * w10 + data[under] * w01 + data[under + 4] * w11;
        green += data[at + 1] * w00 + data[at + 5] * w10 + data[under + 1] * w01 + data[under + 5] * w11;
        blue += data[at + 2] * w00 + data[at + 6] * w10 + data[under + 2] * w01 + data[under + 6] * w11;
      }
      const to = base + y * batchWidth + x;
      const share = 1 / (taps * 127.5);
      planes[to] = blue * share - 1;
      planes[to + size] = green * share - 1;
      planes[to + 2 * size] = red * share - 1;
    }
  }
}

// Picks the likeliest letter at each step, then drops repeats and blanks.
// `allowed` limits the choice, which reads a price again as digits only.
function decode(scores, offset, steps, classes, letters, usedShare, allowed) {
  let text = '';
  let total = 0;
  let last = 0;
  const chars = [];
  for (let step = 0; step < steps; step += 1) {
    const at = offset + step * classes;
    let best = 0;
    let score = scores[at];
    if (allowed) {
      for (const index of allowed) if (scores[at + index] > score) { score = scores[at + index]; best = index; }
    } else {
      for (let index = 1; index < classes; index += 1) if (scores[at + index] > score) { score = scores[at + index]; best = index; }
    }
    if (best && best !== last) {
      text += letters[best];
      total += score;
      chars.push(Math.min(1, (step + 0.5) / steps / usedShare));
    }
    last = best;
  }
  return { text, confidence: chars.length ? total / chars.length : 0, chars };
}

/* ---------- The whole job ---------- */

// `run(name, planes, shape)` runs one of the two networks and resolves to { data, dims }.
export function createReader({ run, letters }) {
  const table = ['', ...letters, ' '];
  const numberIndexes = [...NUMBER_CHARS].map((letter) => table.indexOf(letter)).filter((index) => index > 0);

  async function find(picture, side) {
    const input = toDetectorInput(picture, side);
    const { data } = await run('detect', input.planes, [1, 3, input.height, input.width]);
    return heatToQuads(data, input.width, input.height, input.scaleX, input.scaleY);
  }

  async function read(picture, quads, onLines = () => {}) {
    const jobs = quads.map((quad, index) => {
      const turned = upright(quad);
      return { index, quad, turned, width: cropWidth(turned) };
    }).sort((a, b) => a.width - b.width);
    const lines = new Array(quads.length);
    for (let from = 0; from < jobs.length; from += READ.batch) {
      const batch = jobs.slice(from, from + READ.batch);
      const width = Math.max(READ.minWidth, Math.ceil(batch[batch.length - 1].width / 8) * 8);
      const planes = new Float32Array(batch.length * 3 * READ.height * width);
      batch.forEach((job, slot) => fillCrop(picture, job.turned, job.width, planes, slot, width));
      const { data, dims } = await run('read', planes, [batch.length, 3, READ.height, width]);
      const [, steps, classes] = dims;
      const done = [];
      batch.forEach((job, slot) => {
        const offset = slot * steps * classes;
        const plain = decode(data, offset, steps, classes, table, job.width / width);
        const digits = decode(data, offset, steps, classes, table, job.width / width, numberIndexes);
        lines[job.index] = { ...plain, digits: digits.text.trim(), quad: job.quad };
        done.push(lines[job.index]);
      });
      onLines(done, Math.min(1, (from + batch.length) / jobs.length));
    }
    return lines.filter((line) => line.text.trim() && line.confidence > 0.4);
  }

  return { find, read };
}
