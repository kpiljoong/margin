// node --test (npm test): Knowledge — the ontology, the wiki's graph by it,
// what breaks it, and what the agent is told (lib/ontology.js); the
// buffer's pieces (public/wiki.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { neighbours, typeHue, wikiTasks } from '../public/wiki.js';

const { parseOntology, pageFacts, buildGraph, indexText, candidates, wikiGuide, graphJson, DEFAULT_ONTOLOGY } = createRequire(import.meta.url)('../lib/ontology.js');

const page = (type, body) => `---\ntype: ${type}\n---\n${body}`;
const vault = () => [
  { path: '2026-11-20 Weekly.md', text: 'We decided to ship on Oct 1.\nAlex: "keep it small"', mtime: 2 },
  { path: 'Ideas.md', text: 'Pricing could be per seat.', mtime: 3 },
  { path: 'Secret.md', text: 'x', mtime: 4, private: true },
  { path: 'AGENTS.md', text: 'rules' },
  { path: 'wiki/Project/Margin.md', text: '---\ntype: Project\naliases: [Notes app]\n---\nA notes app.\n\nfrom:: [[2026-11-20 Weekly]]\npartOf:: [[Tools]]' },
  { path: 'wiki/Decision/Ship Oct 1.md', text: page('Decision', 'Ship on Oct 1.\nabout:: [[Margin]]\nfrom:: [[2026-11-20 Weekly]]\nanswers:: [[When to ship]]\nworksOn:: [[Margin]]') },
  { path: 'wiki/Question/Pricing.md', text: page('Question', 'How much?\nabout:: [[Margin]]') },
  { path: 'wiki/Decision/Ship Nov 1.md', text: page('Decision', 'Ship on Nov 1.\ncontradicts:: [[Ship Oct 1]]\nfrom:: [[Ideas]]\nabout:: [[Margin]]') },
];

test('the starter ontology: its wiki folder, its types (Source always one) and relations, with nothing wrong', () => {
  const o = parseOntology(DEFAULT_ONTOLOGY);
  assert.equal(o.wiki, 'wiki');
  assert.deepEqual(o.types.map((t) => t.name), ['Source', 'Person', 'Project', 'Topic', 'Concept', 'Decision', 'Question', 'Principle', 'Answer']);
  assert.deepEqual(o.relations.find((r) => r.name === 'answers'), { name: 'answers', from: ['Decision', 'Answer'], to: ['Question'], about: 'what settles the question' });
  assert.deepEqual(o.relations.find((r) => r.name === 'contradicts').from, ['*']);
  assert.deepEqual(o.problems, []);
  assert.match(o.rules, /Say only what the sources say/);
});

test('an ontology of one’s own, in Korean headings: its folder, and the types a relation names that aren’t there', () => {
  const o = parseOntology('# \uB0B4 \uC628\uD1A8\uB85C\uC9C0\n\n\uC704\uD0A4: notes/wiki/\n\n## \uC885\uB958\n- **\uAC15\uC758** — \uD55C \uBC88\uC758 \uAC15\uC758\n- \uAE30\uAD00 - \uAC15\uC758\uB97C \uC5F0 \uACF3\n- two words — no\n\n## \uAD00\uACC4\n- \uC8FC\uCD5C: \uAC15\uC758 -> \uAE30\uAD00 — \uC5B4\uB514\uC11C\n- \uB2E4\uB8EC\uB2E4: \uAC15\uC758 → \uC8FC\uC81C\n- broken line\n');
  assert.equal(o.wiki, 'notes/wiki');
  assert.deepEqual(o.types.map((t) => t.name), ['Source', '\uAC15\uC758', '\uAE30\uAD00']);
  assert.deepEqual(o.relations.map((r) => [r.name, r.from, r.to]), [['\uC8FC\uCD5C', ['\uAC15\uC758'], ['\uAE30\uAD00']], ['\uB2E4\uB8EC\uB2E4', ['\uAC15\uC758'], ['\uC8FC\uC81C']]]);
  assert.equal(o.problems.length, 3, JSON.stringify(o.problems));
  assert.match(o.problems.at(-1).say, /\uC8FC\uC81C/);
});

test('a page’s facts: its type and other names, relations from fields and front matter (links only), its first line', () => {
  const f = pageFacts('---\ntype: Decision\naliases:\n  - Launch date\nabout: "[[Margin]]"\ndue: 2026-12-01\n---\n# Ship\n\nWe ship **on Oct 1**.\n- uses:: [[Small steps]], [[Docs|the docs]]\ndue:: 2026-10-01\n```\nfrom:: [[Not this]]\n```\n');
  assert.equal(f.type, 'Decision');
  assert.deepEqual(f.aliases, ['Launch date']);
  assert.deepEqual(f.fields.map((x) => [x.rel, x.target]), [['about', 'Margin'], ['uses', 'Small steps'], ['uses', 'Docs']]);
  assert.equal(f.summary, 'We ship on Oct 1.');
});

test('the graph: pages and notes joined by the ontology’s relations; what breaks it, what is open, what to write, what is not read in', () => {
  const o = parseOntology(DEFAULT_ONTOLOGY);
  const g = buildGraph(vault(), o);
  assert.equal(g.nodes.has('AGENTS.md'), false, 'Margin’s own notes are not sources');
  assert.deepEqual(g.counts, { pages: 4, sources: 3, read: 2, relations: 10, issues: 2 });
  assert.deepEqual(g.issues.map((x) => [x.kind, x.name]), [['rule', 'Ship Oct 1'], ['unsourced', 'Pricing']]);
  assert.match(g.issues[0].say, /A Decision can’t be “worksOn”/);
  assert.deepEqual(g.open.map((q) => [q.name, q.about]), [['Pricing', ['Margin']]]);
  assert.deepEqual(g.conflicts, [{ path: 'wiki/Decision/Ship Nov 1.md', name: 'Ship Nov 1', other: 'wiki/Decision/Ship Oct 1.md', otherName: 'Ship Oct 1' }]);
  assert.deepEqual(g.missing.map((m) => [m.name, m.rels]), [['Tools', ['partOf']], ['When to ship', ['answers']]]);
  assert.deepEqual(g.unread, [], 'both notes are cited; the private one is never offered');
  assert.equal(g.find('notes app'), 'wiki/Project/Margin.md', 'by another of its names');
});

test('a relation to the wrong type, one the ontology hasn’t, a page with no type, and a page alone', () => {
  const o = parseOntology(DEFAULT_ONTOLOGY);
  const g = buildGraph([
    { path: 'n.md', text: 'x' },
    { path: 'wiki/Person/Alex.md', text: page('Person', 'Alex.\nfrom:: [[n]]\nabout:: [[Margin]]\nlikes:: [[Margin]]') },
    { path: 'wiki/Project/Margin.md', text: page('Project', 'App.\nfrom:: [[n]]\npartOf:: [[Alex]]') },
    { path: 'wiki/Loose.md', text: 'No type.\nfrom:: [[n]]' },
    { path: 'wiki/Topic/Alone.md', text: page('Topic', 'Alone.\nfrom:: [[n]]') },
  ], o);
  const said = g.issues.map((x) => `${x.kind} ${x.name}: ${x.say}`);
  assert.ok(said.some((s) => /^rule Alex: A Person can’t be “about”/.test(s)), said.join('\n'));
  assert.ok(said.some((s) => /^relation Alex: “likes” isn’t a relation/.test(s)));
  assert.ok(said.some((s) => /^rule Margin: partOf goes to Project, Topic, and \[\[Alex\]\] is a Person/.test(s)));
  assert.ok(said.some((s) => /^type Loose: No type/.test(s)));
  assert.ok(said.some((s) => /^alone Alone:/.test(s)));
});

test('the index by type, and the few pages a new note is held against — the ones it names — in what the agent is told', () => {
  const o = parseOntology(DEFAULT_ONTOLOGY);
  const g = buildGraph(vault(), o);
  assert.equal(indexText(g, o), [
    '## Project (1)', '- [[Margin]] (wiki/Project/Margin.md) aka Notes app — A notes app.', '',
    '## Decision (2)', '- [[Ship Nov 1]] (wiki/Decision/Ship Nov 1.md) — Ship on Nov 1.', '- [[Ship Oct 1]] (wiki/Decision/Ship Oct 1.md) — Ship on Oct 1.', '',
    '## Question (1)', '- [[Pricing]] (wiki/Question/Pricing.md) — How much?'].join('\n'));
  assert.match(indexText(g, o, 50), /^## Project \(1\)\n- \[\[Margin\]\]\n/, 'past its size, names only');
  assert.deepEqual(candidates(g, 'The notes app needs [[Pricing]].').map((c) => [c.name, c.why]), [['Pricing', 'linked'], ['Margin', 'names “Notes app”']]);
  const guide = wikiGuide({ ontologyText: DEFAULT_ONTOLOGY, onto: o, graph: g, focus: 'Ideas.md', focusText: 'pricing per seat' });
  assert.match(guide, /never change them, nor ONTOLOGY\.md/);
  assert.match(guide, /at wiki\/<Type>\/<Name>\.md/);
  assert.match(guide, /Pages Ideas\.md likely bears on \(by the names in it\):\n- \[\[Pricing\]\] \(Question, names “Pricing”\)/);
});

test('the buffer: the graph as JSON, a page’s neighbours both ways, a colour a type, the tasks', () => {
  const o = parseOntology(DEFAULT_ONTOLOGY);
  const d = graphJson(buildGraph(vault(), o), o);
  assert.equal(d.types.find((t) => t.name === 'Decision').count, 2);
  assert.equal(d.relations.find((r) => r.name === 'about').count, 3);
  assert.deepEqual(d.sources.map((s) => s.name).sort(), ['2026-11-20 Weekly', 'Ideas']);
  const n = neighbours(d, 'wiki/Decision/Ship Oct 1.md');
  assert.deepEqual(n.map((x) => [x.name, x.type, x.rel, x.out]), [
    ['Margin', 'Project', 'about', true], ['2026-11-20 Weekly', 'Source', 'from', true], ['When to ship', null, 'answers', true], ['Margin', 'Project', 'worksOn', true],
    ['Ship Nov 1', 'Decision', 'contradicts', false]]);
  assert.equal(typeHue(d.types, 'Source'), null);
  assert.notEqual(typeHue(d.types, 'Person'), typeHue(d.types, 'Project'));
  assert.match(wikiTasks.ingest('inbox/Call with Alex.md'), /^Read inbox\/Call with Alex\.md into the wiki.*from:: \[\[Call with Alex\]\]\)\. Don't change the note\.$/);
  assert.match(wikiTasks.fix(d.issues), /- wiki\/Decision\/Ship Oct 1\.md:8: A Decision can’t be/);
});
