// Graph: a note and the notes around it by their [[links]] (server.js
// graphAround), laid out by springs (links pull, every note pushes the
// others away) and drawn as SVG, moving as they settle. A click on a note
// opens it (⌥-click: puts it in the middle), a drag moves it (the ones joined
// to it follow); the wheel zooms, a drag elsewhere moves the view.

const SVG_NS = 'http://www.w3.org/2000/svg';
const GRAVITY = 0.06;

// A number from a string, the same each time (a note's place to start).
function hash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
  return (x >>> 0) / 4294967296;
}

// The springs, step by step, as d3-force does them (Obsidian's graph moves
// so): every note has a speed that the forces change and friction slows,
// and the forces fade as the picture settles (alpha), so it glides to rest.
// nodes [{ path, hop }], edges [[from, to]]; from: where notes were
// (Map(path → { x, y })) so they go on from there. The middle one stays at
// 0,0. tick() moves them once; done when they have settled.
const CHARGE = -260;      // how hard notes push each other away
const CHARGE_MAX = 420;   // and only within this
const FRICTION = 0.4;     // of the speed lost each step
const ALPHA_DECAY = 0.0228; // settled in about 300 steps
const ALPHA_MIN = 0.004;
export function simulation(nodes, edges, { len = 60, from = null } = {}) {
  const pts = nodes.map((n) => {
    const was = from?.get(n.path);
    const p = { path: n.path, hop: n.hop, x: 0, y: 0, vx: 0, vy: 0, fixed: n.hop === 0 };
    if (n.hop === 0) return p;
    if (was) { p.x = was.x; p.y = was.y; return p; }
    const a = hash(n.path) * Math.PI * 2;
    const r = n.hop * len * (0.5 + hash(`${n.path}#r`) * 0.5);
    p.x = Math.cos(a) * r;
    p.y = Math.sin(a) * r;
    return p;
  });
  const at = new Map(pts.map((p, i) => [p.path, i]));
  const links = edges.map(([a, b]) => [at.get(a), at.get(b)]).filter(([a, b]) => a != null && b != null && a !== b);
  const count = pts.map(() => 0);
  for (const [a, b] of links) { count[a]++; count[b]++; }
  // A link to a note with many is weaker (d3's default), so a hub doesn't
  // pull all of its notes into a knot.
  const springs = links.map(([a, b]) => ({ a, b, k: 1 / Math.min(count[a], count[b]), bias: count[a] / (count[a] + count[b]) }));
  let alpha = from ? 0.5 : 1;
  let target = 0;
  const far2 = CHARGE_MAX * CHARGE_MAX;
  function tick() {
    alpha += (target - alpha) * ALPHA_DECAY;
    for (const s of springs) {
      const a = pts[s.a];
      const b = pts[s.b];
      let dx = b.x + b.vx - a.x - a.vx;
      let dy = b.y + b.vy - a.y - a.vy;
      const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const l = ((d - len) / d) * alpha * s.k;
      dx *= l; dy *= l;
      b.vx -= dx * s.bias; b.vy -= dy * s.bias;
      a.vx += dx * (1 - s.bias); a.vy += dy * (1 - s.bias);
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 > far2) continue;
        if (d2 < 1) { dx = hash(a.path + b.path) - 0.5 || 0.1; dy = hash(b.path + a.path) - 0.5 || 0.1; d2 = Math.max(1, dx * dx + dy * dy); }
        const w = (CHARGE * alpha) / d2;
        a.vx += dx * w; a.vy += dy * w;
        b.vx -= dx * w; b.vy -= dy * w;
      }
    }
    for (const p of pts) {
      if (p.fixed) { p.vx = 0; p.vy = 0; continue; }
      // Drawn toward the middle a little, so the ones apart don't drift off.
      p.vx -= p.x * GRAVITY * alpha;
      p.vy -= p.y * GRAVITY * alpha;
      p.vx *= 1 - FRICTION;
      p.vy *= 1 - FRICTION;
      p.x += p.vx;
      p.y += p.vy;
    }
  }
  return {
    tick,
    get done() { return alpha < ALPHA_MIN && target === 0; },
    // Held where the pointer is (a drag): the others stay awake meanwhile,
    // and come to rest after it is let go.
    pin(path, x, y) { const p = pts[at.get(path)]; if (!p) return; p.x = x; p.y = y; p.fixed = true; target = 0.3; alpha = Math.max(alpha, 0.3); },
    unpin(path) { const p = pts[at.get(path)]; if (p && p.hop !== 0) p.fixed = false; target = 0; },
    places: () => new Map(pts.map((p) => [p.path, { x: p.x, y: p.y }])),
  };
}

// The springs settled at once → Map(path → { x, y }). The same input gives
// the same picture.
export function layout(nodes, edges, opts = {}) {
  const sim = simulation(nodes, edges, opts);
  for (let i = 0; i < 2000 && !sim.done; i++) sim.tick();
  return sim.places();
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

// data: graphAround's answer → the picture (an <svg>), moving as it settles
// (at once with reduced motion). onOpen(path): a click, open it;
// onPick(path): an ⌥-click, put it in the middle; from: where the notes were in the picture before
// (svg.graphPlaces()), so the ones in both glide to their new places.
// svg.graphRun() goes on after it was out of view; svg.graphStop() stops it
// for good.
export function graphPicture(data, { onPick, onOpen, from = null }) {
  const center = data.nodes.find((n) => n.hop === 0)?.path;
  const o = center && from?.get(center);
  const seed = o ? new Map([...from].map(([p, v]) => [p, { x: v.x - o.x, y: v.y - o.y }])) : null;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // suggest: [[from, to]] links Claude found that aren't there yet (dashed);
  // they hold the notes as links do.
  const suggest = data.suggest || [];
  const edges = [...data.edges, ...suggest];
  const places = layout(data.nodes, edges, { from: seed });
  const sim = simulation(data.nodes, edges, { from: seed });
  const box = bounds(places);
  const view = { ...box };
  const root = svg('svg', { class: `margin-graph-svg${data.nodes.length > 40 ? ' crowded' : ''}`, viewBox: `${view.x} ${view.y} ${view.w} ${view.h}`, role: 'img' });
  const lines = svg('g', { class: 'margin-graph-edges' });
  const dots = svg('g', { class: 'margin-graph-nodes' });
  root.append(lines, dots);
  const next = new Map(data.nodes.map((n) => [n.path, new Set()]));
  const lineEls = [];
  const start = still ? places : sim.places();
  for (const [i, [a, b]] of edges.entries()) {
    const p = start.get(a);
    const q = start.get(b);
    if (!p || !q) continue;
    next.get(a).add(b); next.get(b).add(a);
    const l = svg('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: `margin-graph-edge${i >= data.edges.length ? ' suggest' : ''}` });
    l.dataset.a = a; l.dataset.b = b;
    lineEls.push(l);
    lines.append(l);
  }
  const nodeEls = new Map();
  for (const n of data.nodes) {
    const p = start.get(n.path);
    // In a crowd, a note joined only to the one it hangs from is named when
    // pointed at or zoomed into.
    const minor = n.hop > 0 && (n.hop === 2 || n.deg <= 1);
    const g = svg('g', { class: `margin-graph-node hop${n.hop}${minor ? ' minor' : ''}${n.why != null ? ' suggest' : ''}`, transform: `translate(${p.x} ${p.y})` });
    g.dataset.path = n.path;
    const r = n.hop === 0 ? 10 : radius(n.deg);
    const title = svg('title');
    title.textContent = `${n.path}\n${n.why != null ? `Not linked yet: ${n.why}` : `${n.deg} link${n.deg === 1 ? '' : 's'}`}`;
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

  // Moving: a step of the springs a frame, until settled.
  const draw = (at) => {
    for (const [p, g] of nodeEls) { const v = at.get(p); g.setAttribute('transform', `translate(${v.x} ${v.y})`); }
    for (const l of lineEls) {
      const p = at.get(l.dataset.a);
      const q = at.get(l.dataset.b);
      l.setAttribute('x1', p.x); l.setAttribute('y1', p.y); l.setAttribute('x2', q.x); l.setAttribute('y2', q.y);
    }
  };
  let frame = 0;
  let stopped = false;
  const run = () => {
    if (frame || stopped || still) return;
    frame = requestAnimationFrame(function step() {
      frame = 0;
      if (stopped) return;
      if (!root.isConnected) return; // not in view: on again with graphRun()
      sim.tick();
      draw(sim.places());
      if (!sim.done) frame = requestAnimationFrame(step);
    });
  };
  run();
  root.graphRun = run;
  root.graphPlaces = () => (still ? places : sim.places());
  root.graphStop = () => { stopped = true; cancelAnimationFrame(frame); frame = 0; sizes.disconnect(); };

  // The view: the wheel zooms about the pointer, a drag moves it.
  // Names and lines the same size on the screen however far it is zoomed
  // (--gs: the picture's units to a pixel; CSSOM, as the CSP allows).
  const fitText = () => {
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const s = Math.max(view.w / r.width, view.h / r.height);
    root.style.setProperty('--gs', String(s));
    // Zoomed in well past the whole picture: every note named.
    root.classList.toggle('near', (view.w / box.w) < 0.55);
  };
  const sizes = new ResizeObserver(() => { if (root.isConnected) fitText(); });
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
    // A note dragged: held under the pointer, the ones joined to it follow.
    if (drag.on && !still) {
      const at = toView(e);
      sim.pin(drag.on, at.x, at.y);
      run();
      return;
    }
    view.x = drag.vx - dx * drag.s;
    view.y = drag.vy - dy * drag.s;
    setView();
  });
  root.addEventListener('pointerup', (e) => {
    const d = drag;
    drag = null;
    root.classList.remove('moving');
    if (d?.on && d.moved) { sim.unpin(d.on); run(); }
    if (!d || d.moved || !d.on) return;
    // A click opens the note (as Obsidian's); with ⌥ (Alt) it only comes to
    // the middle.
    if (e.altKey) onPick(d.on); else onOpen(d.on);
  });
  return root;
}
