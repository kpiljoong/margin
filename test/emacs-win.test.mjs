// node --test (npm test): Emacs keys off a Mac (public/emacs.js, loaded as on
// Windows): Ctrl with text selected is the app's key where Emacs's would undo
// the selection (copy, add the next place the words are).
import test from 'node:test';
import assert from 'node:assert/strict';

Object.defineProperty(globalThis, 'navigator', { value: { platform: 'Win32' }, configurable: true });
const { EmacsKeys, emacs } = await import('../public/emacs.js?win');

test('off a Mac, Ctrl+C and Ctrl+D with text selected are the app\u2019s (copy, next occurrence); with none, Emacs\u2019s', (t) => {
  t.after(() => { emacs.on = false; emacs.hooks = {}; });
  emacs.on = true;
  const ran = [];
  emacs.hooks = { leader: () => ran.push('leader'), echo: () => {} };
  const ta = { selectionStart: 2, selectionEnd: 5, value: 'a two two' };
  const edits = [];
  const ed = { extra: [], find: { open: false }, ta, get value() { return ta.value; }, replaceRange: (...a) => edits.push(a), setSelection() {}, focus() {} };
  const keys = new EmacsKeys(ed);
  const ev = (o) => ({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, preventDefault() {}, ...o });
  assert.equal(keys.key(ev({ code: 'KeyD', key: 'd', ctrlKey: true })), false, 'Ctrl+D with words selected: the app adds the next place');
  assert.equal(keys.key(ev({ code: 'KeyC', key: 'c', ctrlKey: true })), false, 'Ctrl+C with words selected: copy');
  ta.selectionEnd = 2;
  assert.equal(keys.key(ev({ code: 'KeyC', key: 'c', ctrlKey: true })), true, 'nothing selected: the leader');
  assert.deepEqual(ran, ['leader']);
});
