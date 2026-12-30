'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROTOCOL_SCHEME = 'omnideck';
const SIMPLE_ACTIONS = new Set([
  'play',
  'pause',
  'toggle',
  'play-pause',
  'stop',
  'next',
  'prev',
  'mute',
  'export-clip',
  'open-prefs',
  'focus'
]);

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseOmnideckUri(rawUri) {
  if (!rawUri || typeof rawUri !== 'string') return null;
  const trimmed = rawUri.trim();
  if (!trimmed.toLowerCase().startsWith(`${PROTOCOL_SCHEME}://`)) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${PROTOCOL_SCHEME}:`) return null;

  // Accept omnideck://play, omnideck://host/path, normalize to single lowercase action
  const hostPart = String(parsed.hostname || '').trim().toLowerCase();
  const pathPart = String(parsed.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const action = hostPart || pathPart;
  if (!action) return null;

  const q = parsed.searchParams;

  if (SIMPLE_ACTIONS.has(action)) {
    return {
      ok: true,
      action: action === 'play-pause' ? 'toggle' : action,
      raw: trimmed
    };
  }

  if (action === 'seek') {
    const secRaw = q.get('sec') ?? q.get('t') ?? q.get('time');
    const sec = Number(secRaw);
    if (!Number.isFinite(sec) || sec < 0 || sec > 86400 * 7) return null;
    return { ok: true, action: 'seek', sec, raw: trimmed };
  }

  if (action === 'volume') {
    const rawLevel = q.get('level') ?? q.get('v') ?? q.get('value');
    const num = Number(rawLevel);
    if (!Number.isFinite(num) || num < 0 || num > 100) return null;
    const level = num > 1 ? num / 100 : num;
    return { ok: true, action: 'volume', level: Math.max(0, Math.min(1, level)), raw: trimmed };
  }

  if (action === 'open') {
    const targetUrl = String(q.get('url') || '').trim();
    if (!isSafeHttpUrl(targetUrl)) return null;
    const audioOnly = q.get('audio') === '1' || q.get('audio') === 'true';
    return { ok: true, action: 'open', url: targetUrl, audioOnly, raw: trimmed };
  }

  if (action === 'search') {
    const query = String(q.get('q') || q.get('query') || '').trim().slice(0, 300);
    if (!query) return null;
    return { ok: true, action: 'search', query, raw: trimmed };
  }

  if (action === 'workspace') {
    const name = String(q.get('name') || q.get('id') || '').trim().slice(0, 120);
    if (!name) return null;
    return { ok: true, action: 'workspace', name, raw: trimmed };
  }

  if (action === 'eq') {
    const preset = String(q.get('preset') || '').trim().slice(0, 120);
    if (!preset) return null;
    return { ok: true, action: 'eq', preset, raw: trimmed };
  }

  if (action === 'play-file') {
    const filePath = String(q.get('path') || '').trim();
    if (!filePath || filePath.includes('\0') || !path.isAbsolute(filePath)) return null;
    return { ok: true, action: 'play-file', filePath, raw: trimmed };
  }

  return null;
}

function extractOmnideckUris(argv) {
  if (!Array.isArray(argv)) return [];
  const out = [];
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    const t = arg.trim();
    if (t.toLowerCase().startsWith(`${PROTOCOL_SCHEME}://`)) {
      out.push(t);
    }
  }
  return out;
}

function createOmnideckProtocolManager(deps = {}) {
  const { createDeckWindow, getDeckWindow } = deps;
  const pending = [];

  function dispatchUri(rawUri) {
    const parsed = parseOmnideckUri(rawUri);
    if (!parsed) return { ok: false, error: 'Invalid or unsupported omnideck:// URI.' };

    if (parsed.action === 'play-file' && !fs.existsSync(parsed.filePath)) {
      return { ok: false, error: 'Target file does not exist.' };
    }

    const win = typeof createDeckWindow === 'function'
      ? createDeckWindow()
      : (typeof getDeckWindow === 'function' ? getDeckWindow() : null);
    if (!win || win.isDestroyed()) {
      pending.push(parsed);
      return { ok: true, queued: true, parsed };
    }

    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();

    const send = () => {
      if (!win.isDestroyed()) {
        win.webContents.send('bc:command', {
          type: 'omnideck-uri',
          ...parsed
        });
      }
    };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
    else send();

    return { ok: true, dispatched: true, parsed };
  }

  function flushPending() {
    if (!pending.length) return 0;
    const items = pending.splice(0, pending.length);
    let count = 0;
    for (const item of items) {
      if (dispatchUri(item.raw).ok) count++;
    }
    return count;
  }

  function handleArgv(argv) {
    const uris = extractOmnideckUris(argv);
    if (!uris.length) return false;
    let handled = false;
    for (const uri of uris) {
      if (dispatchUri(uri).ok) handled = true;
    }
    return handled;
  }

  return {
    parseOmnideckUri,
    extractOmnideckUris,
    dispatchUri,
    flushPending,
    handleArgv
  };
}

module.exports = {
  PROTOCOL_SCHEME,
  isSafeHttpUrl,
  parseOmnideckUri,
  extractOmnideckUris,
  createOmnideckProtocolManager
};
