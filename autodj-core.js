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

  function camelotCompat(a, b, energyMode = 'neutral') {
    const ca = parseCamelot(a);
    const cb = parseCamelot(b);
    if (!ca || !cb) return 0;
    const signedDiff = ((cb.n - ca.n) % 12 + 12) % 12; // 0..11 clockwise steps
    const dist = Math.min(signedDiff, 12 - signedDiff);
    const mode = String(energyMode || 'neutral').toLowerCase();

    if (mode === 'ramp' || mode === 'heavy') {
      if (ca.mode === cb.mode) {
        if (signedDiff === 1) return 0.92;  // +1 fifth lift
        if (signedDiff === 2) return 0.90;  // +2 whole-step energy boost
        if (signedDiff === 0) return 0.85;
        if (signedDiff === 7) return 0.70;  // +7 semitone energy lift
        if (signedDiff === 11) return 0.55; // -1 gentle step
      } else if (signedDiff === 0) {
        return (ca.mode === 'A' && cb.mode === 'B') ? 0.90 : 0.75; // minor -> major lift
      }
      return -0.35;
    }

    if (mode === 'chill') {
      if (ca.mode === cb.mode) {
        if (signedDiff === 11) return 0.95; // -1 cool-down step
        if (signedDiff === 0) return 0.95;
        if (signedDiff === 1) return 0.65;
        if (signedDiff === 10) return 0.55; // -2 cool-down drop
      } else if (signedDiff === 0) {
        return (ca.mode === 'B' && cb.mode === 'A') ? 0.95 : 0.75; // major -> minor cool-down
      }
      return -0.35;
    }

    if (mode === 'sludge') {
      if (ca.mode === 'A' && cb.mode === 'A') {
        if (dist === 0) return 1.0;  // stay locked in minor
        if (dist === 1) return 0.92; // adjacent minor
        if (dist === 2) return 0.75; // whole-step heavy shift
        if (signedDiff === 5 || signedDiff === 7) return 0.55; // fourth/fifth dark pivot
      } else if (signedDiff === 0) {
        return (ca.mode === 'B' && cb.mode === 'A') ? 0.95 : 0.35; // reward darkening to minor, dampen bright lift
      } else if (ca.mode === 'B' && cb.mode === 'B' && dist <= 1) {
        return 0.45;
      }
      return -0.35;
    }

    if (dist === 0 && ca.mode === cb.mode) return 1.0;
    if (dist === 0 && ca.mode !== cb.mode) return 0.85;
    if (dist === 1 && ca.mode === cb.mode) return 0.85;
    if (dist === 2 && ca.mode === cb.mode) return 0.3;
    return -0.35;
  }

  function computeTrackEnergy(track) {
    if (!track || typeof track !== 'object') return null;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    let wSum = 0;
    let vSum = 0;

    const bpm = Number(track.bpm || 0);
    if (Number.isFinite(bpm) && bpm >= 40 && bpm <= 240) {
      const effBpm = bpm > 175 ? bpm * 0.5 : (bpm < 65 ? bpm * 2 : bpm);
      vSum += clamp01((effBpm - 65) / 95) * 0.45;
      wSum += 0.45;
    }

    let lufs = Number(track.lufs);
    if (!Number.isFinite(lufs)) {
      const rg = parseFloat(String(track.rgTrackGain ?? track.replayGainTrack ?? track.replayGain ?? track.rg_track_gain ?? ''));
      if (Number.isFinite(rg)) lufs = -18 - rg; // RG 0 dB ~= -18 LUFS
    }
    if (Number.isFinite(lufs) && lufs >= -40 && lufs <= 0) {
      vSum += clamp01((lufs + 20) / 14) * 0.35;
      wSum += 0.35;
    }

    const dr = Number(track.drScore ?? track.dr ?? 0);
    if (Number.isFinite(dr) && dr >= 1 && dr <= 30) {
      vSum += clamp01(1 - (dr - 4) / 12) * 0.20;
      wSum += 0.20;
    }

    if (wSum <= 0) return null;
    return Number((vSum / wSum).toFixed(3));
  }

  function computeTrackDensity(track) {
    if (!track || typeof track !== 'object') return null;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    let wSum = 0;
    let vSum = 0;

    let lufs = Number(track.lufs);
    if (!Number.isFinite(lufs)) {
      const rg = parseFloat(String(track.rgTrackGain ?? track.replayGainTrack ?? track.replayGain ?? track.rg_track_gain ?? ''));
      if (Number.isFinite(rg)) lufs = -18 - rg;
    }
    if (Number.isFinite(lufs) && lufs >= -40 && lufs <= 0) {
      vSum += clamp01((lufs + 18) / 12) * 0.62;
      wSum += 0.62;
    }

    const dr = Number(track.drScore ?? track.dr ?? 0);
    if (Number.isFinite(dr) && dr >= 1 && dr <= 30) {
      vSum += clamp01(1 - (dr - 4) / 11) * 0.38;
      wSum += 0.38;
    }

    if (wSum <= 0) return null;
    return Number((vSum / wSum).toFixed(3));
  }

  function scoreTransition(prevTrack, nextTrack, opts = {}) {
    if (!prevTrack || !nextTrack) return { score: 0, note: '' };
    const energyMode = String(opts.energyMode || 'neutral').toLowerCase();
    const tempoWeight = Math.max(0, Math.min(1, Number(opts.tempoWeight ?? 0.35)));
    const harmonicWeight = Math.max(0, Math.min(1, Number(opts.harmonicWeight ?? 0.35)));

    let score = 0;
    const notes = [];

    // 1. Directional harmonic transition
    if (harmonicWeight > 0 && prevTrack.camelot && nextTrack.camelot) {
      const hc = camelotCompat(prevTrack.camelot, nextTrack.camelot, energyMode);
      score += hc * 0.85 * harmonicWeight;
      const ca = parseCamelot(prevTrack.camelot);
      const cb = parseCamelot(nextTrack.camelot);
      if (ca && cb) {
        const sd = ((cb.n - ca.n) % 12 + 12) % 12;
        if ((energyMode === 'ramp' || energyMode === 'heavy') && ca.mode === cb.mode && (sd === 2 || sd === 7)) {
          notes.push(`energy boost (+${sd})`);
        } else if (hc >= 0.85) {
          notes.push(`harmonic ${nextTrack.camelot}`);
        }
      }
    }

    // 2. Step-to-step tempo transition
    const aBpm = Number(prevTrack.bpm || 0);
    const bBpm = Number(nextTrack.bpm || 0);
    if (tempoWeight > 0 && aBpm > 30 && bBpm > 30) {
      if (energyMode === 'ramp') {
        const ratio = bBpm / aBpm;
        if (ratio >= 1.01 && ratio <= 1.12) { score += 0.85 * tempoWeight; notes.push('smooth ramp'); }
        else if (ratio >= 0.98 && ratio < 1.01) score += 0.35 * tempoWeight;
        else if (ratio < 0.94 || ratio > 1.22) score -= 0.75 * tempoWeight;
      } else if (energyMode === 'chill') {
        const ratio = bBpm / aBpm;
        if (ratio >= 0.88 && ratio <= 0.99) { score += 0.85 * tempoWeight; notes.push('smooth chill'); }
        else if (ratio > 1.08) score -= 0.75 * tempoWeight;
      } else if (energyMode === 'sludge') {
        if (bBpm >= 55 && bBpm <= 108) {
          score += (0.55 + Math.max(0, tempoCompat(aBpm, bBpm)) * 0.35) * tempoWeight;
          if (!notes.length) notes.push('sludge groove');
        } else if (bBpm > 128) {
          score -= 0.75 * tempoWeight;
        } else {
          score += tempoCompat(aBpm, bBpm) * 0.55 * tempoWeight;
        }
      } else {
        score += tempoCompat(aBpm, bBpm) * 0.85 * tempoWeight;
      }
    }

    // 3. Composite acoustic energy / density continuity
    if (energyMode === 'sludge') {
      const dB = computeTrackDensity(nextTrack);
      if (dB !== null) {
        if (dB >= 0.62) { score += 0.55; if (!notes.length) notes.push('heavy weight'); }
        else if (dB <= 0.35) score -= 0.55;
      }
      return { score, note: notes[0] || '' };
    }
    const eA = computeTrackEnergy(prevTrack);
    const eB = computeTrackEnergy(nextTrack);
    if (eA !== null && eB !== null) {
      const diff = eB - eA;
      if (energyMode === 'ramp') {
        if (diff >= 0.02 && diff <= 0.22) score += 0.55;
        else if (diff < -0.10) score -= 0.55;
      } else if (energyMode === 'chill') {
        if (diff <= -0.02 && diff >= -0.22) score += 0.55;
        else if (diff > 0.12) score -= 0.55;
      } else {
        const absDiff = Math.abs(diff);
        if (absDiff <= 0.15) score += 0.40;
        else if (absDiff >= 0.38) score -= 0.50;
      }
    }

    return { score, note: notes[0] || '' };
  }

  function sequenceAutoDjBatch(scored, opts = {}) {
    if (!Array.isArray(scored) || !scored.length) return [];
    const pickCount = Math.max(1, Math.min(10, parseInt(opts.pickCount ?? 3, 10) || 1));
    const topK = Math.max(pickCount * 4, Math.min(scored.length, parseInt(opts.topK ?? 48, 10) || 48));
    // Pre-diversify candidate pool so 1-2 artists can't hog the topK window
    const diversified = [];
    const overflow = [];
    const artCounts = new Map();
    const maxPerArtist = 2;
    for (let i = 0; i < scored.length && diversified.length < topK; i++) {
      const item = scored[i];
      const art = getPrimaryArtistKey(item?.track?.artist);
      if (art && (artCounts.get(art) || 0) >= maxPerArtist) {
        overflow.push(item);
        continue;
      }
      if (art) artCounts.set(art, (artCounts.get(art) || 0) + 1);
      diversified.push(item);
    }
    for (let i = 0; i < overflow.length && diversified.length < topK; i++) {
      diversified.push(overflow[i]);
    }
    const pool = diversified;
    if (pickCount === 1 || pool.length <= 1) return pool.slice(0, 1);

    const refTrack = opts.refTrack || null;
    const energyMode = String(opts.energyMode || 'neutral').toLowerCase();
    const diversity = Math.max(0, Math.min(1, Number(opts.diversity ?? 0.6)));
    const variety = Math.max(0, Math.min(1, Number(opts.variety ?? 0.45)));
    const tempoWeight = Math.max(0, Math.min(1, Number(opts.tempoWeight ?? 0.35)));
    const harmonicWeight = Math.max(0, Math.min(1, Number(opts.harmonicWeight ?? 0.35)));
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const beamWidth = Math.min(16, Math.max(6, pool.length));
    const expandLimit = Math.min(pool.length, Math.max(24, Math.round(24 + variety * 36)));

    let beams = [{
      indices: [],
      total: 0,
      lastTrack: refTrack,
      artists: new Set(),
      albums: new Set(),
      primaries: new Map(),
      notes: []
    }];

    for (let step = 0; step < pickCount; step++) {
      const nextBeams = [];
      for (const beam of beams) {
        let tried = 0;
        for (let i = 0; i < pool.length && tried < expandLimit; i++) {
          if (beam.indices.includes(i)) continue;
          tried++;
          const cand = pool[i];
          const tr = cand.track || {};
          const art = getPrimaryArtistKey(tr.artist);
          const alb = String(tr.album || '').trim().toLowerCase();
          const prim = String(cand.primary || '');

          let stepDelta = Number(cand.score || 0);

          // Step-to-step transition score (step 0 already includes refTrack in base score; still reward directional boost)
          let stepNote = '';
          if (beam.lastTrack) {
            const trScore = scoreTransition(beam.lastTrack, tr, {
              energyMode,
              tempoWeight: step === 0 ? tempoWeight * 0.35 : tempoWeight,
              harmonicWeight: step === 0 ? harmonicWeight * 0.35 : harmonicWeight
            });
            stepDelta += trScore.score;
            stepNote = step > 0 ? trScore.note : '';
          }

          // Intra-batch anti-clumping
          if (art && beam.artists.has(art)) stepDelta -= 2.6;
          if (alb && beam.albums.has(alb)) stepDelta -= 1.6;
          if (diversity > 0 && prim) {
            const pCnt = beam.primaries.get(prim) || 0;
            if (pCnt > 0) stepDelta -= diversity * pCnt * 0.95;
          }

          // Controlled variety jitter so repeated runs stay fresh
          if (variety > 0) {
            stepDelta += (rng() - 0.5) * (0.40 + variety * 1.50);
          }

          const nextArtists = new Set(beam.artists);
          if (art) nextArtists.add(art);
          const nextAlbums = new Set(beam.albums);
          if (alb) nextAlbums.add(alb);
          const nextPrimaries = new Map(beam.primaries);
          if (prim) nextPrimaries.set(prim, (nextPrimaries.get(prim) || 0) + 1);

          nextBeams.push({
            indices: [...beam.indices, i],
            total: beam.total + stepDelta,
            lastTrack: tr,
            artists: nextArtists,
            albums: nextAlbums,
            primaries: nextPrimaries,
            notes: [...beam.notes, stepNote]
          });
        }
      }
      if (!nextBeams.length) break;
      nextBeams.sort((a, b) => b.total - a.total);
      beams = nextBeams.slice(0, beamWidth);
    }

    // Temperature-weighted pick across top beams instead of deterministic argmax
    let best = beams[0];
    if (beams.length > 1 && variety > 0.05) {
      const topBeams = beams.slice(0, Math.min(beams.length, Math.max(2, Math.round(2 + variety * 6))));
      const maxT = topBeams[0].total;
      const temp = Math.max(0.25, 0.35 + variety * 1.15);
      const weights = topBeams.map((b) => Math.exp(Math.max(-8, Math.min(0, (b.total - maxT) / temp))));
      const sumW = weights.reduce((a, b) => a + b, 0);
      let r = rng() * sumW;
      for (let i = 0; i < topBeams.length; i++) {
        r -= weights[i];
        if (r <= 0) { best = topBeams[i]; break; }
      }
    }
    if (!best) return pool.slice(0, pickCount);
    return best.indices.map((idx, pos) => {
      const item = pool[idx];
      const note = best.notes[pos];
      if (!note) return item;
      const reason = item.reason ? (item.reason.includes(note) ? item.reason : `${item.reason} · ${note}`) : note;
      return { ...item, reason };
    });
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
    computeTrackEnergy,
    computeTrackDensity,
    scoreTransition,
    sequenceAutoDjBatch,
    buildEqualPowerCurves,
    computeBpmCrossfadePlan,
    computeWaveformMarkers
  };
});
