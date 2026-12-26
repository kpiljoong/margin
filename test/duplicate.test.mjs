// node --test (npm test): a copy of a file beside it (lib/copyname.js and
// POST /api/duplicate): its name, never over a file, not a folder, and a
// note private by its name alone is not copied out of being private.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { copyName } = createRequire(import.meta.url)('../lib/copyname.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('copyName: "name copy", then "name copy 2", 3 \u2026; a copy of a copy counts on', () => {
  const none = () => false;
  assert.equal(copyName('a/Plan.md', none), 'a/Plan copy.md');
  assert.equal(copyName('Plan.md', (p) => p === 'Plan copy.md'), 'Plan copy 2.md');
  assert.equal(copyName('Plan.md', (p) => ['Plan copy.md', 'Plan copy 2.md'].includes(p)), 'Plan copy 3.md');
  assert.equal(copyName('Plan copy.md', (p) => p === 'Plan copy.md'), 'Plan copy 2.md');
  assert.equal(copyName('Plan copy 2.md', (p) => ['Plan copy.md', 'Plan copy 2.md'].includes(p)), 'Plan copy 3.md');
  assert.equal(copyName('img/a.b.png', none), 'img/a.b copy.png');
  assert.equal(copyName('README', none), 'README copy');
  assert.equal(copyName('\uD68C\uC758.md', none), '\uD68C\uC758 copy.md');
});

test('the server: POST /api/duplicate copies a file beside it, never over one, not a folder, not out of private', async (t) => {
  const ws = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'margin-dup-test-')));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  fs.mkdirSync(path.join(ws, 'a'));
  fs.writeFileSync(path.join(ws, 'a', 'Plan.md'), '# Plan\n');
  fs.writeFileSync(path.join(ws, 'a', 'Plan copy.md'), 'taken\n');
  fs.writeFileSync(path.join(ws, 'pic.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
  fs.writeFileSync(path.join(ws, 'secret.md'), 'mine\n');
  fs.writeFileSync(path.join(ws, 'fm.md'), '---\nprivate: true\n---\nmine\n');
  fs.writeFileSync(path.join(ws, '.agentnotesignore'), 'secret.md\n');
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), ws, '--port', String(port), '--no-open', '--agent', 'demo'], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => proc.kill());
  let out = '';
  proc.stdout.on('data', (d) => { out += d; });
  for (let i = 0; i < 100 && !/\?t=\w+/.test(out); i++) await sleep(100);
  const m = /http:\/\/127\.0\.0\.1:(\d+)\/\?t=(\w+)/.exec(out);
  assert.ok(m, `the server started: ${out}`);
  const api = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${m[1]}${p}`, { method, headers: { 'x-agent-notes-token': m[2], 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
    return data;
  };

  assert.deepEqual(await api('POST', '/api/duplicate', { path: 'a/Plan.md' }), { to: 'a/Plan copy 2.md' });
  assert.equal(fs.readFileSync(path.join(ws, 'a', 'Plan copy 2.md'), 'utf8'), '# Plan\n');
  assert.equal(fs.readFileSync(path.join(ws, 'a', 'Plan copy.md'), 'utf8'), 'taken\n', 'the one there is left as it was');
  assert.equal((await api('POST', '/api/duplicate', { path: 'pic.png' })).to, 'pic copy.png');
  assert.deepEqual(fs.readFileSync(path.join(ws, 'pic copy.png')), fs.readFileSync(path.join(ws, 'pic.png')), 'byte for byte');
  // Private in its front matter: the copy is too, so it may be copied.
  assert.equal((await api('POST', '/api/duplicate', { path: 'fm.md' })).to, 'fm copy.md');
  // Private by its name in .agentnotesignore: the copy would not be.
  await assert.rejects(api('POST', '/api/duplicate', { path: 'secret.md' }), (e) => e.status === 409 && /private/i.test(e.message));
  assert.ok(!fs.existsSync(path.join(ws, 'secret copy.md')));
  await assert.rejects(api('POST', '/api/duplicate', { path: 'a' }), (e) => e.status === 400);
  await assert.rejects(api('POST', '/api/duplicate', { path: 'nope.md' }), (e) => e.status === 404);
  await assert.rejects(api('POST', '/api/duplicate', { path: '../x.md' }), (e) => e.status >= 400);
});
