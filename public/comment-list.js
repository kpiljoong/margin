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
      // On its own line it is that one (a table row: the cell above can be nearer).
      if (i >= want && !text.slice(want, i).includes('\n')) { best = i; break; }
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
    // On the block's own line it is that one (a table row: the cell above can be nearer).
    if (at >= lineAt && !src.slice(lineAt, at).includes('\n')) { best = i; break; }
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

// ---- since a comment was sent: what the agent changed where it is.

// The whole lines a comment is on, and the lines around them (the nearest
// that aren't blank, null at the start or end): to find the place again
// once its words are written over. Null when its words aren't in src.
export function sentOf(src, c) {
  const at = anchorOf(src, c);
  if (!at) return null;
  const lines = src.split('\n');
  const first = src.slice(0, at[0]).split('\n').length - 1;
  const last = src.slice(0, Math.max(at[0], at[1] - 1)).split('\n').length - 1;
  let b = first - 1;
  while (b >= 0 && !lines[b].trim()) b--;
  let a = last + 1;
  while (a < lines.length && !lines[a].trim()) a++;
  return { text: lines.slice(first, last + 1).join('\n'), before: b >= 0 ? lines[b] : null, after: a < lines.length ? lines[a] : null, line: first };
}

// The lines where a sent comment's lines were: between the lines around
// them (the ones nearest where they were), or the block next to the one
// still there. Null when neither is.
function placeAgain(src, sent) {
  const lines = src.split('\n');
  const near = (want, from) => {
    let best = -1;
    for (let i = from; i < lines.length; i++) if (lines[i] === want && (best < 0 || Math.abs(i - sent.line) < Math.abs(best - sent.line))) best = i;
    return best;
  };
  const b = sent.before == null ? -1 : near(sent.before, 0);
  const hasB = sent.before == null || b >= 0;
  const a = sent.after == null ? lines.length : near(sent.after, b + 1);
  const hasA = sent.after == null || a >= 0;
  let from, to;
  if (hasB && hasA) { from = b + 1; to = a; }
  else if (hasB) { // the block under the line before
    from = b + 1;
    while (from < lines.length && !lines[from].trim()) from++;
    to = from;
    while (to < lines.length && lines[to].trim()) to++;
  } else if (hasA) { // the block over the line after
    to = a;
    while (to > 0 && !lines[to - 1].trim()) to--;
    from = to;
    while (from > 0 && lines[from - 1].trim()) from--;
  } else return null;
  while (from < to && !lines[from].trim()) from++;
  while (to > from && !lines[to - 1].trim()) to--;
  return lines.slice(from, to).join('\n');
}

// What became of a sent comment's lines: same, changed (its words still
// there), or gone (written over; now what is in their place, '' when
// taken out, null when the place can't be found). Null when not sent.
export function sinceSent(src, c) {
  const sent = c.sent;
  if (!sent || typeof sent.text !== 'string') return null;
  const here = sentOf(src, c);
  if (here) return here.text === sent.text ? { state: 'same', now: here.text } : { state: 'changed', now: here.text };
  return { state: 'gone', now: placeAgain(src, sent) };
}

// Words of a and b, each kept, taken out or put in ([text, 0 | -1 | 1]),
// the spaces with the word before them; null when too long to compare.
export function wordDiff(a, b) {
  const A = a.match(/\S+\s*|\s+/g) || [];
  const B = b.match(/\S+\s*|\s+/g) || [];
  if (A.length * B.length > 250000) return null;
  const key = (w) => w.trim();
  const L = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = key(A[i]) === key(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  const put = (t, k) => { const last = out[out.length - 1]; if (last && last[1] === k) last[0] += t; else out.push([t, k]); };
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (key(A[i]) === key(B[j])) { put(B[j], 0); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) put(A[i++], -1);
    else put(B[j++], 1);
  }
  while (i < A.length) put(A[i++], -1);
  while (j < B.length) put(B[j++], 1);
  return out;
}

// For an agent, the comments of many notes (a folder's): a line on what it
// is, then each note's as forAgent gives them. notes: [{ path, src, comments }].
export function forAgentAll(where, notes) {
  const parts = notes.map((n) => forAgent(n.path, n.src, n.comments)).filter(Boolean);
  if (!parts.length) return '';
  const count = notes.reduce((k, n) => k + inOrder(n.src, n.comments).length, 0);
  return [`Comments on ${parts.length} note${parts.length === 1 ? '' : 's'} in ${where} (${count} in all), note by note.`, '', ...parts].join('\n').trimEnd() + '\n';
}
