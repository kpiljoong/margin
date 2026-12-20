// node --test (npm test): Graph — the notes as a graph of their [[links]]
// (lib/linkgraph.js) and its picture's layout (public/graph.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { layout, bounds } from '../public/graph.js';

const require = createRequire(import.meta.url);
const { parseOntology, buildGraph, DEFAULT_ONTOLOGY } = require('../lib/ontology.js');
const { linkMap, around, orphans, nearUnlinked, linkCandidates, pairKey } = require('../lib/linkgraph.js');

const notes = [
  { path: 'a.md', text: 'See [[b]] and [[c]], also [[Ghost]] and ![[pic.png]] and [[a]].', mtime: 1 },
  { path: 'b.md', text: 'Back to [[a]]. On to [[d]].', mtime: 2 },
  { path: 'c.md', text: 'Nothing here.', mtime: 3 },
  { path: 'sub/d.md', text: 'Down [[e|the e]].', mtime: 4 },
  { path: 'e.md', text: 'end', mtime: 5 },
  { path: 'lone.md', text: 'alone', mtime: 9 },
  { path: 'old-lone.md', text: 'alone too, [[Nowhere]]', mtime: 1 },
];
const graph = () => buildGraph(notes, parseOntology(DEFAULT_ONTOLOGY));

test('links: who links to whom, the ones to notes not there; not itself or a picture', () => {
  const lm = linkMap(graph());
  assert.deepEqual([...lm.out.get('a.md')].sort(), ['b.md', 'c.md']);
  assert.deepEqual([...lm.in.get('a.md')], ['b.md']);
  assert.deepEqual([...lm.out.get('b.md')].sort(), ['a.md', 'sub/d.md']);
  assert.deepEqual([...lm.in.get('e.md')], ['sub/d.md']);
  assert.deepEqual([...lm.missing.get('a.md')], ['Ghost']);
  assert.deepEqual([...lm.missing.get('old-lone.md')], ['Nowhere']);
});

test('around: hop 1, then hop 2 by how joined; the edges among them; max', () => {
  const lm = linkMap(graph());
  const one = around(lm, 'a.md', { depth: 1 });
  assert.deepEqual(one.nodes.map((n) => [n.path, n.hop]), [['a.md', 0], ['b.md', 1], ['c.md', 1]]);
  assert.deepEqual(one.edges.sort(), [['a.md', 'b.md'], ['a.md', 'c.md'], ['b.md', 'a.md']]);
  const two = around(lm, 'a.md', { depth: 2 });
  assert.deepEqual(two.nodes.map((n) => [n.path, n.hop]), [['a.md', 0], ['b.md', 1], ['c.md', 1], ['sub/d.md', 2]]);
  assert.ok(two.edges.some(([x, y]) => x === 'b.md' && y === 'sub/d.md'));
  const few = around(lm, 'a.md', { depth: 2, max: 2 });
  assert.equal(few.nodes.length, 2);
  assert.equal(few.hidden, 2);
  assert.deepEqual(around(lm, 'nope.md'), { nodes: [], edges: [], hidden: 0 });
});

test('orphans: no link either way (one to a note not there counts as none), newest first', () => {
  const g = graph();
  const lm = linkMap(g);
  assert.deepEqual(orphans(lm, (p) => g.nodes.get(p).mtime), ['lone.md', 'old-lone.md']);
});

test('close in meaning, no link: linked ones, itself, weak ones and skipped ones left out', () => {
  const lm = linkMap(graph());
  const results = [
    [{ path: 'b.md', line: 0, z: 5 }, { path: 'e.md', line: 2, z: 2.5 }, { path: 'lone.md', line: 0, z: 1.2 }],
    [{ path: 'e.md', line: 4, z: 3 }, { path: 'lone.md', line: 0, z: 2.1 }, { path: 'a.md', line: 0, z: 9 }, { path: 'old-lone.md', line: 0, z: 8 }],
  ];
  const near = nearUnlinked(results, lm, 'a.md', { skip: (p) => p === 'old-lone.md' });
  assert.deepEqual(near, [{ path: 'e.md', line: 4, z: 3, hits: 2 }, { path: 'lone.md', line: 0, z: 2.1, hits: 1 }]);
  assert.deepEqual(nearUnlinked(null, lm, 'a.md'), []);
});

test('layout: the middle at 0,0, the same each time, apart from each other', () => {
  const nodes = [{ path: 'a', hop: 0 }, { path: 'b', hop: 1 }, { path: 'c', hop: 1 }, { path: 'd', hop: 2 }];
  const edges = [['a', 'b'], ['a', 'c'], ['b', 'd']];
  const p = layout(nodes, edges);
  assert.deepEqual(p.get('a'), { x: 0, y: 0 });
  assert.deepEqual(layout(nodes, edges), p);
  const pts = [...p.values()];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) > 20);
  for (const v of pts) assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y));
  const b = bounds(p, 10);
  assert.ok(b.w > 20 && b.h > 20);
  assert.deepEqual(bounds(new Map()), { x: -100, y: -100, w: 200, h: 200 });
});

test('markdown links to notes count too: from the folder, from the top, by name; not a picture or a web page', () => {
  const md = [
    { path: 'p/one.md', text: 'See [two](two.md), [three](../q/Three%20Notes.md#part), [top](<q/four note.md>), [web](https://x.org/a.md), ![pic](p.png), [gone](nope.md).' },
    { path: 'p/two.md', text: 'By name: [x](elsewhere/Three%20Notes.md)' },
    { path: 'q/Three Notes.md', text: '' },
    { path: 'q/four note.md', text: '' },
  ];
  const lm = linkMap(buildGraph(md, parseOntology(DEFAULT_ONTOLOGY)));
  assert.deepEqual([...lm.out.get('p/one.md')].sort(), ['p/two.md', 'q/Three Notes.md', 'q/four note.md']);
  assert.deepEqual([...lm.out.get('p/two.md')], ['q/Three Notes.md']);
  assert.deepEqual([...lm.missing.get('p/one.md')], ['nope.md']);
});

test('linkCandidates: one paragraph per note, never one linked or said not related, by turns from each way found', () => {
  const lm = linkMap(graph());
  const found = [
    { path: 'c.md', line: 0, at: 0, via: 'alike', score: 3 }, // linked already
    { path: 'lone.md', line: 4, at: 1, via: 'words', score: 2 },
    { path: 'lone.md', line: 0, at: 0, via: 'alike', score: 2 }, // alike wins
    { path: 'e.md', line: 0, at: 2, via: 'tag', score: 1 },
    { path: 'old-lone.md', line: 0, at: 0, via: 'name', score: 5 },
    { path: 'sub/d.md', line: 0, at: 0, via: 'alike', score: 9 }, // said not related
    { path: 'a.md', line: 0, at: 0, via: 'alike', score: 9 }, // itself
    { path: 'gone.md', line: 0, at: 0, via: 'alike', score: 9 }, // not a note
  ];
  assert.deepEqual(linkCandidates(lm, 'a.md', found, { off: new Set([pairKey('sub/d.md', 'a.md')]) }), [
    { at: 0, refs: [{ path: 'lone.md', line: 0, via: 'alike' }, { path: 'old-lone.md', line: 0, via: 'name' }] },
    { at: 2, refs: [{ path: 'e.md', line: 0, via: 'tag' }] },
  ]);
  const many = Array.from({ length: 6 }, (_, i) => ({ path: ['lone.md', 'old-lone.md', 'e.md', 'sub/d.md', 'c.md', 'b.md'][i], line: i, at: 0, via: i < 3 ? 'alike' : 'words', score: 1 }));
  const r = linkCandidates(lm, 'c.md', many, { max: 3 });
  assert.equal(r.length, 1);
  assert.equal(r[0].refs.length, 3);
  assert.deepEqual(r[0].refs.map((x) => x.via).sort(), ['alike', 'alike', 'words']);
  assert.deepEqual(linkCandidates(lm, 'nope.md', found), []);
});
