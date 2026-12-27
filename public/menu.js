// The parts of a menu that are not the page: which items show, which one the
// arrow keys go to, and where it opens.

const PAD = 6;
const isSep = (it) => it === '-';

// The items as they show: no empty slots, and a line only between two items
// (none first, last or twice).
export function tidyItems(items) {
  const out = [];
  for (const it of items) {
    if (!it) continue;
    if (isSep(it) && (!out.length || isSep(out[out.length - 1]))) continue;
    out.push(it);
  }
  while (out.length && isSep(out[out.length - 1])) out.pop();
  return out;
}

// The next item from `from` in direction `dir` (1 down, -1 up), round the
// ends, past the lines. From -1: the first (going down) or the last (up).
export function stepItem(items, from, dir) {
  const n = items.length;
  const start = from < 0 ? (dir > 0 ? -1 : n) : from;
  for (let k = 1; k <= n; k++) {
    const i = (((start + dir * k) % n) + n) % n;
    if (!isSep(items[i])) return i;
  }
  return -1;
}

// Where a menu of `size` ({ w, h }) opens in a window of `view` ({ w, h })
// beside `anchor` (a rect; a point is a rect of no size): below it from its
// left, or, for a submenu (`side`), to its right; turned to the other side
// where it would not fit, and always inside the window.
export function placeMenu(anchor, size, view, { side = false } = {}) {
  const fits = (at, len, max) => at + len <= max - PAD;
  let left;
  let top;
  if (side) {
    left = fits(anchor.right, size.w, view.w) ? anchor.right : anchor.left - size.w;
    top = anchor.top - 4;
  } else {
    left = fits(anchor.left, size.w, view.w) ? anchor.left : anchor.right - size.w;
    top = fits(anchor.bottom, size.h, view.h) ? anchor.bottom : anchor.top - size.h;
  }
  const inside = (v, len, max) => Math.max(PAD, Math.min(v, max - len - PAD));
  return { left: inside(left, size.w, view.w), top: inside(top, size.h, view.h) };
}
