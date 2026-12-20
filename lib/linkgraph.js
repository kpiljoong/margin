// The notes as a graph of their links, [[Note]] and [text](Note.md)
// (Graph, public/graph.js): who
// links to whom, the links to notes that aren't there, and the notes with
// none. Made from the graph Knowledge already keeps (lib/ontology.js
// buildGraph: every note's links, and how a name finds its note), so it
// costs nothing more to read the notes.

const path = require('path');

const NOT_NOTE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|pdf|mp3|mp4|mov|webm|wav|m4a|canvas|excalidraw|html?|csv|json)$/i;

// graph: buildGraph's → { out: Map(path → Set(path)), in: same, missing:
// Map(path → Set(name)) }. A link to itself, or to a picture or another
// file that isn't a note, is not counted.
function linkMap(graph) {
  const out = new Map();
  const inn = new Map();
  const missing = new Map();
  for (const p of graph.nodes.keys()) { out.set(p, new Set()); inn.set(p, new Set()); }
  for (const n of graph.nodes.values()) {
    const targets = [...n.facts.links.map((t) => [t, graph.find(t)]), ...(n.facts.mdLinks || []).map((t) => [t, mdTarget(graph, n.path, t)])];
    for (const [t, to] of targets) {
      if (NOT_NOTE.test(t)) continue;
      if (to === n.path) continue;
      if (to && out.has(to)) { out.get(n.path).add(to); inn.get(to).add(n.path); continue; }
      if (!missing.has(n.path)) missing.set(n.path, new Set());
      missing.get(n.path).add(t);
    }
  }
  return { out, in: inn, missing };
}

// A Markdown link's note: the path from the note's folder ("../x/A.md"),
// from the top of the vault ("/x/A.md" or "x/A.md"), or else by its name
// as a [[link]] is found. → a path, or null.
function mdTarget(graph, from, t) {
  const rel = t.replace(/^\.\//, '');
  const near = path.posix.normalize(path.posix.join(path.posix.dirname(from), rel));
  if (!rel.startsWith('/') && graph.nodes.has(near)) return near;
  const top = rel.replace(/^\/+/, '');
  if (graph.nodes.has(top)) return top;
  return graph.find(path.posix.basename(top));
}

const degree = (lm, p) => lm.out.get(p).size + lm.in.get(p).size;
const touching = (lm, p) => new Set([...lm.out.get(p), ...lm.in.get(p)]);

// The notes around one: those it links to or that link to it (hop 1),
// and with depth 2 theirs (hop 2, those most joined to hop 1 first), up to
// max in all (the rest counted in hidden). → { nodes: [{ path, hop, deg }],
// edges: [[from, to]] among them, hidden }.
function around(lm, center, { depth = 2, max = 80 } = {}) {
  if (!lm.out.has(center)) return { nodes: [], edges: [], hidden: 0 };
  const hop = new Map([[center, 0]]);
  let hidden = 0;
  const byDeg = (a, b) => degree(lm, b) - degree(lm, a) || a.localeCompare(b);
  for (const p of [...touching(lm, center)].sort(byDeg)) { if (hop.size < max) hop.set(p, 1); else hidden++; }
  if (depth > 1) {
    const score = new Map();
    for (const [p, h] of hop) if (h === 1) for (const q of touching(lm, p)) if (!hop.has(q)) score.set(q, (score.get(q) || 0) + 1);
    const second = [...score].sort((a, b) => b[1] - a[1] || byDeg(a[0], b[0]));
    for (const [q] of second) { if (hop.size < max) hop.set(q, 2); else hidden++; }
  }
  const edges = [];
  for (const p of hop.keys()) for (const q of lm.out.get(p)) if (hop.has(q)) edges.push([p, q]);
  return { nodes: [...hop].map(([path, h]) => ({ path, hop: h, deg: degree(lm, path) })), edges, hidden };
}

// Notes nothing links to and that link to nothing that is there (newest
// first, by mtime: Map(path → ms) or a function).
function orphans(lm, mtime = () => 0) {
  const at = typeof mtime === 'function' ? mtime : (p) => mtime.get(p) || 0;
  return [...lm.out.keys()].filter((p) => degree(lm, p) === 0).sort((a, b) => at(b) - at(a) || a.localeCompare(b));
}

// Other notes close in meaning (the local model's answer for the note's
// paragraphs: [[{ path, line, s, z }]], one list per paragraph) and not
// linked either way: by how many paragraphs found them, then how close.
// → [{ path, line, z, hits }].
function nearUnlinked(results, lm, center, { minZ = 2, max = 6, skip = () => false } = {}) {
  const linked = touching(lm, center);
  const by = new Map();
  for (const list of results || []) for (const x of list || []) {
    if (x.z < minZ || x.path === center || linked.has(x.path) || !lm.out.has(x.path) || skip(x.path)) continue;
    const b = by.get(x.path);
    if (!b) by.set(x.path, { path: x.path, line: x.line, z: x.z, hits: 1 });
    else { b.hits++; if (x.z > b.z) { b.z = x.z; b.line = x.line; } }
  }
  return [...by.values()].sort((a, b) => b.hits - a.hits || b.z - a.z).slice(0, max);
}

// Which notes to ask Claude about linking to center (Graph's Find links).
// found: [{ path, line, at, via, score }] — a paragraph of another note
// (its first line) near the center's paragraph number at, found by via:
// alike (the local model), name (one names the other), words, or tag (one
// few notes share); a higher score is nearer. One per note, the best by
// via in that order then score, never the center, a note linked to it
// already, or one said not to be related (off: Set of pairKey). Taken by
// turns from each via, so one kind doesn't crowd out the rest: at most max
// notes, 3 to a paragraph. → [{ at, refs: [{ path, line, via }] }], by at.
const VIA = ['alike', 'name', 'words', 'tag'];
const pairKey = (a, b) => [a, b].sort().join('\n');
function linkCandidates(lm, center, found, { off = new Set(), max = 8 } = {}) {
  if (!lm.out.has(center)) return [];
  const linked = touching(lm, center);
  const best = new Map();
  const before = (f, g) => VIA.indexOf(f.via) - VIA.indexOf(g.via) || g.score - f.score;
  for (const f of found) {
    if (!VIA.includes(f.via) || f.path === center || linked.has(f.path) || !lm.out.has(f.path) || off.has(pairKey(center, f.path))) continue;
    const had = best.get(f.path);
    if (!had || before(f, had) < 0) best.set(f.path, f);
  }
  const queues = VIA.map((v) => [...best.values()].filter((f) => f.via === v).sort(before));
  const groups = new Map();
  let taken = 0;
  while (taken < max && queues.some((q) => q.length)) {
    for (const q of queues) {
      const f = q.shift();
      if (!f || taken >= max) continue;
      const g = groups.get(f.at) || [];
      if (g.length >= 3) continue;
      groups.set(f.at, [...g, { path: f.path, line: f.line, via: f.via }]);
      taken++;
    }
  }
  return [...groups].sort((a, b) => a[0] - b[0]).map(([at, refs]) => ({ at, refs }));
}

module.exports = { linkCandidates, pairKey, mdTarget, linkMap, around, orphans, nearUnlinked, NOT_NOTE };
