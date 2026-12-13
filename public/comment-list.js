// Comments on the words of a note, from the preview and for an agent:
// where words picked in the preview are in the note as written, where a
// comment's words are in the preview, and the comments of a note as one
// text to paste to an agent (each with its line, section and words).

// Where a comment is in the text: its words, the nearest to its line.
export function anchorOf(text, c) {
  let want = 0;
  for (let i = 0; i < (c.line || 0) && want >= 0; i++) want = text.indexOf('\n', want) + 1 || -1;
  if (want < 0) want = text.length;
  for (const q of [c.quote, ...(c.alts || [])]) {
    if (!q) continue;
    let best = -1;
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + 1)) {
      if (best < 0 || Math.abs(i - want) < Math.abs(best - want)) best = i;
      if (i > want) break;
    }
    if (best >= 0) return [best, best + q.length];
  }
  return null;
}

// Marks the preview doesn't show as letters (emphasis, code, highlight,
// escapes): left out of both sides when they are compared.
const MARKS = new Set(['*', '_', '~', '=', '`', '\\']);
// What starts a line and isn't read as text: a heading's #, a quote's >,
// a list's bullet or number, a task's box.
const LEAD = /^[ \t]*(?:(?:#{1,6}[ \t]+)|(?:>[ \t]?)|(?:[-*+][ \t]+(?:\[[ xX]\][ \t]+)?)|(?:\d+[.)][ \t]+))*/;

// The text as it reads: [plain, map], map[i] the offset in src of plain[i].
// Links read as their words ([words](url), [[note|words]], [[note]]);
// pictures not at all; runs of white space as one space.
export function plainOf(src) {
  let out = '';
  const map = [];
  let space = false;
  const put = (ch, at) => {
    if (/\s/.test(ch)) { if (!space && out) { out += ' '; map.push(at); } space = true; return; }
    space = false;
    out += ch;
    map.push(at);
  };
  let i = 0;
  let lineStart = true;
  while (i < src.length) {
    if (lineStart) {
      const lead = LEAD.exec(src.slice(i, i + 200))[0].length;
      if (lead) { put(' ', i); i += lead; }
      lineStart = false;
      continue;
    }
    const ch = src[i];
    if (ch === '\n') { put(' ', i); i++; lineStart = true; continue; }
    if (ch === '!' && (src[i + 1] === '[')) {
      const m = /^!\[\[[^\]\n]*\]\]|^!\[[^\]\n]*\]\([^)\n]*\)/.exec(src.slice(i, i + 500));
      if (m) { i += m[0].length; continue; }
    }
    if (ch === '[' && src[i + 1] === '[') {
      const m = /^\[\[([^\]|\n]*)(?:\|([^\]\n]*))?\]\]/.exec(src.slice(i, i + 500));
      if (m) {
        const words = m[2] ?? m[1];
        const from = m[2] != null ? i + 3 + m[1].length : i + 2;
        for (let k = 0; k < words.length; k++) put(words[k], from + k);
        i += m[0].length;
        continue;
      }
    }
    if (ch === '[') {
      const m = /^\[([^\]\n]*)\]\([^)\n]*\)/.exec(src.slice(i, i + 500));
      if (m) {
        for (let k = 0; k < m[1].length; k++) if (!MARKS.has(m[1][k])) put(m[1][k], i + 1 + k);
        i += m[0].length;
        continue;
      }
    }
    if (!MARKS.has(ch)) put(ch, i);
    i++;
  }
  return [out, map];
}

// Words as the preview shows them, compared as plainOf's: no marks, one space.
export const plainWords = (s) => s.split('').filter((ch) => !MARKS.has(ch)).join('').replace(/\s+/g, ' ').trim();

// Words picked in the preview (`picked`, as it reads), on or after source
// line `line` (0-based, the block they were picked in): [from, to] in src,
// the nearest to that line; null when they aren't found as written.
export function sourceRange(src, line, picked) {
  const want = plainWords(picked || '');
  if (!want) return null;
  const [plain, map] = plainOf(src);
  let lineAt = 0;
  for (let i = 0; i < (line || 0) && lineAt >= 0; i++) lineAt = src.indexOf('\n', lineAt) + 1 || -1;
  if (lineAt < 0) lineAt = src.length;
  let best = -1;
  let bestGap = Infinity;
  for (let i = plain.indexOf(want); i >= 0; i = plain.indexOf(want, i + 1)) {
    const at = map[i];
    // Before the block's line counts for more: the words are in it or below.
    const gap = at >= lineAt ? at - lineAt : (lineAt - at) * 4;
    if (gap < bestGap) { best = i; bestGap = gap; }
  }
  if (best < 0) return null;
  return widen(src, map[best], map[best + want.length - 1] + 1);
}

// Words found as written, with the marks around them whole: **beta**, not
// beta**; [phones](url), [[Tablets|tablets]], not half a link.
function widen(src, a, b) {
  const mark = (ch) => MARKS.has(ch) && ch !== '\\';
  for (;;) {
    const link = /^\]\([^)\n]*\)/.exec(src.slice(b, b + 500));
    if (src.startsWith(']]', b)) b += 2;
    else if (link) b += link[0].length;
    else if (b < src.length && mark(src[b])) b++;
    else break;
  }
  for (;;) {
    const wiki = /\[\[[^\]|\n]*\|$/.exec(src.slice(Math.max(0, a - 300), a));
    if (wiki) a -= wiki[0].length;
    else if (a > 0 && (mark(src[a - 1]) || src[a - 1] === '[')) a--;
    else break;
  }
  return [a, b];
}

// The words of src from a to b as the preview shows them, a line of the
// note at a time (each line is looked for on its own: a paragraph's lines,
// a list's items).
export function previewPieces(src, a = 0, b = src.length) {
  const [plain, map] = plainOf(src);
  const out = [];
  let cur = '';
  let last = -1;
  for (let i = 0; i < plain.length; i++) {
    if (map[i] < a) continue;
    if (map[i] >= b) break;
    if (last >= 0 && src.slice(last, map[i]).includes('\n')) { out.push(cur); cur = ''; }
    cur += plain[i];
    last = map[i];
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter((s) => s.length > 1);
}

// The heading a line is under (not one in a code block), or ''.
export function sectionOf(src, line) {
  const lines = src.split('\n');
  let fence = false;
  let head = '';
  for (let i = 0; i <= Math.min(line, lines.length - 1); i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    const m = !fence && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(lines[i]);
    if (m) head = plainOf(m[1])[0].trim();
  }
  return head;
}

const oneLine = (s, max) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

// The comments of a note in the order of the note: [{c, line (0-based) |
// null when its words are gone, at, end (where its words are), section}].
export function inOrder(src, comments, { resolved = false } = {}) {
  return (comments || []).filter((c) => resolved || !c.resolved).map((c) => {
    const at = anchorOf(src, c);
    const line = at ? src.slice(0, at[0]).split('\n').length - 1 : null;
    return { c, line, at: at ? at[0] : Infinity, end: at ? at[1] : Infinity, section: line == null ? '' : sectionOf(src, line) };
  }).sort((a, b) => a.at - b.at);
}

// Where [a, b) is in src, as an editor counts (1-based, the end the last
// letter): "Line 5, col 23–61", or "Lines 5–7" across lines.
export function placeOf(src, a, b) {
  const lineOf = (i) => src.slice(0, i).split('\n').length;
  const colOf = (i) => i - src.lastIndexOf('\n', i - 1);
  const l1 = lineOf(a);
  const l2 = lineOf(Math.max(a, b - 1));
  if (l1 !== l2) return `Lines ${l1}–${l2}`;
  const c1 = colOf(a);
  const c2 = colOf(Math.max(a, b - 1));
  return c1 === c2 ? `Line ${l1}, col ${c1}` : `Line ${l1}, col ${c1}–${c2}`;
}

// For an agent: the note's path, then each comment with where it is, the
// text it is on and what it says, its replies under it — each a label of
// its own (a "> " quote would take the comment under it into the quote
// where Markdown is shown).
export function forAgent(path, src, comments, opts = {}) {
  const list = inOrder(src, comments, opts);
  if (!list.length) return '';
  const out = [`Comments on ${path} (${list.length}). Each gives where it is in the note, the text it is on, and the comment.`, ''];
  const who = (x) => (x.speaker ? ` (@${x.speaker})` : '');
  list.forEach(({ c, line, at, end, section }, n) => {
    // The words as they are in the note now, their marks whole.
    const span = line == null ? null : widen(src, at, end);
    const where = span ? `${placeOf(src, ...span)}${section ? ` · under “${section}”` : ''}` : 'Text no longer in the note';
    out.push(`${n + 1}. ${where}${c.resolved ? ' (resolved)' : ''}`);
    out.push(`   Text: “${oneLine(span ? src.slice(...span) : c.quote || '', 400)}”`);
    out.push(`   Comment${who(c)}: ${c.comment}`);
    for (const r of c.replies || []) out.push(`   Reply${who(r)}: ${r.text}`);
    out.push('');
  });
  return out.join('\n').trimEnd() + '\n';
}
