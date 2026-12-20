'use strict';
// Knowledge: a wiki beside the notes, kept by an agent, by an ontology of
// the user's own (ONTOLOGY.md at the top of the folder).
//
//   sources   the user's notes: read, never changed by the wiki's agent
//   the wiki  pages the agent writes (wiki/ unless ONTOLOGY.md says), one
//             per thing, each of a type, joined to others by relations
//   ontology  what types there are and which relations may join which —
//             a short note, in words, that the user and the agent share
//
// The ontology is the rule, the pages and their relations the data made by
// it (a knowledge graph). With the rule, a new source is not held against
// every page: only against the pages it names, and a relation only between
// the types it allows. Everything here is plain logic over text — no model
// — so the graph, its index and what breaks the rules are always the
// notes' own, and cost nothing to know.
//
// A page is Markdown that Obsidian reads as it is: `type:` in its front
// matter, relations as Dataview's inline fields (`about:: [[Margin]]`) or
// front matter keys (`about: "[[Margin]]"`).

const path = require('path');

const ONTOLOGY_FILE = 'ONTOLOGY.md';
const SOURCE = 'Source';

const DEFAULT_ONTOLOGY = `# Ontology

What there is in these notes, and how it may be connected. The agent keeps the wiki by it — one page per thing, each of a type below, joined only by the relations below — and Margin checks the wiki against it. Change it as you like: fewer types are better than more. (Your notes themselves are the sources: the agent reads them and never changes them.)

Wiki: wiki

## Types

- Person — someone you work with, learn from or write to
- Project — work with a goal and an end
- Topic — a subject that keeps coming back
- Concept — an idea, a method or a term you use
- Decision — something decided, and why
- Question — something still open
- Principle — how you work: a rule you keep
- Answer — a question you asked, answered from the wiki

## Relations

- about: Decision, Question, Concept, Principle, Answer -> Project, Topic, Person, Concept — what it is about
- partOf: Project, Topic, Concept -> Project, Topic — the larger thing it belongs to
- worksOn: Person -> Project — who is in it
- uses: Project, Decision -> Concept, Principle — what it is done with, or by
- answers: Decision, Answer -> Question — what settles the question
- supersedes: Decision, Principle -> Decision, Principle — the newer one that replaces the older
- contradicts: * -> * — two pages that disagree: to settle
- cites: Answer -> * — the pages an answer is made of
- from: * -> Source — the note it was read from

## Rules

- Say only what the sources say. What they don't say, the wiki doesn't either.
- What is said about a person, or by one, goes in quotes, with the note it is from.
- Update the page there is before making a new one; one page per thing (other names in \`aliases:\`).
`;

// ---- the ontology

const HEAD = /^#{1,6}\s+(.*)$/;
const ITEM = /^\s*[-*+]\s+(.*)$/;
// The parts of ONTOLOGY.md, in English or Korean (\uC885\uB958 types, \uAD00\uACC4 relations, \uADDC\uCE59 rules).
const PART = [
  ['types', /^(types?|kinds?|\uC885\uB958|\uC720\uD615)(?![\p{L}\p{N}])/iu],
  ['relations', /^(relations?|relationships?|links?|\uAD00\uACC4)(?![\p{L}\p{N}])/iu],
  ['rules', /^(rules?|conventions?|\uADDC\uCE59)(?![\p{L}\p{N}])/iu],
];
const NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_-]*$/u;
const DASH = /\s+(?:—|–|--|-)\s+/;

// ONTOLOGY.md → { wiki, types: [{ name, about }], relations: [{ name, from,
// to, about }] (from/to: type names, or ['*']), rules, problems: [{ line,
// say }] }. Source is always a type: the notes outside the wiki.
function parseOntology(text = '') {
  const out = { wiki: 'wiki', types: [], relations: [], rules: '', problems: [] };
  let part = null;
  const rules = [];
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  lines.forEach((raw, i) => {
    const head = raw.match(HEAD);
    if (head) {
      const t = head[1].trim();
      part = PART.find(([, re]) => re.test(t))?.[0] || (/^#\s/.test(raw) ? null : part === 'rules' ? 'rules' : null);
      return;
    }
    const wiki = !part && raw.match(/^\s*(?:wiki|\uC704\uD0A4)\s*:\s*(\S.*?)\s*$/i);
    if (wiki) { out.wiki = cleanDir(wiki[1]) || out.wiki; return; }
    if (part === 'rules') { rules.push(raw); return; }
    const item = raw.match(ITEM);
    if (!item || !part) return;
    const body = item[1].replace(/\*\*|`/g, '').trim();
    if (part === 'types') {
      const [name, ...rest] = body.split(DASH);
      const n = name.trim();
      if (!NAME.test(n)) { out.problems.push({ line: i, say: `“${n}” isn’t a type’s name (one word).` }); return; }
      if (!out.types.some((t) => t.name.toLowerCase() === n.toLowerCase())) out.types.push({ name: n, about: rest.join(' — ').trim() });
    } else {
      const m = body.match(/^([\p{L}\p{N}_-]+)\s*:\s*(.+?)\s*(?:->|→)\s*(.+)$/u);
      if (!m) { out.problems.push({ line: i, say: 'A relation is written “name: Type, Type -> Type”.' }); return; }
      const [to, ...about] = m[3].split(DASH);
      out.relations.push({ name: m[1], from: typeList(m[2]), to: typeList(to), about: about.join(' — ').trim() });
    }
  });
  out.rules = rules.join('\n').trim();
  if (!out.types.some((t) => t.name === SOURCE)) out.types.unshift({ name: SOURCE, about: 'your notes, outside the wiki', builtin: true });
  const known = new Set(out.types.map((t) => t.name.toLowerCase()));
  for (const r of out.relations) {
    for (const t of [...r.from, ...r.to]) if (t !== '*' && !known.has(t.toLowerCase())) out.problems.push({ say: `The relation ${r.name} names a type there isn’t: ${t}.` });
  }
  return out;
}
const typeList = (s) => s.split(/\s*(?:,|\||\/)\s*/).map((t) => t.trim()).filter(Boolean).map((t) => (/^(\*|any|anything)$/i.test(t) ? '*' : t));
const cleanDir = (s) => s.replace(/^["'`]|["'`]$/g, '').replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '').trim();
const typeOf = (onto, name) => (name ? onto.types.find((t) => t.name.toLowerCase() === String(name).toLowerCase()) : null);
const relationOf = (onto, name) => onto.relations.find((r) => r.name.toLowerCase() === String(name).toLowerCase());
const allows = (list, type) => list.includes('*') || (!!type && list.some((t) => t.toLowerCase() === type.toLowerCase()));

// ---- a page

const FENCE = /^\s{0,3}(```+|~~~+)/;
const FIELD = /^\s*(?:[-*+]\s+)?([\p{L}\p{N}_-]+)::\s*(.*)$/u;
const LINK = /\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const linksIn = (s) => [...String(s).matchAll(LINK)].map((m) => m[1].trim()).filter(Boolean);
// [text](path/to/Note.md), [text](<a note.md>), [text](Note%20name.md#part):
// a Markdown link to a note, as written (decoded), not resolved; a picture
// (![..](..)) and a web address are not.
const MDLINK = /(?<!!)\[[^\]\n]*\]\(\s*(?:<([^>\n]+?\.(?:md|markdown))(?:#[^>\n]*)?>|([^)\s<>]+?\.(?:md|markdown))(?:#[^)\s]*)?)(?:\s+"[^"\n]*")?\s*\)/gi;
const decodePath = (t) => { try { return decodeURIComponent(t); } catch { return t; } };
const mdLinksIn = (s) => [...String(s).matchAll(MDLINK)].map((m) => m[1] || m[2]).filter((t) => !/^[a-z][a-z0-9+.-]*:/i.test(t)).map(decodePath);

// The little of YAML front matter a page needs: key: value, key: [a, b],
// and a key's list on the lines under it.
function frontMatter(text) {
  const lines = text.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') return { data: {}, end: 0 };
  const end = lines.indexOf('---', 1);
  if (end < 0) return { data: {}, end: 0 };
  const data = {};
  let key = null;
  for (const l of lines.slice(1, end)) {
    const kv = l.match(/^([\p{L}\p{N}_-]+)\s*:\s*(.*)$/u);
    if (kv) {
      key = kv[1];
      const v = kv[2].trim();
      data[key] = v.startsWith('[') && !v.startsWith('[[') ? v.slice(1, -1).split(',').map(unquote).filter(Boolean) : v ? unquote(v) : [];
      continue;
    }
    const li = l.match(/^\s+-\s+(.*)$/);
    if (li && key) data[key] = [...[].concat(data[key] || []), unquote(li[1])].filter(Boolean);
  }
  return { data, end: end + 1 };
}
const unquote = (s) => String(s).trim().replace(/^["']|["']$/g, '').trim();

// A note's facts: { type, aliases, fields: [{ rel, target, line }], links:
// [names], mdLinks: [paths as written], summary }. Fields only with a [[link]] in them (a Dataview field
// like due:: 2026-12-01 is not a relation).
function pageFacts(text = '') {
  const { data, end } = frontMatter(String(text));
  const fields = [];
  for (const [k, v] of Object.entries(data)) {
    if (/^(type|aliases|alias|tags|tag|title|private|project|created|updated|date)$/i.test(k)) continue;
    for (const target of linksIn([].concat(v).join(' '))) fields.push({ rel: k, target, line: 0 });
  }
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  let fence = null;
  let summary = '';
  for (let i = end; i < lines.length; i++) {
    const l = lines[i];
    const f = l.match(FENCE);
    if (f && (!fence || f[1].startsWith(fence))) { fence = fence ? null : f[1]; continue; }
    if (fence) continue;
    const m = l.match(FIELD);
    if (m) { for (const target of linksIn(m[2])) fields.push({ rel: m[1], target, line: i }); continue; }
    if (!summary && l.trim() && !/^\s*(#|>|\||[-*+]\s+\[|!\[|<)/.test(l)) summary = plain(l).slice(0, 160);
  }
  const type = typeof data.type === 'string' ? data.type : Array.isArray(data.type) ? data.type[0] || '' : '';
  const aliases = [].concat(data.aliases || data.alias || []).filter((a) => typeof a === 'string' && a);
  return { type: type.replace(/^\[\[|\]\]$/g, ''), aliases, fields, links: [...new Set(linksIn(text))], mdLinks: [...new Set(mdLinksIn(text))], summary };
}
const plain = (l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
  .replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();

// ---- the graph

const stemOf = (rel) => path.posix.basename(rel).replace(/\.(md|markdown|mdx|txt)$/i, '');
const inDir = (rel, dir) => !!dir && (rel === dir || rel.startsWith(`${dir}/`));
// Not sources: Margin's own notes, the ontology, templates.
const OWN = /^(ONTOLOGY|AGENTS|KNOWN|LEADER|RECIPES|MACROS|CLAUDE|README)\.md$/i;
const isOwn = (rel) => OWN.test(rel) || /^templates\//i.test(rel);

// notes: [{ path, text, mtime?, private? }] → the graph by the ontology:
// { nodes: Map(path → node), byName, edges, issues, open, conflicts,
//   missing, unread, counts }. A node: { path, name, type, page (in the
// wiki), summary, aliases, out: [edge], in: [edge], private, mtime }; an
// edge: { from, rel, to (path, or null: no such page), target, line }.
function buildGraph(notes, onto) {
  const nodes = new Map();
  const byName = new Map();
  const name = (k, p) => { const key = k.toLowerCase(); if (!byName.has(key)) byName.set(key, p); };
  for (const n of notes) {
    if (isOwn(n.path)) continue;
    const facts = pageFacts(n.text);
    const page = inDir(n.path, onto.wiki);
    const type = page ? (typeOf(onto, facts.type)?.name || facts.type || '') : SOURCE;
    nodes.set(n.path, { path: n.path, name: stemOf(n.path), type, page, facts, summary: facts.summary, aliases: facts.aliases, out: [], in: [], private: !!n.private, mtime: n.mtime || 0 });
  }
  // Pages first: a name the wiki and a note share is the page.
  const order = [...nodes.values()].sort((a, b) => b.page - a.page);
  for (const n of order) { name(n.name, n.path); name(n.path.replace(/\.[^.]+$/, ''), n.path); }
  for (const n of order) for (const a of n.aliases) name(a, n.path);
  const find = (target) => byName.get(target.toLowerCase()) || byName.get(target.toLowerCase().replace(/\.(md|markdown|mdx|txt)$/i, '')) || null;

  const edges = [];
  const issues = [];
  const issue = (kind, node, say, extra = {}) => issues.push({ kind, path: node.path, name: node.name, say, ...extra });
  for (const n of nodes.values()) {
    if (n.page) {
      if (!n.facts.type) issue('type', n, 'No type: say what it is (type: in its front matter).');
      else if (!typeOf(onto, n.facts.type) || n.facts.type.toLowerCase() === SOURCE.toLowerCase()) issue('type', n, `“${n.facts.type}” isn’t a type of the ontology.`);
    }
    for (const f of n.facts.fields) {
      const rel = relationOf(onto, f.rel);
      const to = find(f.target);
      const e = { from: n.path, rel: rel ? rel.name : f.rel, to: to && to !== n.path ? to : null, target: f.target, line: f.line, known: !!rel };
      if (to === n.path) continue;
      edges.push(e);
      n.out.push(e);
      if (e.to) nodes.get(e.to).in.push(e);
      // Only the wiki is held to the rules: a source may use fields as it likes.
      if (!n.page) continue;
      if (!rel) { issue('relation', n, `“${f.rel}” isn’t a relation of the ontology.`, { line: f.line }); continue; }
      if (n.type && typeOf(onto, n.type) && !allows(rel.from, n.type)) issue('rule', n, `A ${n.type} can’t be “${rel.name}” anything (${rel.from.join(', ')} can).`, { line: f.line });
      const toType = e.to ? nodes.get(e.to).type : null;
      if (e.to && toType && typeOf(onto, toType) && !allows(rel.to, toType)) issue('rule', n, `${rel.name} goes to ${rel.to.join(', ')}, and [[${f.target}]] is a ${toType}.`, { line: f.line });
    }
  }
  // What the wiki names but has no page for: a page to write.
  const missing = new Map();
  for (const e of edges) {
    if (e.to || !e.known || !nodes.get(e.from).page) continue;
    const rel = relationOf(onto, e.rel);
    if (rel && rel.to.length === 1 && rel.to[0] === SOURCE) { issue('source', nodes.get(e.from), `[[${e.target}]] isn’t a note here.`, { line: e.line }); continue; }
    const key = e.target.toLowerCase();
    if (!missing.has(key)) missing.set(key, { name: e.target, from: [], rels: new Set() });
    const m = missing.get(key);
    if (!m.from.includes(e.from)) m.from.push(e.from);
    m.rels.add(e.rel);
  }
  // Pages alone, and pages that cite no note (the wiki says only what the notes say).
  const cited = new Set();
  for (const n of nodes.values()) {
    if (!n.page) continue;
    const sources = n.facts.links.map(find).filter((p) => p && !nodes.get(p).page);
    sources.forEach((p) => cited.add(p));
    if (!n.out.some((e) => e.known && (!e.to || nodes.get(e.to).page)) && !n.in.some((e) => e.known && nodes.get(e.from).page)) issue('alone', n, 'Nothing joins it to the rest of the wiki.');
    if (!sources.length && n.type !== 'Answer' && typeOf(onto, n.type)) issue('unsourced', n, 'It cites no note: where was it read? (from:: [[note]])');
  }
  // To settle: questions nothing answers, pages that disagree.
  const open = [...nodes.values()].filter((n) => n.page && /^question$/i.test(n.type) && !n.in.some((e) => /^answers$/i.test(e.rel)) && !n.out.some((e) => /^answeredby$/i.test(e.rel)))
    .map((n) => ({ path: n.path, name: n.name, summary: n.summary, about: n.out.filter((e) => /^about$/i.test(e.rel)).map((e) => e.target) }));
  const conflicts = edges.filter((e) => /^contradicts$/i.test(e.rel) && nodes.get(e.from).page)
    .map((e) => ({ path: e.from, name: nodes.get(e.from).name, other: e.to, otherName: e.to ? nodes.get(e.to).name : e.target }));
  // Notes no page cites: not read into the wiki yet (newest first).
  const unread = [...nodes.values()].filter((n) => !n.page && !n.private && !cited.has(n.path)).sort((a, b) => b.mtime - a.mtime).map((n) => n.path);
  const pages = [...nodes.values()].filter((n) => n.page);
  const counts = { pages: pages.length, sources: nodes.size - pages.length, read: cited.size, relations: edges.filter((e) => e.known && nodes.get(e.from).page).length, issues: issues.length };
  return { nodes, byName, find, edges, issues, open, conflicts, missing: [...missing.values()].map((m) => ({ ...m, rels: [...m.rels] })).sort((a, b) => b.from.length - a.from.length), unread, cited, counts };
}

// ---- for the agent

// The wiki's index (Karpathy's index.md, made here rather than kept): its
// pages by type, a line each. Past `max` characters, names only.
function indexText(graph, onto, max = 40000) {
  const pages = [...graph.nodes.values()].filter((n) => n.page);
  if (!pages.length) return '(The wiki has no pages yet.)';
  const typed = new Map(onto.types.filter((t) => t.name !== SOURCE).map((t) => [t.name, []]));
  for (const n of pages) { const k = typeOf(onto, n.type)?.name || '(no type)'; if (!typed.has(k)) typed.set(k, []); typed.get(k).push(n); }
  const full = (n) => `- [[${n.name}]] (${n.path})${n.aliases.length ? ` aka ${n.aliases.join(', ')}` : ''}${n.summary ? ` — ${n.summary}` : ''}`;
  const bare = (n) => `- [[${n.name}]]`;
  for (const line of [full, bare]) {
    const out = [];
    for (const [t, list] of typed) if (list.length) out.push(`## ${t} (${list.length})`, ...list.sort((a, b) => a.name.localeCompare(b.name)).map(line), '');
    const s = out.join('\n').trim();
    if (s.length <= max || line === bare) return s.slice(0, max * 2);
  }
  return '';
}

// The pages a source is likely about: the ones it names, by name or by
// another of their names, and the ones it links — the few to hold it
// against, rather than every page.
function candidates(graph, text, max = 40) {
  const low = String(text).toLowerCase();
  const out = new Map();
  const add = (p, why) => { if (p && graph.nodes.get(p)?.page && !out.has(p)) out.set(p, why); };
  for (const l of linksIn(text)) add(graph.find(l), 'linked');
  for (const n of graph.nodes.values()) {
    if (!n.page || out.size >= max) continue;
    const hit = [n.name, ...n.aliases].find((a) => a.length >= 2 && low.includes(a.toLowerCase()));
    if (hit) add(n.path, `names “${hit}”`);
  }
  return [...out].slice(0, max).map(([p, why]) => ({ path: p, name: graph.nodes.get(p).name, type: graph.nodes.get(p).type, why }));
}

// What the wiki's agent is told, whatever the task: the ontology as the
// user wrote it, how pages are written, the index, and for a note the pages
// it is likely about.
function wikiGuide({ ontologyText, onto, graph, focus, focusText }) {
  const near = focus ? candidates(graph, focusText || '') : [];
  return [
    `This folder keeps a wiki beside the user's notes, by the ontology in ${ONTOLOGY_FILE} (below).`,
    `- The user's notes (everything outside ${onto.wiki}/) are its sources. Read them; never change them, nor ${ONTOLOGY_FILE}.`,
    `- The wiki (${onto.wiki}/) is yours to write: one page per thing, at ${onto.wiki}/<Type>/<Name>.md, with \`type: <Type>\` in its front matter (a type of the ontology; never Source). Other names of it go in \`aliases: [..]\`.`,
    '- Join pages only by the ontology\'s relations, each as a line `relation:: [[Page]]` (or `[[A]], [[B]]`), and only from the types it allows to the types it allows. The note a page was read from: `from:: [[Note]]` (its name, without .md).',
    '- A page: a sentence or two of what it is first; then what the sources say of it, in short lines; then its relations. Quote what a person said, with the note it is from.',
    '- Say only what the sources say. Never make up a page, a relation or a fact the notes don\'t give.',
    '- Update a page there is (the index lists them) before making a new one; never two pages of one thing.',
    '- Where a source disagrees with a page, keep both and join them with contradicts:: (supersedes:: when the newer one is a decision that replaces the older).',
    '- Write in the language of the sources. End with a line or two on what you made and changed.',
    '',
    `The ontology (${ONTOLOGY_FILE}):`,
    '<<<',
    ontologyText.trim(),
    '>>>',
    '',
    'The wiki now (its index):',
    indexText(graph, onto),
    near.length ? `\nPages ${focus} likely bears on (by the names in it):\n${near.map((c) => `- [[${c.name}]] (${c.type}, ${c.why})`).join('\n')}` : '',
  ].join('\n');
}

// The graph as the app shows it: plain JSON.
function graphJson(graph, onto) {
  const list = [...graph.nodes.values()];
  const typeCount = {};
  for (const n of list) if (n.page) typeCount[n.type || '(no type)'] = (typeCount[n.type || '(no type)'] || 0) + 1;
  const relCount = {};
  for (const e of graph.edges) if (e.known && graph.nodes.get(e.from).page) relCount[e.rel] = (relCount[e.rel] || 0) + 1;
  return {
    wiki: onto.wiki,
    types: onto.types.map((t) => ({ ...t, count: t.name === SOURCE ? graph.counts.sources : typeCount[t.name] || 0 })),
    relations: onto.relations.map((r) => ({ ...r, count: relCount[r.name] || 0 })),
    problems: onto.problems,
    pages: list.filter((n) => n.page).map((n) => ({ path: n.path, name: n.name, type: n.type, summary: n.summary, aliases: n.aliases })),
    edges: graph.edges.filter((e) => graph.nodes.get(e.from).page || (e.to && graph.nodes.get(e.to).page)).map((e) => ({ from: e.from, rel: e.rel, to: e.to, target: e.target, known: e.known })),
    sources: list.filter((n) => !n.page && (graph.cited.has(n.path))).map((n) => ({ path: n.path, name: n.name })),
    issues: graph.issues,
    open: graph.open,
    conflicts: graph.conflicts,
    missing: graph.missing,
    unread: graph.unread.slice(0, 40).map((p) => ({ path: p, name: graph.nodes.get(p).name })),
    unreadCount: graph.unread.length,
    counts: graph.counts,
  };
}

module.exports = { mdLinksIn, ONTOLOGY_FILE, DEFAULT_ONTOLOGY, SOURCE, parseOntology, pageFacts, buildGraph, indexText, candidates, wikiGuide, graphJson, isOwn };
