// Graph: a note and the notes around it by their [[links]] (server.js
// graphAround), laid out by springs (links pull, every note pushes the
// others away) and drawn as SVG. A click on a note puts it in the middle, a
// double click opens it; the wheel zooms, a drag moves the view.

const SVG_NS = 'http://www.w3.org/2000/svg';
const GRAVITY = 0.02;

// A number from a string, the same each time (a note's place to start).
function hash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
  return (x >>> 0) / 4294967296;
}

// nodes: [{ path, hop }], edges: [[from, to]] → Map(path → { x, y }), the
// middle one (hop 0) at 0,0. The same input gives the same picture.
export function layout(nodes, edges, { steps = 300, len = 70 } = {}) {
  const pts = nodes.map((n) => {
    const a = hash(n.path) * Math.PI * 2;
    const r = n.hop === 0 ? 0 : n.hop * len * (0.8 + hash(`${n.path}#r`) * 0.4);
    return { path: n.path, hop: n.hop, x: r ? Math.cos(a) * r : 0, y: r ? Math.sin(a) * r : 0, dx: 0, dy: 0 };
  });
  const at = new Map(pts.map((p, i) => [p.path, i]));
  const links = edges.map(([a, b]) => [at.get(a), at.get(b)]).filter(([a, b]) => a != null && b != null);
  const k = len;
  const far = (k * 3) ** 2;
  let temp = len;
  for (let s = 0; s < steps; s++) {
    for (const p of pts) { p.dx = 0; p.dy = 0; }
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i];
        const b = pts[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        // Only near ones push: a crowd far off doesn't drive a group away.
        if (d2 > far) continue;
        if (d2 < 0.01) { dx = 0.1 * (hash(a.path + b.path) - 0.5); dy = 0.1; d2 = dx * dx + dy * dy; }
        const f = (k * k) / d2;
        a.dx += dx * f; a.dy += dy * f;
        b.dx -= dx * f; b.dy -= dy * f;
      }
    }
    for (const [i, j] of links) {
      const a = pts[i];
      const b = pts[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      // A link wants its length: it pulls when longer, pushes when shorter.
      const f = (d - k) / d;
      a.dx -= dx * f; a.dy -= dy * f;
      b.dx += dx * f; b.dy += dy * f;
    }
    for (const p of pts) {
      // Drawn toward the middle a little, so the ones apart don't drift off.
      p.dx -= p.x * GRAVITY; p.dy -= p.y * GRAVITY;
      if (p.hop === 0) continue;
      const d = Math.sqrt(p.dx * p.dx + p.dy * p.dy) || 1;
      const m = Math.min(d, temp);
      p.x += (p.dx / d) * m;
      p.y += (p.dy / d) * m;
    }
    temp = Math.max(1, temp * 0.98);
  }
  return new Map(pts.map((p) => [p.path, { x: p.x, y: p.y }]));
}

// The box around the points, with room for the names.
export function bounds(places, pad = 60) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const { x, y } of places.values()) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!Number.isFinite(x0)) return { x: -100, y: -100, w: 200, h: 200 };
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

const radius = (deg) => Math.min(13, 4 + Math.sqrt(deg) * 1.6);

function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// data: graphAround's answer → the picture (an <svg>). onPick(path): put it
// in the middle; onOpen(path): open it.
export function graphPicture(data, { onPick, onOpen }) {
  const places = layout(data.nodes, data.edges);
  const box = bounds(places);
  const view = { ...box };
  const root = svg('svg', { class: `margin-graph-svg${data.nodes.length > 40 ? ' crowded' : ''}`, viewBox: `${view.x} ${view.y} ${view.w} ${view.h}`, role: 'img' });
  const lines = svg('g', { class: 'margin-graph-edges' });
  const dots = svg('g', { class: 'margin-graph-nodes' });
  root.append(lines, dots);
  const next = new Map(data.nodes.map((n) => [n.path, new Set()]));
  const lineEls = [];
  for (const [a, b] of data.edges) {
    const p = places.get(a);
    const q = places.get(b);
    if (!p || !q) continue;
    next.get(a).add(b); next.get(b).add(a);
    const l = svg('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'margin-graph-edge' });
    l.dataset.a = a; l.dataset.b = b;
    lineEls.push(l);
    lines.append(l);
  }
  const nodeEls = new Map();
  for (const n of data.nodes) {
    const p = places.get(n.path);
    // In a crowd, a note joined only to the one it hangs from is named when
    // pointed at or zoomed into.
    const minor = n.hop > 0 && (n.hop === 2 || n.deg <= 1);
    const g = svg('g', { class: `margin-graph-node hop${n.hop}${minor ? ' minor' : ''}`, transform: `translate(${p.x} ${p.y})` });
    g.dataset.path = n.path;
    const r = n.hop === 0 ? 10 : radius(n.deg);
    const title = svg('title');
    title.textContent = `${n.path}\n${n.deg} link${n.deg === 1 ? '' : 's'}`;
    const label = svg('text', { 'text-anchor': 'middle', 'dominant-baseline': 'hanging' });
    label.style.setProperty('--r', String(r));
    label.textContent = n.name.length > 28 ? `${n.name.slice(0, 27)}\u2026` : n.name;
    g.append(title, svg('circle', { r }), label);
    nodeEls.set(n.path, g);
    dots.append(g);
  }
  // Pointing at a note: it and the notes it is joined to stand out.
  const lit = (path) => {
    root.classList.toggle('lit', !!path);
    const near = path ? next.get(path) : null;
    for (const [p, g] of nodeEls) g.classList.toggle('on', !!path && (p === path || near.has(p)));
    for (const l of lineEls) l.classList.toggle('on', !!path && (l.dataset.a === path || l.dataset.b === path));
  };
  dots.addEventListener('pointerover', (e) => lit(e.target.closest('.margin-graph-node')?.dataset.path || null));
  dots.addEventListener('pointerleave', () => lit(null));

  // The view: the wheel zooms about the pointer, a drag moves it.
  // Names and lines the same size on the screen however far it is zoomed
  // (--gs: the picture's units to a pixel; CSSOM, as the CSP allows).
  const fitText = () => {
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const s = Math.max(view.w / r.width, view.h / r.height);
    root.style.setProperty('--gs', String(s));
    root.classList.toggle('near', s < 0.9);
  };
  const sizes = new ResizeObserver(() => { if (root.isConnected) fitText(); else sizes.disconnect(); });
  sizes.observe(root);
  const setView = () => { root.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`); fitText(); };
  const toView = (e) => {
    const r = root.getBoundingClientRect();
    const s = Math.max(view.w / r.width, view.h / r.height);
    const ox = (r.width * s - view.w) / 2;
    const oy = (r.height * s - view.h) / 2;
    return { x: view.x - ox + (e.clientX - r.left) * s, y: view.y - oy + (e.clientY - r.top) * s, s };
  };
  root.addEventListener('wheel', (e) => {
    e.preventDefault();
    const at = toView(e);
    const f = Math.min(1.5, Math.max(0.67, Math.exp(e.deltaY * 0.002)));
    const w = Math.min(box.w * 4, Math.max(box.w / 8, view.w * f));
    const z = w / view.w;
    view.x = at.x - (at.x - view.x) * z;
    view.y = at.y - (at.y - view.y) * z;
    view.w = w;
    view.h *= z;
    setView();
  }, { passive: false });
  let drag = null;
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, s: toView(e).s, moved: false, on: e.target.closest('.margin-graph-node')?.dataset.path || null };
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    root.classList.add('moving');
    view.x = drag.vx - dx * drag.s;
    view.y = drag.vy - dy * drag.s;
    setView();
  });
  let clickTimer = 0;
  root.addEventListener('pointerup', () => {
    const d = drag;
    drag = null;
    root.classList.remove('moving');
    if (!d || d.moved || !d.on) return;
    // One click: to the middle (a little later, so a double click opens).
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => onPick(d.on), 250);
  });
  root.addEventListener('dblclick', (e) => {
    const p = e.target.closest('.margin-graph-node')?.dataset.path;
    if (!p) return;
    clearTimeout(clickTimer);
    onOpen(p);
  });
  return root;
}
