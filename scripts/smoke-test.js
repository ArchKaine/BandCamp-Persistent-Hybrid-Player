#!/usr/bin/env node
'use strict';

/**
 * Automated Electron boot smoke test.
 * Launches OmniDeck Studio in an isolated temp user-data profile, waits for
 * startup + Deck initialization, and fails if main or renderer emits any
 * uncaught exception, unhandled rejection, preload error, or renderer crash.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SOAK_MS = Math.max(3000, Number(process.env.OMNIDECK_SMOKE_MS) || 7000);
const electronBin = require('electron');

const FATAL_PATTERNS = [
  /UnhandledPromiseRejection/i,
  /\bReferenceError\b/,
  /\bSyntaxError\b/,
  /Uncaught\s+\w*Error/i,
  /\[Deck:error\]/,
  /\[Deck\]\s+preload-error/,
  /\[Deck\]\s+render-process-gone/,
  /\[Browser\]\s+preload-error/,
  /\[Browser\]\s+render-process-gone/,
  /\[SingleInstance\]\s+Another OmniDeck Studio instance/
];

function hasCommand(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
    stdio: 'ignore',
    windowsHide: true
  });
  return r.status === 0;
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-smoke-'));
const appArgs = [
  ROOT,
  '--no-sandbox',
  '--disable-gpu',
  `--user-data-dir=${tmpDir}`
];

let cmd = electronBin;
let args = appArgs;
if (process.platform === 'linux' && !process.env.DISPLAY) {
  if (!hasCommand('xvfb-run')) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    console.error('[smoke-test] No DISPLAY and xvfb-run not found — cannot run headless Electron smoke test.');
    process.exit(1);
  }
  cmd = 'xvfb-run';
  args = ['-a', electronBin, ...appArgs];
}

const env = {
  ...process.env,
  XDG_CONFIG_HOME: tmpDir,
  ELECTRON_ENABLE_LOGGING: '1'
};

let output = '';
let sawStartup = false;
let fatalHit = '';
let finished = false;

const child = spawn(cmd, args, {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true
});

function cleanupAndExit(code, reason) {
  if (finished) return;
  finished = true;
  try { child.kill('SIGTERM'); } catch {}
  setTimeout(() => {
    try { if (!child.killed) child.kill('SIGKILL'); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    if (code === 0) {
      console.log(`[smoke-test] PASS — ${reason}`);
    } else {
      console.error(`[smoke-test] FAIL — ${reason}`);
      console.error('--- Electron output tail ---');
      console.error(output.split(/\r?\n/).slice(-40).join('\n'));
    }
    process.exit(code);
  }, 400);
}

function handleChunk(buf) {
  const text = String(buf || '');
  output += text;
  if (/\[Startup\]\s+Bandcamp Studio Deck/.test(output)) {
    sawStartup = true;
  }
  for (const re of FATAL_PATTERNS) {
    const m = re.exec(text);
    if (m) {
      fatalHit = m[0];
      cleanupAndExit(1, `Detected fatal error during boot: ${fatalHit}`);
      return;
    }
  }
}

child.stdout.on('data', handleChunk);
child.stderr.on('data', handleChunk);

child.on('error', (err) => {
  cleanupAndExit(1, `Failed to spawn Electron: ${err.message}`);
});

child.on('exit', (code, signal) => {
  if (finished) return;
  if (fatalHit) {
    cleanupAndExit(1, `Detected fatal error: ${fatalHit}`);
  } else {
    cleanupAndExit(1, `Electron exited prematurely (code=${code}, signal=${signal})`);
  }
});

setTimeout(() => {
  if (finished) return;
  if (!sawStartup) {
    cleanupAndExit(1, `Did not observe "[Startup] Bandcamp Studio Deck" within ${SOAK_MS}ms`);
    return;
  }
  cleanupAndExit(0, `Booted cleanly for ${SOAK_MS}ms with zero fatal main/renderer errors`);
}, SOAK_MS);
