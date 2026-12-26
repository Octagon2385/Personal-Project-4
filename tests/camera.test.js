import test from 'node:test';
import assert from 'node:assert/strict';
import { qr } from '../js/qr.js';
import { findEdges } from '../js/scan/edges.js';

function picture(width, height, isPaper) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i += 1) data.fill(isPaper(i % width, Math.floor(i / width)) ? 235 : 60, i * 4, i * 4 + 3);
  return { data, width, height };
}

test('the corners of a pale receipt on a dark table are found', () => {
  const corners = findEdges(picture(120, 160, (x, y) => x >= 30 && x < 90 && y >= 20 && y < 140));
  assert.equal(corners.length, 4);
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  [[Math.min(...xs), 0.25], [Math.max(...xs), 0.75], [Math.min(...ys), 0.125], [Math.max(...ys), 0.875]].forEach(([got, want]) => assert.ok(Math.abs(got - want) < 0.04, `${got} is not near ${want}`));
});

test('an empty table has no receipt', () => {
  assert.equal(findEdges(picture(120, 160, () => false)), null);
});

test('a QR code is square, with its three finder patterns', () => {
  const grid = qr('https://example.com/#zabc');
  assert.ok(grid.every((row) => row.length === grid.length));
  assert.equal((grid.length - 17) % 4, 0);
  const last = grid.length - 7;
  for (const [top, left] of [[0, 0], [0, last], [last, 0]]) {
    for (let y = 0; y < 7; y += 1) for (let x = 0; x < 7; x += 1) {
      const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      assert.equal(Boolean(grid[top + y][left + x]), ring !== 2, `at ${top + y}, ${left + x}`);
    }
  }
});

test('text too long for a QR code gives none', () => {
  assert.ok(!qr('x'.repeat(5000)));
});
