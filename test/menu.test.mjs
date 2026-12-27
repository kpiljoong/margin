import test from 'node:test';
import assert from 'node:assert/strict';
import { tidyItems, stepItem, placeMenu } from '../public/menu.js';

const a = { label: 'Open' };
const b = { label: 'Bookmark' };
const c = { label: 'Copy path' };

test('tidyItems: no empty slots, a line only between two items', () => {
  assert.deepEqual(tidyItems(['-', null, a, '-', '-', false, b, '-', null]), [a, '-', b]);
  assert.deepEqual(tidyItems([null, '-']), []);
});

test('stepItem: past the lines, round the ends', () => {
  const items = [a, '-', b, c];
  assert.equal(stepItem(items, -1, 1), 0);
  assert.equal(stepItem(items, -1, -1), 3);
  assert.equal(stepItem(items, 0, 1), 2);
  assert.equal(stepItem(items, 2, -1), 0);
  assert.equal(stepItem(items, 3, 1), 0);
  assert.equal(stepItem(['-'], -1, 1), -1);
});

const view = { w: 1000, h: 800 };
const size = { w: 200, h: 300 };
const point = (x, y) => ({ left: x, right: x, top: y, bottom: y });

test('placeMenu: at the pointer, turned back where it would run off', () => {
  assert.deepEqual(placeMenu(point(100, 100), size, view), { left: 100, top: 100 });
  // Near the right edge: to the left of the pointer, not pushed under it.
  assert.deepEqual(placeMenu(point(900, 100), size, view), { left: 700, top: 100 });
  // Near the bottom: above it.
  assert.deepEqual(placeMenu(point(100, 700), size, view), { left: 100, top: 400 });
  // Taller than the room above and below: inside the window.
  assert.deepEqual(placeMenu(point(100, 200), { w: 200, h: 700 }, view), { left: 100, top: 6 });
});

test('placeMenu: below a button, or ending at its right edge', () => {
  const btn = { left: 50, right: 80, top: 10, bottom: 30 };
  assert.deepEqual(placeMenu(btn, size, view), { left: 50, top: 30 });
  const far = { left: 960, right: 990, top: 10, bottom: 30 };
  assert.deepEqual(placeMenu(far, size, view), { left: 790, top: 30 });
});

test('placeMenu: a submenu beside its item, on the left when the right is full', () => {
  const item = { left: 100, right: 300, top: 50, bottom: 76 };
  assert.deepEqual(placeMenu(item, size, view, { side: true }), { left: 300, top: 46 });
  const right = { left: 700, right: 900, top: 50, bottom: 76 };
  assert.deepEqual(placeMenu(right, size, view, { side: true }), { left: 500, top: 46 });
  // Low down: moved up to fit.
  assert.deepEqual(placeMenu({ ...item, top: 700, bottom: 726 }, size, view, { side: true }), { left: 300, top: 494 });
});
