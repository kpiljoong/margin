import test from 'node:test';
import assert from 'node:assert/strict';
import { linkAt, mdNoteNames, withLinks, linkQueue } from '../public/links.js';

test('a [[link]] is found from anywhere on it, with its section, without its label', () => {
  const line = 'See [[Plan#Next steps|the plan]] today';
  assert.deepEqual(linkAt(line, 4), { kind: 'wiki', target: 'Plan#Next steps' });
  assert.deepEqual(linkAt(line, 20), { kind: 'wiki', target: 'Plan#Next steps' });
  assert.deepEqual(linkAt(line, 32), { kind: 'wiki', target: 'Plan#Next steps' });
  assert.equal(linkAt(line, 2), null);
  assert.equal(linkAt(line, 34), null);
  assert.deepEqual(linkAt('![[sketch.excalidraw]]', 3), { kind: 'wiki', target: 'sketch.excalidraw' });
});

test('Markdown links and images, and bare addresses', () => {
  assert.deepEqual(linkAt('a [doc](../x/my%20note.md#part) b', 5), { kind: 'md', target: '../x/my%20note.md#part', image: false });
  assert.deepEqual(linkAt('![alt](assets/a.png "t")', 1), { kind: 'md', target: 'assets/a.png', image: true });
  assert.deepEqual(linkAt('go to https://example.com/a?b=1. ok', 10), { kind: 'url', target: 'https://example.com/a?b=1' });
  assert.deepEqual(linkAt('<https://x.org/y>', 3), { kind: 'url', target: 'https://x.org/y' });
  assert.deepEqual(linkAt('[site](https://x.org)', 2), { kind: 'md', target: 'https://x.org', image: false });
});

test('mdNoteNames: the notes a line links to with Markdown links', () => {
  assert.deepEqual(mdNoteNames('[a](x/My%20Note.md#h) and [b](<other note.md>) ![p](q.md) [w](https://e.org/z.md) [c](c.txt)'), ['My Note', 'other note']);
});

test('withLinks: [[it]] at the end of the paragraph it was found near; one changed since left out, one there already not twice', () => {
  const text = '# T\n\nWe ship the tutorial next week.\nIn three steps.\n\nBudget is small. [[Budget]]\n\n- an item here\n';
  const r = withLinks(text, [
    { line: 2, excerpt: 'We ship the tutorial next week. In three steps.', name: 'Plan' },
    { line: 2, excerpt: 'We ship the tutorial next week. In three steps.', name: 'Interviews' },
    { line: 5, excerpt: 'Budget is small. [[Budget]]', name: 'budget' },
    { line: 7, excerpt: 'not this any more', name: 'Gone' },
  ]);
  assert.equal(r.text, '# T\n\nWe ship the tutorial next week.\nIn three steps. [[Plan]] [[Interviews]]\n\nBudget is small. [[Budget]]\n\n- an item here\n');
  assert.deepEqual(r.lines, [3]);
  assert.equal(r.missed, 1);
});

test('linkQueue: a folder\u2019s notes, those with no links first', () => {
  const notes = ['a/x.md', 'a/y.md', 'a/b/z.md', 'c/w.md'];
  assert.deepEqual(linkQueue(notes, 'a', ['c/w.md', 'a/b/z.md', 'gone.md']), ['a/b/z.md', 'a/x.md', 'a/y.md']);
  assert.deepEqual(linkQueue(notes, '', ['c/w.md']), ['c/w.md', 'a/x.md', 'a/y.md', 'a/b/z.md']);
});
