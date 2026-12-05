// node --test (npm test): where runs are staged — on this computer's disk when
// the workspace is on a Windows network drive (lib/netdrive.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { isNetworkPath, runsDirFor } = createRequire(import.meta.url)('../lib/netdrive.js');

const NET_USE = `New connections will be remembered.

Status       Local     Remote                    Network
-------------------------------------------------------------------------------
OK           Z:        \\\\Mac-mini\\My Book       Microsoft Windows Network
Unavailable  Y:        \\\\nas\\photos             Microsoft Windows Network
The command completed successfully.
`;
const netUse = () => NET_USE;

test('a network drive on Windows: a UNC path, or a letter net use lists; never elsewhere', () => {
  assert.equal(isNetworkPath('\\\\Mac-mini\\My Book\\projects', { platform: 'win32', netUse }), true);
  assert.equal(isNetworkPath('Z:\\projects\\vault', { platform: 'win32', netUse }), true);
  assert.equal(isNetworkPath('z:\\projects', { platform: 'win32', netUse }), true);
  assert.equal(isNetworkPath('Y:\\x', { platform: 'win32', netUse }), true);
  assert.equal(isNetworkPath('C:\\Users\\me\\vault', { platform: 'win32', netUse }), false);
  assert.equal(isNetworkPath('\\\\?\\C:\\Users\\me', { platform: 'win32', netUse }), false);
  assert.equal(isNetworkPath('Z:\\x', { platform: 'win32', netUse: () => { throw new Error('no net'); } }), false);
  assert.equal(isNetworkPath('/Volumes/My Book/vault', { platform: 'darwin', netUse }), false);
});

test('the runs’ folder: the workspace’s own, or on a network drive this computer’s (one per workspace), or as set', () => {
  assert.deepEqual(runsDirFor('/v', '/v/.agent-notes', { env: {}, platform: 'darwin', netUse }), { dir: path.join('/v/.agent-notes', 'runs'), local: false });
  const a = runsDirFor('Z:\\notes', 'Z:\\notes\\.agent-notes', { env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, platform: 'win32', netUse });
  assert.match(a.dir, /^C:\\Users\\me\\AppData\\Local\\Margin\\runs\\notes-[0-9a-f]{12}$/);
  assert.equal(a.local, true);
  const b = runsDirFor('Z:\\other', 'Z:\\other\\.agent-notes', { env: { LOCALAPPDATA: 'C:\\L' }, platform: 'win32', netUse });
  assert.notEqual(b.dir.slice(-12), a.dir.slice(-12));
  assert.equal(runsDirFor('/v', '/v/.agent-notes', { env: { AGENT_NOTES_RUNS_DIR: '/tmp/r' }, platform: 'darwin' }).dir, path.resolve('/tmp/r'));
});
