import test from 'node:test';
import assert from 'node:assert/strict';
import { moveBeam } from '../js/ui/beam.js';

const FRAME = 1 / 60;

// A slow phone: the words take a while to find, then lines arrive in a few big batches.
function slowRead() {
  let beam = { at: 0, speed: 0 };
  const seen = [];
  for (let time = 0; time < 9; time += FRAME) {
    const found = time > 2;
    const read = time < 3.5 ? 0 : time < 5.5 ? 0.33 : time < 7.5 ? 0.66 : 1;
    beam = moveBeam(beam, { elapsed: FRAME, found, read });
    seen.push(beam.at);
  }
  return seen;
}

test('the light moves down without stopping, going back or jumping', () => {
  const seen = slowRead();
  const moves = seen.slice(1).map((at, i) => at - seen[i]).filter((move, i) => seen[i] < 1.08);
  assert.ok(Math.min(...moves) > 0.0001, `it stopped or went back: ${Math.min(...moves)}`);
  assert.ok(Math.max(...moves) <= 0.9 * FRAME + 1e-9, `it jumped: ${Math.max(...moves)}`);
});

test('the light waits near the top until the words are found, and leaves the photo once all are read', () => {
  let beam = { at: 0, speed: 0 };
  for (let i = 0; i < 600; i += 1) beam = moveBeam(beam, { elapsed: FRAME, found: false, read: 0 });
  assert.ok(beam.at < 0.25);
  for (let i = 0; i < 180; i += 1) beam = moveBeam(beam, { elapsed: FRAME, found: true, read: 1 });
  assert.ok(beam.at >= 1.05);
});
