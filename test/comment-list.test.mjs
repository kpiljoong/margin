// node --test (npm test): comments from the preview and for an agent
// (public/comment-list.js) — words picked as they read found in the note as
// written, a comment's words as the preview shows them, the copy for an agent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceRange, plainOf, previewPieces, sectionOf, forAgent, inOrder, placeOf } from '../public/comment-list.js';

const NOTE = [
  '# Launch plan', //                              0
  '',
  'We want to use the **beta list** before the launch.', // 2
  '',
  'The sign-up form is slow on [phones](https://x.y) and [[Tablets|tablets]].', // 4
  '',
  '## Next',
  '- [ ] Make the form `shorter`', // 7
  '- Decide by Friday',
  '',
  'The sign-up form is slow on desktops too.', // 10
].join('\n');

const at = (r) => (r ? NOTE.slice(r[0], r[1]) : null);

test('words picked in the preview: found in the note as written, marks and links inside', () => {
  assert.equal(at(sourceRange(NOTE, 2, 'beta list before')), '**beta list** before');
  assert.equal(at(sourceRange(NOTE, 2, 'beta list')), '**beta list**');
  assert.equal(at(sourceRange(NOTE, 4, 'slow on phones and tablets')), 'slow on [phones](https://x.y) and [[Tablets|tablets]]');
  assert.equal(at(sourceRange(NOTE, 4, 'tablets')), '[[Tablets|tablets]]');
  assert.equal(at(sourceRange(NOTE, 4, 'phones')), '[phones](https://x.y)');
  assert.equal(at(sourceRange(NOTE, 7, 'Make the form shorter')), 'Make the form `shorter`');
  assert.equal(at(sourceRange(NOTE, 0, 'Launch plan')), 'Launch plan');
});

test('words picked twice in the note: the one in the block they were picked in', () => {
  const first = sourceRange(NOTE, 4, 'The sign-up form is slow on');
  const second = sourceRange(NOTE, 10, 'The sign-up form is slow on');
  assert.equal(NOTE.slice(0, first[0]).split('\n').length - 1, 4);
  assert.equal(NOTE.slice(0, second[0]).split('\n').length - 1, 10);
});

test('across blocks, and white space as one space; not found → null', () => {
  assert.equal(at(sourceRange(NOTE, 6, 'Next Make the form')), 'Next\n- [ ] Make the form');
  assert.equal(at(sourceRange(NOTE, 2, '  beta\n list ')), '**beta list**');
  assert.equal(sourceRange(NOTE, 2, 'not in it'), null);
  assert.equal(sourceRange(NOTE, 2, '  '), null);
});

test('Korean words, a picture left out', () => {
  const src = '회의 **결정** 사항 ![a](p.png) 끝';
  assert.equal(plainOf(src)[0], '회의 결정 사항 끝');
  assert.equal(src.slice(...sourceRange(src, 0, '결정 사항')), '**결정** 사항');
});

test('a comment’s words as the preview shows them, a line at a time', () => {
  assert.deepEqual(previewPieces('**beta** list\n- [ ] Make the `form`\n\n'), ['beta list', 'Make the form']);
  assert.deepEqual(previewPieces('[[Tablets|tablets]] and [phones](u)'), ['tablets and phones']);
  // A part of the note, half a link in it: read as the note reads.
  assert.deepEqual(previewPieces(NOTE, NOTE.indexOf('slow on'), NOTE.indexOf('tablets]]') + 7), ['slow on phones and tablets']);
  assert.deepEqual(previewPieces(NOTE, NOTE.indexOf('Next'), NOTE.indexOf(' the form')), ['Next', 'Make']);
});

test('the section a line is under, not a # in a code block', () => {
  assert.equal(sectionOf(NOTE, 2), 'Launch plan');
  assert.equal(sectionOf(NOTE, 8), 'Next');
  assert.equal(sectionOf('# A\n```\n# not\n```\nx', 4), 'A');
  assert.equal(sectionOf('x', 0), '');
});

test('for an agent: in the note’s order, line, section, words, replies; resolved left out', () => {
  const comments = [
    { id: 'b', quote: 'Decide by Friday', line: 8, comment: 'Which Friday?', replies: [{ speaker: 'Mina', text: 'the 18th' }] },
    { id: 'a', quote: 'beta list**', line: 2, comment: 'How many people?', speaker: 'Ethan' },
    { id: 'c', quote: 'gone words', line: 3, comment: 'Lost one' },
    { id: 'd', quote: 'Launch plan', line: 0, comment: 'done', resolved: '2026-12-14 10:00' },
  ];
  assert.deepEqual(inOrder(NOTE, comments).map((x) => x.c.id), ['a', 'b', 'c']);
  assert.equal(forAgent('plans/Launch plan.md', NOTE, comments), [
    'Comments on plans/Launch plan.md (3). Each gives where it is in the note, the text it is on, and the comment.',
    '',
    '1. Line 3, col 20–32 · under “Launch plan”',
    '   Text: “**beta list**”',
    '   Comment (@Ethan): How many people?',
    '',
    '2. Line 9, col 3–18 · under “Next”',
    '   Text: “Decide by Friday”',
    '   Comment: Which Friday?',
    '   Reply (@Mina): the 18th',
    '',
    '3. Text no longer in the note',
    '   Text: “gone words”',
    '   Comment: Lost one',
    '',
  ].join('\n'));
  assert.equal(forAgent('x.md', NOTE, [comments[3]]), '');
  assert.match(forAgent('x.md', NOTE, [comments[3]], { resolved: true }), /1\. Line 1, col 3–13 · under “Launch plan” \(resolved\)/);
});

test('where words are, as an editor counts: a column, a span of columns, lines', () => {
  const src = 'ab\ncdef\ngh';
  assert.equal(placeOf(src, 3, 4), 'Line 2, col 1');
  assert.equal(placeOf(src, 4, 7), 'Line 2, col 2–4');
  assert.equal(placeOf(src, 1, 5), 'Lines 1–2');
  assert.equal(placeOf(src, 0, 2), 'Line 1, col 1–2');
});

test('since sent: same, changed around the words, words written over, taken out', async () => {
  const { sentOf, sinceSent, wordDiff } = await import('../public/comment-list.js');
  const src = '# Plan\n\nWe launch in May.\nThe beta list is short.\n\n## Costs\n\nAbout $3k.\n';
  const c = { quote: 'beta list', line: 3, comment: 'How many?' };
  const sent = sentOf(src, c);
  assert.deepEqual(sent, { text: 'The beta list is short.', before: 'We launch in May.', after: '## Costs', line: 3 });
  c.sent = sent;
  assert.equal(sinceSent(src, c).state, 'same');
  assert.equal(sinceSent(src, { ...c, sent: undefined }), null);
  // More lines above: still found.
  assert.equal(sinceSent(`Intro\n\n${src}`, c).state, 'same');
  // The words stay, the line around them changes.
  assert.deepEqual(sinceSent(src.replace('is short.', 'has 18 people.'), c), { state: 'changed', now: 'The beta list has 18 people.' });
  // The words written over: what is between the lines around them now.
  assert.deepEqual(sinceSent(src.replace('The beta list is short.', 'We invite 18 people first.\nThen the rest.'), c), { state: 'gone', now: 'We invite 18 people first.\nThen the rest.' });
  // Taken out.
  assert.deepEqual(sinceSent(src.replace('The beta list is short.\n', ''), c), { state: 'gone', now: '' });
  // Only the line after is still there: the block over it.
  assert.deepEqual(sinceSent('# Plan\n\nAll new.\nNew too.\n\n## Costs\n', c), { state: 'gone', now: 'All new.\nNew too.' });
  // Nothing around it left.
  assert.deepEqual(sinceSent('Something else.\n', c), { state: 'gone', now: null });

  assert.deepEqual(wordDiff('The list is short.', 'The list has 18.'), [['The list ', 0], ['is short.', -1], ['has 18.', 1]]);
  assert.deepEqual(wordDiff('a b', 'a b'), [['a b', 0]]);
});

test('for an agent: the comments of a folder, note by note', async () => {
  const { forAgentAll } = await import('../public/comment-list.js');
  const a = { path: '/v/a.md', src: '# A\n\nOne two.\n', comments: [{ quote: 'two', line: 2, comment: 'Why?' }] };
  const b = { path: '/v/b.md', src: '# B\n\nThree.\n', comments: [{ quote: 'Three', line: 2, comment: 'Done', resolved: 'x' }] };
  const c = { path: '/v/c.md', src: '# C\n\nFour five.\n', comments: [{ quote: 'Four', line: 2, comment: 'More' }, { quote: 'five', line: 2, comment: 'Less' }] };
  const out = forAgentAll('/v', [a, b, c]);
  assert.match(out, /^Comments on 2 notes in \/v \(3 in all\), note by note\.\n\nComments on \/v\/a\.md \(1\)\./);
  assert.match(out, /Comment: Why\?\n\nComments on \/v\/c\.md \(2\)/);
  assert.doesNotMatch(out, /b\.md/);
  assert.equal(forAgentAll('/v', [b]), '');
});

test('the same words in two cells of a table: the row picked in the preview, not the one above', async () => {
  const { renderMarkdown } = await import('../public/markdown.js');
  const { anchorOf } = await import('../public/comment-list.js');
  const two = '2\uBA85';
  const T = ['# Team', '', '| who | now | next |', '|---|---|---|', `| design | ${two} | 1 |`, `| backend and the servers and the database | 3 | ${two} |`].join('\n');
  // Each row of the preview says its line, so a pick in it says that line.
  assert.match(renderMarkdown(T), /<tr data-line="5">/);
  const r = sourceRange(T, 5, two);
  assert.equal(T.slice(0, r[0]).split('\n').length - 1, 5);
  const a = anchorOf(T, { quote: two, line: 5 });
  assert.equal(a[0], r[0]);
});
