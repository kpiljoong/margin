// The link at a place in a line of Markdown, for ⌘/Ctrl-click in the editor:
// [[Note]] / [[Note#Section|label]] / ![[embed]], [text](url) / ![alt](img),
// and bare web addresses. Plain logic (test/links.test.mjs).
import { parasOf, excerptOf, withLink } from './recall.js';
//
// → { kind: 'wiki', target } | { kind: 'md', target, image } | { kind: 'url', target } | null
export function linkAt(line, col) {
  const hit = (re, make) => {
    for (const m of line.matchAll(re)) if (col >= m.index && col <= m.index + m[0].length) return make(m);
    return null;
  };
  return hit(/!?\[\[([^\]\n]+)\]\]/g, (m) => ({ kind: 'wiki', target: m[1].split('|')[0].trim() }))
    || hit(/(!?)\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (m) => ({ kind: 'md', target: m[2], image: m[1] === '!' }))
    || hit(/<(https?:\/\/[^>\s]+)>|https?:\/\/[^\s<>()]+[^\s<>().,;:!?]/g, (m) => ({ kind: 'url', target: m[1] || m[0] }));
}

// The notes a line links to with Markdown links ([text](a/Note.md),
// [text](<a note.md>), %20 and #part allowed; not a picture nor a web
// address): their names, without folder or extension, as written.
export function mdNoteNames(line) {
  const out = [];
  for (const m of String(line).matchAll(/(?<!!)\[[^\]\n]*\]\(\s*(?:<([^>\n]+?)\.(?:md|markdown)(?:#[^>\n]*)?>|([^)\s<>]+?)\.(?:md|markdown)(?:#[^)\s]*)?)(?:\s+"[^"\n]*")?\s*\)/gi)) {
    const t = m[1] || m[2];
    if (/^[a-z][a-z0-9+.-]*:/i.test(t)) continue;
    let d = t;
    try { d = decodeURIComponent(t); } catch { /* as written */ }
    out.push(d.split('/').pop());
  }
  return out;
}

// Links Claude found, put in a note (Find links): each [[name]] at the end
// of the paragraph it was found near (picks: [{ line, excerpt, name }], the
// paragraph's first line and words as they were read); one gone or changed
// since is left out, one there already is not put twice. → { text, lines
// (the lines changed, from 0), missed }.
export function withLinks(text, picks) {
  const paras = parasOf(text);
  const lines = String(text).split('\n');
  const changed = new Set();
  let missed = 0;
  for (const x of picks) {
    const p = paras.find((q) => q.line === x.line && excerptOf(q.text) === x.excerpt);
    if (!p) { missed++; continue; }
    if (lines.slice(p.line, p.last + 1).some((l) => l.toLowerCase().includes(`[[${x.name.toLowerCase()}`))) continue;
    lines[p.last] = withLink(lines[p.last], x.name);
    changed.add(p.last);
  }
  return { text: lines.join('\n'), lines: [...changed].sort((a, b) => a - b), missed };
}

// The notes to find links for in a folder ('' the whole vault): those with
// no links first (in the order given), then the rest. → [paths].
export function linkQueue(notes, dir, lonely) {
  const inDir = (p) => !dir || p.startsWith(`${dir}/`);
  const first = lonely.filter((p) => inDir(p) && notes.includes(p));
  const had = new Set(first);
  return [...first, ...notes.filter((p) => inDir(p) && !had.has(p))];
}
