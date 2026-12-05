'use strict';
// Where an agent's runs are staged. In the workspace (.agent-notes/runs) as a
// rule — but not when the workspace is on a network drive on Windows: there
// an agent run in a copy on the share can end at once with nothing said (seen
// with a Mac's exFAT disk shared over SMB, mounted as Z:, whose files the
// share answers as folders). Then they are staged on this computer's own
// disk, under the user's local app data, a folder per workspace.
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// Is this Windows path on a network drive? A UNC path (\\server\share), or a
// drive letter `net use` lists (its lines name the letter and a \\ path, in
// any language).
function isNetworkPath(p, { platform = process.platform, netUse = defaultNetUse } = {}) {
  if (platform !== 'win32') return false;
  const s = String(p);
  if (/^\\\\/.test(s) && !/^\\\\[?.]\\[A-Za-z]:/.test(s)) return true;
  const letter = s.match(/^(?:\\\\[?.]\\)?([A-Za-z]):/)?.[1];
  if (!letter) return false;
  let out = '';
  try { out = netUse() || ''; } catch { return false; }
  return new RegExp(`(^|\\s)${letter}:\\s+\\\\\\\\`, 'im').test(out);
}
const defaultNetUse = () => execFileSync('net', ['use'], { encoding: 'utf8', timeout: 4000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });

// The runs' folder for a workspace: AGENT_NOTES_RUNS_DIR if set; on a network
// drive (Windows), %LOCALAPPDATA%\Margin\runs\<workspace's own>; else
// <workspace>/.agent-notes/runs.
function runsDirFor(root, dataDir, { env = process.env, platform = process.platform, netUse } = {}) {
  if (env.AGENT_NOTES_RUNS_DIR) return { dir: path.resolve(env.AGENT_NOTES_RUNS_DIR), local: true };
  if (isNetworkPath(root, { platform, netUse })) {
    const base = env.LOCALAPPDATA || path.join(env.USERPROFILE || require('os').homedir(), 'AppData', 'Local');
    const key = crypto.createHash('sha1').update(String(root).toLowerCase()).digest('hex').slice(0, 12);
    return { dir: path.win32.join(base, 'Margin', 'runs', `${path.win32.basename(root) || 'workspace'}-${key}`), local: true };
  }
  return { dir: path.join(dataDir, 'runs'), local: false };
}

module.exports = { isNetworkPath, runsDirFor };
