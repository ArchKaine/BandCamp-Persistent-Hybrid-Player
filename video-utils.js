/* ============================================================================
 * OmniDeck Studio — Video & Subtitle Pure Utilities (UMD)
 * Shared by main.js, library-manager.js, renderer, and Node unit tests.
 * ============================================================================ */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.OmniDeckVideoUtils = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const VIDEO_EXTENSIONS = ['.mp4', '.m4v', '.mkv', '.webm', '.mov', '.avi', '.ogv', '.ts'];
  const VIDEO_EXT_SET = new Set(VIDEO_EXTENSIONS);
  const STRICT_VIDEO_EXT_SET = new Set(['.mkv', '.mov', '.m4v', '.avi', '.ogv', '.ts']);
  const SUBTITLE_EXT_SET = new Set(['.vtt', '.srt']);

  function getExtLower(filePath) {
    const s = String(filePath || '').trim();
    const clean = s.split('?')[0].split('#')[0];
    const dot = clean.lastIndexOf('.');
    const slash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    if (dot <= slash || dot < 0) return '';
    return clean.slice(dot).toLowerCase();
  }

  function isVideoPath(filePath) {
    return VIDEO_EXT_SET.has(getExtLower(filePath));
  }

  function isStrictVideoPath(filePath) {
    return STRICT_VIDEO_EXT_SET.has(getExtLower(filePath));
  }

  function isSubtitlePath(filePath) {
    return SUBTITLE_EXT_SET.has(getExtLower(filePath));
  }

  function parseVttTime(raw) {
    const m = String(raw || '').trim().match(/^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{1,3})$/);
    if (!m) return null;
    const h = m[1] ? parseInt(m[1], 10) : 0;
    const min = parseInt(m[2], 10);
    const sec = parseInt(m[3], 10);
    const ms = parseInt(m[4].padEnd(3, '0').slice(0, 3), 10);
    return h * 3600 + min * 60 + sec + ms / 1000;
  }

  function formatVttTime(totalSec) {
    const clamped = Math.max(0, Number(totalSec) || 0);
    const totalMs = Math.round(clamped * 1000);
    const h = Math.floor(totalMs / 3600000);
    const min = Math.floor((totalMs % 3600000) / 60000);
    const sec = Math.floor((totalMs % 60000) / 1000);
    const ms = totalMs % 1000;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  function convertSrtToVtt(rawText) {
    const text = String(rawText || '')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();
    if (!text) return 'WEBVTT\n\n';
    if (/^WEBVTT(?:\s|$)/i.test(text)) {
      return `${text}\n`;
    }

    const blocks = text.split(/\n{2,}/);
    const out = ['WEBVTT', ''];
    for (const block of blocks) {
      const lines = block.split('\n');
      if (!lines.length) continue;
      let startIdx = 0;
      if (/^\d+$/.test(lines[0].trim()) && lines.length > 1 && lines[1].includes('-->')) {
        startIdx = 1;
      }
      const timingLine = lines[startIdx] || '';
      const tm = timingLine.match(/(\d{1,3}:\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,3}:\d{2}:\d{2}[.,]\d{1,3})(.*)$/);
      if (!tm) continue;
      const start = tm[1].replace(',', '.');
      const end = tm[2].replace(',', '.');
      const settings = tm[3] || '';
      out.push(`${start} --> ${end}${settings}`);
      for (let i = startIdx + 1; i < lines.length; i++) {
        out.push(lines[i]);
      }
      out.push('');
    }
    return out.join('\n');
  }

  function shiftVttTimestamps(vttText, deltaSec) {
    const delta = Number(deltaSec) || 0;
    const base = convertSrtToVtt(vttText);
    if (Math.abs(delta) < 0.001) return base;

    const blocks = base.replace(/^WEBVTT[^\n]*\n+/, '').split(/\n{2,}/);
    const out = ['WEBVTT', ''];
    for (const block of blocks) {
      const lines = block.split('\n');
      if (!lines.length) continue;
      const tIdx = lines.findIndex((l) => l.includes('-->'));
      if (tIdx < 0) continue;
      const tm = lines[tIdx].match(/((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{1,3})(.*)$/);
      if (!tm) continue;
      const s = parseVttTime(tm[1]);
      const e = parseVttTime(tm[2]);
      if (s === null || e === null) continue;
      const ns = s + delta;
      const ne = e + delta;
      if (ne <= 0.01) continue;
      out.push(`${formatVttTime(Math.max(0, ns))} --> ${formatVttTime(Math.max(0.05, ne))}${tm[3] || ''}`);
      for (let i = tIdx + 1; i < lines.length; i++) out.push(lines[i]);
      out.push('');
    }
    return out.join('\n');
  }

  function parseFfmpegDurationSec(stderrText) {
    const m = String(stderrText || '').match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
    if (!m) return 0;
    return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
  }

  return {
    VIDEO_EXTENSIONS,
    VIDEO_EXT_SET,
    STRICT_VIDEO_EXT_SET,
    SUBTITLE_EXT_SET,
    getExtLower,
    isVideoPath,
    isStrictVideoPath,
    isSubtitlePath,
    parseVttTime,
    formatVttTime,
    convertSrtToVtt,
    shiftVttTimestamps,
    parseFfmpegDurationSec
  };
});
