const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const electron = require('electron');

const base = path.join(os.tmpdir(), 'opencode');
fs.mkdirSync(base, { recursive: true });
const directory = fs.mkdtempSync(path.join(base, 'neon-casino-smoke-'));
const env = { ...process.env, NEON_SMOKE_DIRECTORY: directory };
delete env.ELECTRON_RUN_AS_NODE;
delete env.ODDS_API_KEY;
try {
  const result = spawnSync(electron, [path.join(__dirname, 'smoke-electron.cjs')], {
    env, stdio: 'inherit', timeout: 60_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Desktop smoke check failed (${result.status ?? result.signal}).`);
} finally {
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
