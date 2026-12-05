// Knowledge (the Knowledge buffer; lib/ontology.js, server.js /api/wiki):
// the wiki an agent keeps beside the notes, seen by its ontology. The
// notes are the sources, the wiki's pages are the agent's, ONTOLOGY.md is
// the rule both keep — what types of thing there are, which relations may
// join which.
//
// What it shows, in the order it is for:
//   to settle   the questions nothing answers, the pages that disagree,
//               the things the wiki names with no page yet — each with what
//               the agent can do about it (a run, reviewed as any other)
//   to read in  the notes no page cites yet, newest first
//   a page      the one in view, and what it is joined to, by name
//   the wiki    its pages by type (its index)
//   the rule    the ontology, a sentence a relation, and how much of each
//   checks      what breaks the rule, each where it is
//
// Plain DOM; the app gives it its h() and what to do (deps).

const SVGNS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};

// A type's colour: its place in the ontology, round the wheel; a note (a
// source) has none.
export function typeHue(types, type) {
  const own = types.filter((t) => t.name !== 'Source');
  const i = own.findIndex((t) => t.name.toLowerCase() === String(type || '').toLowerCase());
  return i < 0 ? null : Math.round((i * 360) / Math.max(own.length, 1) + 210) % 360;
}

// The pages and notes a page is joined to: [{ path, name, type, rel, out }]
// (out: the page says it; else the other says it of the page), the page's
// own first. Notes (its sources) once each.
export function neighbours(data, at) {
  const byPath = new Map(data.pages.map((p) => [p.path, p]));
  const src = new Map((data.sources || []).map((s) => [s.path, s]));
  const out = [];
  const seen = new Set();
  const add = (path, name, rel, dir) => {
    const key = `${path || name}\0${rel}\0${dir}`;
    if (seen.has(key)) return;
    seen.add(key);
    const p = byPath.get(path);
    out.push({ path, name: p?.name || src.get(path)?.name || name, type: p ? p.type : path ? 'Source' : null, rel, out: dir });
  };
  for (const e of data.edges) if (e.from === at && e.known) add(e.to, e.target, e.rel, true);
  for (const e of data.edges) if (e.to === at && e.known) add(e.from, byPath.get(e.from)?.name || e.from, e.rel, false);
  return out;
}

// The page and what it is joined to, round it: a line a relation, named.
export function egoGraph(data, at, { onPick, max = 18 } = {}) {
  const page = data.pages.find((p) => p.path === at);
  if (!page) return null;
  const all = neighbours(data, at);
  const near = all.slice(0, max);
  const W = 560;
  const H = near.length > 10 ? 380 : 320;
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) / 2 - 44;
  const root = svg('svg', { class: 'wiki-ego', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${page.name} and what it is joined to` });
  const dot = (x, y, type, big) => {
    const hue = typeHue(data.types, type);
    return svg('circle', { cx: x, cy: y, r: big ? 9 : 6, class: `wiki-ego-dot${hue == null ? ' wiki-ego-src' : ''}`, ...(hue == null ? {} : { fill: `hsl(${hue} 62% 52%)` }) });
  };
  near.forEach((n, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(near.length, 1);
    const x = cx + R * Math.cos(a);
    const y = cy + R * Math.sin(a) * 0.82;
    const g = svg('g', { class: `wiki-ego-n${n.path ? '' : ' wiki-ego-none'}`, tabindex: n.path ? 0 : null });
    g.append(svg('line', { x1: cx, y1: cy, x2: x, y2: y, class: `wiki-ego-line${n.out ? '' : ' wiki-ego-in'}` }));
    const mx = cx + (x - cx) * 0.5;
    const my = cy + (y - cy) * 0.5;
    g.append(svg('text', { x: mx, y: my - 3, class: 'wiki-ego-rel', 'text-anchor': 'middle' }, n.out ? `${n.rel} →` : `← ${n.rel}`));
    g.append(dot(x, y, n.type, false));
    const left = x < cx - 4;
    g.append(svg('text', { x: x + (left ? -11 : 11), y: y + 4, class: 'wiki-ego-name', 'text-anchor': left ? 'end' : 'start' }, short(n.name, 22)));
    g.append(svg('title', {}, `${n.name}${n.type ? ` (${n.type})` : ' (no page yet)'}`));
    if (n.path && onPick) {
      g.addEventListener('click', () => onPick(n.path, n.type === 'Source'));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter') onPick(n.path, n.type === 'Source'); });
    }
    root.append(g);
  });
  root.append(dot(cx, cy, page.type, true));
  root.append(svg('text', { x: cx, y: cy + 26, class: 'wiki-ego-me', 'text-anchor': 'middle' }, short(page.name, 28)));
  if (all.length > near.length) root.append(svg('text', { x: W - 8, y: H - 8, class: 'wiki-ego-rel', 'text-anchor': 'end' }, `+${all.length - near.length} more`));
  return root;
}
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// The buffer. tab: { data, sel, from }; deps: { h, open(path, line),
// act(kind, item), pick(path), ontology(), init() }.
export function wikiView(tab, deps) {
  const { h } = deps;
  const d = tab.data;
  const wrap = h('div', { class: 'review wiki' });
  if (!d) { wrap.append(h('div', { class: 'empty' }, 'Loading…')); return wrap; }
  const c = d.counts;
  const from = tab.from;
  wrap.append(h('div', { class: 'review-head' },
    h('div', { class: 'task' }, 'Knowledge'),
    h('div', { class: 'meta' },
      h('span', {}, `${c.pages} page${c.pages === 1 ? '' : 's'} · ${c.relations} relation${c.relations === 1 ? '' : 's'} · ${c.read} of ${c.sources} notes read in`),
      h('span', { class: 'review-keys', title: deps.keys }, 'j k · o open · a do it · i read in · ? ask · e ontology'))));
  wrap.append(h('div', { class: 'review-note' },
    'Your notes are the sources: the agent reads them and never changes them. It writes the wiki (', h('code', {}, `${d.wiki}/`),
    '), one page per thing, joined only as the ontology allows. Each run comes back for review, as any other.'));
  wrap.append(h('div', { class: 'review-actions' },
    h('span', { class: 'grow' }, d.ontology ? `The rule: ${d.file}` : 'Margin’s starter ontology (no ONTOLOGY.md yet)'),
    from ? h('button', { class: 'btn primary', title: `The agent reads ${from} into the wiki (i)`, onclick: () => deps.act('ingest', { path: from }) }, `Read “${stemOf(from)}” in${(d.sources || []).some((x) => x.path === from) ? ' again' : ''}`) : null,
    h('button', { class: 'btn', title: 'Ask, answered from the wiki, and the answer kept as a page (?)', onclick: () => deps.act('ask') }, 'Ask…'),
    d.issues.length ? h('button', { class: 'btn', title: 'The agent fixes what breaks the ontology', onclick: () => deps.act('fix') }, `Fix ${d.issues.length}`) : null,
    h('button', { class: 'btn', title: 'Edit the ontology (e)', onclick: () => (d.ontology ? deps.ontology() : deps.init()) }, d.ontology ? 'Ontology' : 'Make ONTOLOGY.md')));

  const item = (kind, path, key, ...kids) => h('div', { class: `wiki-row kb-item wiki-${kind}`, 'data-path': path || '', 'data-hunk': key, 'data-kind': kind }, ...kids);
  const name = (n, type) => h('span', { class: 'wiki-name' }, type ? chip(h, d, type) : null, n);
  const put = (x) => { if (x) wrap.append(x); };
  const section = (title, sub, rows) => (rows.length ? h('div', { class: 'wiki-sec' }, h('h3', {}, title, sub ? h('span', { class: 'wiki-sub' }, sub) : null), rows) : null);

  // To settle: questions, disagreements, pages to write.
  const settle = [
    ...d.open.map((q) => item('open', q.path, `open:${q.path}`, name(q.name, 'Question'), h('span', { class: 'wiki-say' }, q.summary || ''), h('span', { class: 'wiki-act' }, 'a: answer from the notes'))),
    ...d.conflicts.map((x) => item('conflict', x.path, `conflict:${x.path}:${x.otherName}`, h('span', { class: 'wiki-name' }, x.name, h('span', { class: 'wiki-vs' }, ' disagrees with '), x.otherName), h('span', { class: 'wiki-act' }, 'a: settle it'))),
    ...d.missing.slice(0, 30).map((m) => item('missing', m.from[0], `missing:${m.name}`, h('span', { class: 'wiki-name wiki-nopage' }, m.name), h('span', { class: 'wiki-say' }, `${m.rels.join(', ')} from ${m.from.length} page${m.from.length === 1 ? '' : 's'}, no page yet`), h('span', { class: 'wiki-act' }, 'a: write it'))),
  ];
  put(section('To settle', 'what the wiki leaves open — each a run away', settle));

  // The page picked: it and what it is joined to.
  const sel = d.pages.find((p) => p.path === tab.sel) || null;
  if (sel) {
    const near = neighbours(d, sel.path);
    wrap.append(h('div', { class: 'wiki-sec wiki-focus' },
      h('h3', {}, chip(h, d, sel.type), sel.name, h('span', { class: 'wiki-sub' }, sel.summary || '')),
      egoGraph(d, sel.path, { onPick: (p, isSource) => (isSource ? deps.open(p) : deps.pick(p)) }),
      near.length ? null : h('div', { class: 'wiki-say' }, 'Nothing joins it yet.')));
  }

  // To read in: notes no page cites.
  if (d.unread.length) {
    put(section('Not read in yet', `${d.unreadCount} note${d.unreadCount === 1 ? '' : 's'} no page cites, newest first`,
      d.unread.slice(0, tab.allUnread ? 40 : 8).map((n) => item('unread', n.path, `unread:${n.path}`, name(n.name), h('span', { class: 'wiki-act' }, 'a: read it in')))));
  }

  // The wiki: pages by type.
  const byType = new Map();
  for (const p of d.pages) { const k = p.type || '(no type)'; if (!byType.has(k)) byType.set(k, []); byType.get(k).push(p); }
  const degree = new Map();
  for (const e of d.edges) if (e.known) { degree.set(e.from, (degree.get(e.from) || 0) + 1); if (e.to) degree.set(e.to, (degree.get(e.to) || 0) + 1); }
  const typeRows = [];
  for (const t of [...d.types.filter((x) => x.name !== 'Source').map((x) => x.name), ...[...byType.keys()].filter((k) => !d.types.some((x) => x.name === k))]) {
    const list = byType.get(t);
    if (!list) continue;
    typeRows.push(h('div', { class: 'wiki-type' }, h('h4', {}, chip(h, d, t), `${t} `, h('span', { class: 'wiki-sub' }, String(list.length))),
      list.sort((a, b) => (degree.get(b.path) || 0) - (degree.get(a.path) || 0) || a.name.localeCompare(b.name)).map((p) => {
        const row = item('page', p.path, `page:${p.path}`,
          h('span', { class: `wiki-name${p.path === tab.sel ? ' wiki-on' : ''}` }, p.name),
          h('span', { class: 'wiki-say' }, p.summary || ''),
          h('span', { class: 'wiki-deg', title: 'relations' }, String(degree.get(p.path) || 0)));
        row.addEventListener('click', () => deps.pick(p.path));
        row.addEventListener('dblclick', () => deps.open(p.path));
        return row;
      })));
  }
  wrap.append(typeRows.length ? h('div', { class: 'wiki-sec' }, h('h3', {}, 'The wiki', h('span', { class: 'wiki-sub' }, 'its pages by type; Enter opens one, click shows what it is joined to')), typeRows)
    : h('div', { class: 'wiki-sec' }, h('h3', {}, 'The wiki'), h('div', { class: 'review-note' }, from ? `No pages yet. Read a note in to start: the agent makes the pages of what it is about, by the ontology. (“Read “${stemOf(from)}” in” above, or i.)` : 'No pages yet. Open a note and read it in (i) to start: the agent makes the pages of what it is about, by the ontology.')));

  // The rule.
  wrap.append(h('div', { class: 'wiki-sec wiki-rule' }, h('h3', {}, 'The ontology', h('span', { class: 'wiki-sub' }, 'what there may be, and what may join what')),
    h('div', { class: 'wiki-types' }, d.types.map((t) => h('span', { class: 'wiki-typecard', title: t.about || '' }, chip(h, d, t.name), t.name, h('span', { class: 'wiki-sub' }, String(t.count))))),
    h('div', { class: 'wiki-rels' }, d.relations.map((r) => h('div', { class: `wiki-relrow${r.count ? '' : ' wiki-unused'}` },
      h('span', { class: 'wiki-relfrom' }, r.from.join(', ')), h('span', { class: 'wiki-relname' }, ` —${r.name}→ `), h('span', {}, r.to.join(', ')),
      h('span', { class: 'wiki-sub' }, ` ${r.count}`), r.about ? h('span', { class: 'wiki-say' }, r.about) : null))),
    d.problems.length ? h('div', { class: 'review-note warn' }, d.problems.map((p) => h('div', {}, `${d.file}${p.line != null ? `:${p.line + 1}` : ''}: ${p.say}`))) : null));

  // Checks.
  put(section('Breaks the rule', `${d.issues.length}: Margin’s own check, no model`, d.issues.slice(0, 80).map((x, i) => item('issue', x.path, `issue:${i}:${x.path}`,
    h('span', { class: 'wiki-name' }, x.name), h('span', { class: 'wiki-say' }, x.say), h('span', { class: 'wiki-kind' }, x.kind)))));
  return wrap;
}
const stemOf = (p) => p.split('/').pop().replace(/\.[^.]+$/, '');
function chip(h, d, type) {
  const hue = typeHue(d.types, type);
  const c = h('span', { class: `wiki-chip${hue == null ? ' wiki-chip-src' : ''}`, title: type || '' });
  if (hue != null) c.style.background = `hsl(${hue} 62% 52%)`;
  return c;
}

// The tasks the agent is given (in English; it writes in the notes' own
// language, as the ontology's guide says).
export const wikiTasks = {
  ingest: (path) => `Read ${path} into the wiki: make or update the pages of what it is about (first the pages the guide says it likely bears on), join them as the ontology allows, and cite the note on each page you touch (from:: [[${stemOf(path)}]]). Don't change the note.`,
  ask: (q, wiki) => `Answer from the wiki, and the notes it cites: ${q}\nKeep the answer as a page of type Answer at ${wiki}/Answer/<a short title>.md: the answer first, then what it rests on — cites:: [[Page]] for each page it uses, about:: what it is about. Where the wiki and its notes don't say, say so in the page; don't guess.`,
  open: (q) => `The question [[${q.name}]] is open in the wiki. If the notes the wiki cites settle it, write the Decision (with answers:: [[${q.name}]] and from:: the notes); if they don't, add to the question, in a line or two, what is still missing to settle it. Make nothing up.`,
  conflict: (x) => `[[${x.name}]] and [[${x.otherName}]] disagree. Look at the notes each cites: if a newer decision settles it, say so (supersedes::); if not, write on both pages, in a line, what they disagree on, so it can be decided.`,
  missing: (m) => `Write the page [[${m.name}]]: the wiki names it (${m.rels.join(', ')}, from ${m.from.map(stemOf).join(', ')}) but has no page for it. Write what the notes say of it, with the type the relations to it allow. If the notes say nothing of it, change the links to it instead of making a page up.`,
  fix: (issues) => `Fix what breaks the ontology in the wiki (Margin's check found these):\n${issues.slice(0, 60).map((x) => `- ${x.path}${x.line ? `:${x.line + 1}` : ''}: ${x.say}`).join('\n')}\nUse the ontology's types and relations; where a note the page came from is known, cite it (from::). Never change ONTOLOGY.md or a note outside the wiki.`,
};
