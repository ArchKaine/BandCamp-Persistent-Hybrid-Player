/* ============================================================================
 * OmniDeck Studio — Shared Auto-DJ & Audio DSP Pure Helpers (UMD)
 * Loaded in renderer via <script src="autodj-core.js"> and in Node tests via require().
 * ============================================================================ */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.OmniDeckAutoDjCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  function normalizeArtistKey(raw) {
    return String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function getPrimaryArtistKey(raw) {
    const norm = normalizeArtistKey(raw);
    if (!norm) return '';
    return norm
      .replace(/\s*[\(\[]?\s*(?:feat\.?|ft\.?|featuring)\b.*$/i, '')
      .trim();
  }

  function isArtistCleanExempt(exemptSet, artist, albumArtist) {
    if (!exemptSet || !exemptSet.size) return false;
    const candidates = [
      normalizeArtistKey(artist),
      getPrimaryArtistKey(artist),
      normalizeArtistKey(albumArtist),
      getPrimaryArtistKey(albumArtist)
    ].filter(Boolean);
    for (const c of candidates) {
      if (exemptSet.has(c)) return true;
    }
    return false;
  }

  function hasSpectralShelf16k(track) {
    if (!track) return false;
    const spec = String(track.spectralStatus || track.specStatus || track.spec_status || '').toLowerCase();
    if (spec === 'shelf-16k' || spec === 'fake' || spec === '16k!') return true;
    const khz = Number(track.spectralCutoffKhz);
    return Number.isFinite(khz) && khz > 0 && khz <= 16.5;
  }

  function parseCamelot(c) {
    const m = String(c || '').trim().toUpperCase().match(/^(\d{1,2})([AB])$/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    if (n < 1 || n > 12) return null;
    return { n, mode: m[2] };
  }

  function camelotCompat(a, b) {
    const ca = parseCamelot(a);
    const cb = parseCamelot(b);
    if (!ca || !cb) return 0;
    const dist = Math.min(Math.abs(ca.n - cb.n), 12 - Math.abs(ca.n - cb.n));
    if (dist === 0 && ca.mode === cb.mode) return 1.0;
    if (dist === 0 && ca.mode !== cb.mode) return 0.85;
    if (dist === 1 && ca.mode === cb.mode) return 0.85;
    if (dist === 2 && ca.mode === cb.mode) return 0.3;
    return -0.35;
  }

  function tempoCompat(a, b) {
    if (!a || !b || a <= 0 || b <= 0) return 0;
    const ratios = [a / b, (a * 2) / b, a / (b * 2)];
    const bestDiff = Math.min(...ratios.map((r) => Math.abs(1 - r)));
    if (bestDiff <= 0.06) return 1.0;
    if (bestDiff <= 0.14) return 0.45;
    if (bestDiff >= 0.30) return -0.35;
    return 0;
  }

  function buildEqualPowerCurves(steps = 64) {
    const n = Math.max(2, parseInt(steps, 10) || 64);
    const outCurve = new Float32Array(n);
    const inCurve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      outCurve[i] = Math.cos(t * Math.PI * 0.5);
      inCurve[i] = Math.sin(t * Math.PI * 0.5);
    }
    return { outCurve, inCurve };
  }

  function computeBpmCrossfadePlan(outBpm, inBpm, baseFadeSec) {
    const base = Math.max(0.25, Number(baseFadeSec) || 0);
    const a = Number(outBpm);
    const b = Number(inBpm);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 30 || b <= 30) {
      return { matched: false, clash: false, startRate: 1.0, fadeSec: base, ratioDiff: 0 };
    }
    // Check 1x, half-time, and double-time alignments
    const candidates = [b, b * 2, b * 0.5];
    let bestEffective = b;
    let bestDiff = Infinity;
    for (const eff of candidates) {
      const diff = Math.abs(a - eff) / eff;
      if (diff < bestDiff) {
        bestDiff = diff;
        bestEffective = eff;
      }
    }
    if (bestDiff <= 0.06) {
      const startRate = Math.max(0.94, Math.min(1.06, a / bestEffective));
      return { matched: true, clash: false, startRate, fadeSec: base, ratioDiff: bestDiff };
    }
    if (bestDiff > 0.22) {
      return { matched: false, clash: true, startRate: 1.0, fadeSec: Math.min(base, 1.5), ratioDiff: bestDiff };
    }
    return { matched: false, clash: false, startRate: 1.0, fadeSec: base, ratioDiff: bestDiff };
  }

  function computeWaveformMarkers({ peaks, duration, crossfadeSec = 0, abA = null, abB = null, bookmarkTime = null } = {}) {
    const dur = Number(duration) || 0;
    const xfSec = Math.max(0, Number(crossfadeSec) || 0);
    const out = {
      effectiveEnd: dur,
      deadAirStartPct: null,
      xfStartPct: null,
      abAPct: null,
      abBPct: null,
      bookmarkPct: null
    };
    if (dur <= 0) return out;

    if (Array.isArray(peaks) && peaks.length >= 20 && dur >= 20) {
      let silentBars = 0;
      for (let i = peaks.length - 1; i >= 0; i--) {
        if (Number(peaks[i] || 0) < 0.045) silentBars++;
        else break;
      }
      const trailingSilenceSec = (silentBars / peaks.length) * dur;
      if (trailingSilenceSec >= 2.5) {
        const trimSec = Math.min(trailingSilenceSec - 0.8, 25);
        if (dur - trimSec > xfSec + 3) {
          out.effectiveEnd = dur - trimSec;
          out.deadAirStartPct = Math.max(0, Math.min(1, out.effectiveEnd / dur));
        }
      }
    }

    if (xfSec > 0 && out.effectiveEnd > xfSec + 1.5) {
      out.xfStartPct = Math.max(0, Math.min(1, (out.effectiveEnd - xfSec) / dur));
    }
    if (abA !== null && Number.isFinite(Number(abA)) && Number(abA) >= 0) {
      out.abAPct = Math.max(0, Math.min(1, Number(abA) / dur));
    }
    if (abB !== null && Number.isFinite(Number(abB)) && Number(abB) >= 0) {
      out.abBPct = Math.max(0, Math.min(1, Number(abB) / dur));
    }
    if (bookmarkTime !== null && Number.isFinite(Number(bookmarkTime)) && Number(bookmarkTime) > 15 && Number(bookmarkTime) < dur - 20) {
      out.bookmarkPct = Math.max(0, Math.min(1, Number(bookmarkTime) / dur));
    }
    return out;
  }

  return {
    normalizeArtistKey,
    getPrimaryArtistKey,
    isArtistCleanExempt,
    hasSpectralShelf16k,
    parseCamelot,
    camelotCompat,
    tempoCompat,
    buildEqualPowerCurves,
    computeBpmCrossfadePlan,
    computeWaveformMarkers
  };
});
