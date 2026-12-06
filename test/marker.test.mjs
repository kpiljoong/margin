// node --test (npm test): the meeting pen's strokes (public/marker.js) — the
// path through the points, the points thinned, a laser's trail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { strokePath, thin, liveTail, TRAIL } from '../public/marker.js';

test('a stroke: a dot for one point, a line for two, curved through the middles for more', () => {
  assert.equal(strokePath([]), '');
  assert.equal(strokePath([[1, 2]]), 'M1 2l0.01 0');
  assert.equal(strokePath([[0, 0], [10, 5]]), 'M0 0L10 5');
  assert.equal(strokePath([[0, 0], [10, 0], [10, 10], [20, 10]]), 'M0 0Q10 0 10 5Q10 10 15 10L20 10');
  assert.equal(strokePath([[0.123, 0], [1.26, 0], [2, 0]]), 'M0.1 0Q1.3 0 1.6 0L2 0');
});

test('thinned: a point too near the last kept is let go; the first always stays', () => {
  assert.deepEqual(thin([[0, 0], [0.5, 0], [2, 0], [2.4, 0.3], [5, 0]], 1.5), [[0, 0], [2, 0], [5, 0]]);
  assert.deepEqual(thin([[3, 3]]), [[3, 3]]);
});

test('a laser: the points older than its trail are gone, the rest kept as they were', () => {
  const pts = [[0, 0, 0], [1, 0, 500], [2, 0, 1000]];
  assert.equal(liveTail(pts, TRAIL), pts);
  assert.deepEqual(liveTail(pts, 500 + TRAIL + 1), [[2, 0, 1000]]);
  assert.deepEqual(liveTail(pts, 5000), []);
});
