// The meeting pen: marks drawn over a board while talking it through — a
// laser whose trail fades at once, a pen and a highlighter that stay until
// cleared. None of it is the board's: nothing is written to the file, nothing
// is kept for ⌘Z of the board, and all of it goes in one go (X), when the pen
// is put away (Esc), when the board is closed, or (presenting) at each step.
//
// The marks are drawn in the board's world, so they stay where they were put
// when the board is zoomed or moved about.
//
//   ⌥M (or ✎): the pen on and off.  With it on:
//   L laser · P pen · H highlighter · 1–4 a colour · X all of them cleared ·
//   ⌘Z the last one taken back · Esc: the pen put away (and its marks).
//   Presenting: L P H take one up at once; a click then draws, not steps on.

const SVGNS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };

export const TOOLS = [
  ['laser', 'Laser: points, and fades at once', 'L', '✦'],
  ['pen', 'Pen: stays until cleared', 'P', '✎'],
  ['mark', 'Highlighter: stays until cleared', 'H', '▍'],
];
// On screen, in px (a mark keeps the width it was drawn at, as the board is zoomed).
export const WIDTH = { laser: 4, pen: 3, mark: 18 };
export const INKS = ['#e5484d', '#1597b8', '#2f9e5c', 'var(--fg)'];
const MARK_INK = '#f5c518';
// How long a laser's trail lasts behind the pointer, in ms.
export const TRAIL = 1100;

// The points of a stroke without the ones too close to the last kept (px in
// the stroke's own units): a steadier line, and fewer of them.
export function thin(pts, min = 1.5) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= min) out.push(p);
  }
  return out;
}

// A smooth path through the points: through the middle of each pair, the
// points themselves as the bends (a dot for one point).
export function strokePath(pts) {
  const r = (v) => Math.round(v * 10) / 10;
  if (!pts.length) return '';
  const [x0, y0] = pts[0];
  if (pts.length === 1) return `M${r(x0)} ${r(y0)}l0.01 0`;
  if (pts.length === 2) return `M${r(x0)} ${r(y0)}L${r(pts[1][0])} ${r(pts[1][1])}`;
  let d = `M${r(x0)} ${r(y0)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += `Q${r(x)} ${r(y)} ${r((x + nx) / 2)} ${r((y + ny) / 2)}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return `${d}L${r(lx)} ${r(ly)}`;
}

// A laser's points still to be seen at `now` (each point [x, y, t]).
export function liveTail(pts, now, trail = TRAIL) {
  let i = 0;
  while (i < pts.length && now - pts[i][2] > trail) i++;
  return i ? pts.slice(i) : pts;
}

export class Marker {
  // host: the element taking the pointer and the keys; world: the element
  // moved and zoomed with the board (the marks are drawn in it); toWorld(e)
  // → [x, y]; scale() → the zoom.
  constructor({ host, world, toWorld, scale, onTool = () => {} }) {
    Object.assign(this, { host, world, toWorld, scale, onTool });
    this.tool = null;
    this.ink = 0;
    this.marks = [];
    this.drawing = null;
    this.layer = svg('svg', { class: 'board-marks' });
    world.append(this.layer);
    this.bar = this.makeBar();
    this.bar.hidden = true;
    host.append(this.bar);
  }

  makeBar() {
    const bar = el('div', 'board-pen-bar');
    const button = (text, title, run) => { const b = el('button', 'board-tool', text); b.title = title; b.addEventListener('click', (e) => { e.stopPropagation(); run(); this.host.focus({ preventScroll: true }); }); return b; };
    this.toolButtons = TOOLS.map(([id, name, k, icon]) => [id, button(icon, `${name} (${k})`, () => this.on(id))]);
    this.inkButtons = INKS.map((c, i) => {
      const b = el('button', 'board-swatch');
      b.style.setProperty('--board-c', c);
      b.title = `Colour ${i + 1} (${i + 1})`;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.setInk(i); this.host.focus({ preventScroll: true }); });
      return b;
    });
    this.inks = el('span', 'board-pen-inks', ...this.inkButtons);
    bar.append(...this.toolButtons.map(([, b]) => b), this.inks, el('span', 'board-sep'),
      button('✕', 'Clear them all (X)', () => this.clear()),
      button('↵', 'Put the pen away (Esc)', () => this.off()));
    for (const ev of ['pointerdown', 'dblclick', 'wheel']) bar.addEventListener(ev, (e) => e.stopPropagation());
    return bar;
  }
  paintBar() {
    for (const [id, b] of this.toolButtons) b.classList.toggle('board-on', id === this.tool);
    this.inkButtons.forEach((b, i) => b.classList.toggle('board-on', i === this.ink));
    this.inks.hidden = this.tool === 'laser' || this.tool === 'mark';
  }

  on(tool = 'laser') {
    this.tool = tool;
    this.bar.hidden = false;
    this.host.classList.add('board-penning');
    this.paintBar();
    this.onTool(tool);
  }
  off() {
    if (!this.tool) return;
    this.tool = null;
    this.drawing = null;
    this.clear();
    this.bar.hidden = true;
    this.host.classList.remove('board-penning');
    this.onTool(null);
  }
  toggle() { if (this.tool) this.off(); else this.on(this.last || 'laser'); }
  setInk(i) { this.ink = i; if (this.tool !== 'pen') this.on('pen'); else this.paintBar(); }
  clear() {
    for (const m of this.marks) m.el.remove();
    this.marks = [];
  }
  undo() {
    const m = this.marks.filter((x) => x.tool !== 'laser').pop();
    if (!m) return;
    m.el.remove();
    this.marks = this.marks.filter((x) => x !== m);
  }

  // ---- the pointer (true: taken)
  down(e) {
    if (!this.tool || e.button !== 0) return false;
    e.preventDefault();
    this.last = this.tool;
    const [x, y] = this.toWorld(e);
    const width = WIDTH[this.tool] / (this.scale() || 1);
    const path = svg('path', { class: `board-mark board-mark-${this.tool}`, 'stroke-width': String(Math.round(width * 100) / 100) });
    path.style.stroke = this.tool === 'mark' ? MARK_INK : this.tool === 'laser' ? INKS[0] : INKS[this.ink];
    const m = { tool: this.tool, el: path, pts: [[x, y, performance.now()]], min: 1.5 / (this.scale() || 1) };
    this.layer.append(path);
    this.marks.push(m);
    this.drawing = m;
    this.drawMark(m);
    this.host.setPointerCapture?.(e.pointerId);
    if (m.tool === 'laser') this.fade();
    return true;
  }
  move(e) {
    const m = this.drawing;
    if (!m) return false;
    const [x, y] = this.toWorld(e);
    const q = m.pts[m.pts.length - 1];
    if (Math.hypot(x - q[0], y - q[1]) < m.min) { if (m.tool === 'laser') q[2] = performance.now(); return true; }
    m.pts.push([x, y, performance.now()]);
    if (m.tool !== 'laser') this.drawMark(m);
    return true;
  }
  up() {
    if (!this.drawing) return false;
    const m = this.drawing;
    this.drawing = null;
    if (m.tool !== 'laser') { m.pts = thin(m.pts, m.min * 2); this.drawMark(m); }
    return true;
  }
  drawMark(m, pts = m.pts) { m.el.setAttribute('d', strokePath(pts)); }

  // The lasers' trails, shorter each frame, until none is left.
  fade() {
    if (this.fading) return;
    const step = () => {
      const now = performance.now();
      for (const m of this.marks.filter((x) => x.tool === 'laser')) {
        // The point under a pointer held still stays lit.
        if (m === this.drawing) m.pts[m.pts.length - 1][2] = Math.max(m.pts[m.pts.length - 1][2], now - TRAIL / 2);
        const tail = liveTail(m.pts, now);
        if (!tail.length) { m.el.remove(); this.marks = this.marks.filter((x) => x !== m); continue; }
        m.pts = tail;
        this.drawMark(m);
      }
      if (this.marks.some((x) => x.tool === 'laser')) this.fading = requestAnimationFrame(step); else this.fading = null;
    };
    this.fading = requestAnimationFrame(step);
  }

  // ---- the keys (true: taken). Presenting, L P H take up a tool.
  key(e, { presenting = false } = {}) {
    if (e.isComposing || e.keyCode === 229) return false;
    const mod = e.metaKey || e.ctrlKey;
    const handled = () => { e.preventDefault(); e.stopPropagation(); return true; };
    if (e.altKey && !mod && e.code === 'KeyM') { this.toggle(); return handled(); }
    const tool = !mod && !e.altKey ? TOOLS.find(([, , k]) => `Key${k}` === e.code)?.[0] : null;
    if (!this.tool) {
      if (presenting && tool) { this.on(tool); return handled(); }
      return false;
    }
    if (mod && !e.altKey && e.key.toLowerCase() === 'z' && !e.shiftKey) { this.undo(); return handled(); }
    if (mod || e.altKey) return false;
    if (e.key === 'Escape') { this.off(); return handled(); }
    if (tool) { this.on(tool); return handled(); }
    if (/^[1-4]$/.test(e.key)) { this.setInk(Number(e.key) - 1); return handled(); }
    if (e.code === 'KeyX' || (!presenting && (e.key === 'Delete' || e.key === 'Backspace'))) { this.clear(); return handled(); }
    if (e.code === 'KeyM') { this.off(); return handled(); }
    // Presenting: the rest (Space, the arrows) steps on as before.
    return !presenting && e.key.length === 1 && e.key !== ' ' ? handled() : false;
  }
}
