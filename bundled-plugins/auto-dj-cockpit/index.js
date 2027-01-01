/* ============================================================================
 * OmniDeck Studio Plugin — Auto-DJ Cockpit v1.2.0
 * Consumer of window.OmniDeckAutoDJ, window.OmniDeckAutoDjCore & OmniDeckPanels
 * ============================================================================ */
(() => {
  'use strict';

  const PANEL_ID = 'auto-dj-cockpit';
  const AUTO_REROLL_KEY = 'adjc_auto_reroll_v1';

  const VIBE_MACROS = [
    {
      id: 'late-night',
      label: '🌙 Late Night',
      title: 'Smart · Chill · High DR · Clean Masters',
      mode: 'smart',
      steering: { energy: 'chill', highDr: true, cleanOnly: true, deepCuts: false, eraLock: false }
    },
    {
      id: 'peak-climb',
      label: '📈 Peak Climb',
      title: 'Smart · Ramp Up · Directional harmonic boosts',
      mode: 'smart',
      steering: { energy: 'ramp', highDr: false, cleanOnly: false, deepCuts: false, eraLock: false }
    },
    {
      id: 'harmonic-lock',
      label: '🎛 Harmonic Lock',
      title: 'Smart · Tight BPM (±6%) & Camelot lock',
      mode: 'smart',
      steering: { energy: 'lock', highDr: false, cleanOnly: true, deepCuts: false, eraLock: false }
    },
    {
      id: 'crate-dig',
      label: '💎 Crate Dig',
      title: 'Discovery · Deep Cuts · Neutral energy',
      mode: 'discovery',
      steering: { energy: 'neutral', highDr: false, cleanOnly: false, deepCuts: true, eraLock: false }
    },
    {
      id: 'doom-sludge',
      label: '🤘 Doom / Sludge',
      title: 'Smart · Low-ish BPM (55–108), high density/low-end weight & minor keys',
      mode: 'smart',
      steering: { energy: 'sludge', highDr: false, cleanOnly: false, deepCuts: false, eraLock: false }
    }
  ];

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectStyles() {
    const existing = document.getElementById('adjc-styles');
    if (existing) existing.remove();
    const style = document.createElement('style');
    style.id = 'adjc-styles';
    style.textContent = `
      .adjc-wrap { padding: 10px 12px; display: flex; flex-direction: column; gap: 9px; font-size: 12px; color: var(--text, #e8ecf5); height: 100%; box-sizing: border-box; overflow: auto; }
      .adjc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .adjc-title { font-weight: 700; font-size: 13px; display: flex; align-items: center; gap: 6px; }
      .adjc-pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--accent, #5ce1e6); display: inline-block; box-shadow: 0 0 8px var(--accent, #5ce1e6); }
      .adjc-pulse.off { background: var(--text-dim, #64748b); box-shadow: none; }
      .adjc-sub { color: var(--text-muted, #939cad); font-size: 11px; }
      .adjc-card { background: var(--bg-elevated, rgba(255,255,255,0.04)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 8px 10px; display: flex; flex-direction: column; gap: 7px; }
      .adjc-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .adjc-pills { display: flex; gap: 5px; flex-wrap: wrap; }
      .adjc-btn { background: var(--bg-panel, rgba(255,255,255,0.07)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: var(--radius-sm, 6px); padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; transition: background 0.12s, border-color 0.12s; }
      .adjc-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.13)); }
      .adjc-btn:disabled { opacity: 0.45; cursor: default; }
      .adjc-btn.on { background: var(--accent, #5ce1e6); color: var(--accent-fg, #091018); border-color: var(--accent-border, transparent); }
      .adjc-btn.warn:hover { background: var(--danger-tint, rgba(255,95,109,0.28)); border-color: var(--danger, rgba(255,95,109,0.5)); }
      .adjc-btn.ok.on { background: rgba(34,197,94,0.2); color: var(--ok, #22c55e); border-color: rgba(34,197,94,0.55); }
      .adjc-btn.macro { font-size: 10.5px; padding: 3px 7px; background: rgba(255,255,255,0.04); }
      .adjc-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--danger-tint, rgba(255,95,109,0.16)); border: 1px solid var(--danger, rgba(255,95,109,0.45)); color: var(--text, inherit); border-radius: 999px; padding: 2px 7px; font-size: 10.5px; cursor: pointer; }
      .adjc-chip.exempt { background: rgba(34,197,94,0.16); border-color: rgba(34,197,94,0.48); color: var(--text, inherit); }
      .adjc-inline-form { display: flex; gap: 5px; align-items: center; }
      .adjc-input { flex: 1; min-width: 110px; background: var(--bg-inset, rgba(0,0,0,0.25)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.16)); border-radius: var(--radius-sm, 6px); padding: 4px 7px; font-size: 11px; outline: none; }
      .adjc-input:focus { border-color: var(--accent, #5ce1e6); }
      .adjc-arc-svg { width: 100%; height: 72px; display: block; border-radius: var(--radius-sm, 6px); background: var(--bg-inset, rgba(0,0,0,0.24)); border: 1px solid var(--border, rgba(255,255,255,0.06)); }
      .adjc-legend { display: flex; align-items: center; gap: 10px; font-size: 10px; color: var(--text-muted, #939cad); }
      .adjc-swatch { width: 8px; height: 8px; border-radius: 2px; display: inline-block; margin-right: 3px; vertical-align: -1px; }
      .adjc-handoff { display: flex; align-items: center; gap: 6px; padding: 2px 8px; font-size: 10px; font-family: var(--font-mono, monospace); color: var(--text-muted, #939cad); }
      .adjc-handoff-line { flex: 1; height: 1px; background: var(--border, rgba(255,255,255,0.08)); }
      .adjc-handoff-pill { padding: 1px 6px; border-radius: 999px; border: 1px solid var(--border, rgba(255,255,255,0.12)); background: var(--bg-inset, rgba(0,0,0,0.22)); white-space: nowrap; }
      .adjc-handoff-pill.good { color: #4ade80; border-color: rgba(74,222,128,0.4); background: rgba(74,222,128,0.09); }
      .adjc-handoff-pill.boost { color: #5ce1e6; border-color: rgba(92,225,230,0.45); background: rgba(92,225,230,0.11); }
      .adjc-handoff-pill.mid { color: #fbbf24; border-color: rgba(251,191,36,0.38); background: rgba(251,191,36,0.08); }
      .adjc-handoff-pill.bad { color: #f87171; border-color: rgba(248,113,113,0.45); background: rgba(248,113,113,0.11); }
      .adjc-slot { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 7px; border-radius: var(--radius-sm, 6px); background: var(--bg-inset, rgba(255,255,255,0.03)); border: 1px solid var(--border, rgba(255,255,255,0.06)); }
      .adjc-slot.locked { border-color: var(--accent-border, rgba(92,225,230,0.45)); background: var(--accent-tint, rgba(92,225,230,0.08)); }
      .adjc-slot-meta { min-width: 0; flex: 1; }
      .adjc-slot-title { font-weight: 600; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .adjc-slot-actions { display: flex; gap: 4px; flex-shrink: 0; }
      .adjc-mini { background: var(--bg-panel, rgba(255,255,255,0.07)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: 5px; padding: 2px 6px; font-size: 10.5px; cursor: pointer; }
      .adjc-mini:hover { background: var(--bg-hover, rgba(255,255,255,0.16)); }
      .adjc-mini.locked { background: var(--accent, #5ce1e6); border-color: var(--accent-border, transparent); color: var(--accent-fg, #091018); }
      .adjc-pick { padding: 7px 8px; border-radius: var(--radius-sm, 6px); background: var(--bg-inset, rgba(0,0,0,0.2)); border: 1px solid var(--border, rgba(255,255,255,0.08)); display: flex; flex-direction: column; gap: 4px; }
      .adjc-pick-top { display: flex; justify-content: space-between; gap: 8px; font-weight: 600; font-size: 11.5px; }
      .adjc-badges { display: flex; gap: 5px; flex-wrap: wrap; font-size: 10px; color: var(--text-muted, #939cad); font-family: var(--font-mono, monospace); }
      .adjc-factors { display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 4px 8px; margin-top: 2px; }
      .adjc-factor { display: flex; flex-direction: column; gap: 2px; font-size: 9.5px; font-family: var(--font-mono, monospace); color: var(--text-muted, #939cad); }
      .adjc-factor-head { display: flex; justify-content: space-between; }
      .adjc-factor-track { height: 4px; border-radius: 99px; background: rgba(255,255,255,0.07); overflow: hidden; }
      .adjc-factor-fill { height: 100%; border-radius: 99px; }
      .adjc-factor-fill.pos { background: var(--accent, #5ce1e6); }
      .adjc-factor-fill.neg { background: var(--danger, #f87171); }
      .adjc-details { background: var(--bg-elevated, rgba(255,255,255,0.04)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 7px 10px; }
      .adjc-details > summary { cursor: pointer; font-weight: 600; font-size: 11.5px; display: flex; align-items: center; justify-content: space-between; list-style: none; }
      .adjc-details > summary::-webkit-details-marker { display: none; }
      .adjc-details-body { margin-top: 8px; display: flex; flex-direction: column; gap: 7px; }
    `;
    document.head.appendChild(style);
  }

  function buildHandoffBadge(prev, next, energyMode, core) {
    const parts = [];
    let cls = '';

    if (prev.bpm && next.bpm) {
      const diff = Math.round(next.bpm - prev.bpm);
      parts.push(`${diff >= 0 ? '+' : ''}${diff} BPM`);
    }

    let hc = null;
    if (prev.camelot && next.camelot && typeof core.camelotCompat === 'function') {
      hc = core.camelotCompat(prev.camelot, next.camelot, energyMode);
      parts.push(`${prev.camelot}→${next.camelot}`);
    }

    let tr = { score: 0, note: '' };
    if (typeof core.scoreTransition === 'function') {
      tr = core.scoreTransition(prev, next, { energyMode });
      if (tr.note) parts.push(tr.note);
    }

    if (tr.note && tr.note.includes('boost')) cls = 'boost';
    else if ((hc !== null && hc >= 0.85) || tr.score >= 0.55) cls = 'good';
    else if ((hc !== null && hc < 0) || tr.score <= -0.35) cls = 'bad';
    else if (parts.length) cls = 'mid';

    if (!parts.length) return '';
    const icon = cls === 'boost' ? '⚡' : (cls === 'good' ? '✓' : (cls === 'bad' ? '⚠' : '•'));
    return `
      <div class="adjc-handoff">
        <span class="adjc-handoff-line"></span>
        <span class="adjc-handoff-pill ${cls}" title="Transition score: ${Number(tr.score || 0).toFixed(2)}">${icon} ${esc(parts.join(' · '))}</span>
        <span class="adjc-handoff-line"></span>
      </div>
    `;
  }

  function buildDualArcSvg(chain, core) {
    const vw = 280;
    const vh = 72;
    const padX = 16;
    const padTop = 10;
    const padBot = 12;
    const plotH = vh - padTop - padBot;

    const bpmPts = chain.map((c, idx) => ({ idx, bpm: c.bpm, c })).filter((p) => p.bpm && p.bpm > 0);
    const engPts = chain.map((c, idx) => ({
      idx,
      e: typeof core.computeTrackEnergy === 'function' ? core.computeTrackEnergy(c) : null,
      c
    })).filter((p) => p.e !== null);

    if (bpmPts.length < 2 && engPts.length < 2) return '';

    const xOf = (idx) => Number((padX + (idx / Math.max(1, chain.length - 1)) * (vw - padX * 2)).toFixed(1));

    let engPath = '';
    let engArea = '';
    let engCircles = '';
    if (engPts.length >= 2) {
      const coords = engPts.map((p) => ({
        x: xOf(p.idx),
        y: Number((padTop + (1 - p.e) * plotH).toFixed(1)),
        pct: Math.round(p.e * 100),
        c: p.c
      }));
      const linePts = coords.map((p) => `${p.x},${p.y}`).join(' ');
      const baseY = vh - padBot;
      const areaPts = `${coords[0].x},${baseY} ${linePts} ${coords[coords.length - 1].x},${baseY}`;
      engArea = `<polygon fill="url(#adjcEngGrad)" points="${areaPts}" />`;
      engPath = `<polyline fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="3 2" stroke-linecap="round" points="${linePts}" />`;
      engCircles = coords.map((p) => `
        <circle cx="${p.x}" cy="${p.y}" r="2.1" fill="#f59e0b">
          <title>${esc(p.c.title || '')} — Energy ${p.pct}%</title>
        </circle>
      `).join('');
    }

    let bpmPath = '';
    let bpmCircles = '';
    if (bpmPts.length >= 2) {
      const minBpm = Math.min(...bpmPts.map((p) => p.bpm)) - 6;
      const maxBpm = Math.max(...bpmPts.map((p) => p.bpm)) + 6;
      const span = Math.max(10, maxBpm - minBpm);
      const coords = bpmPts.map((p) => ({
        x: xOf(p.idx),
        y: Number((padTop + (1 - (p.bpm - minBpm) / span) * plotH).toFixed(1)),
        bpm: Math.round(p.bpm),
        now: p.c.now,
        c: p.c
      }));
      const linePts = coords.map((p) => `${p.x},${p.y}`).join(' ');
      bpmPath = `<polyline fill="none" stroke="var(--accent, #5ce1e6)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${linePts}" />`;
      bpmCircles = coords.map((p) => {
        const eVal = typeof core.computeTrackEnergy === 'function' ? core.computeTrackEnergy(p.c) : null;
        const tip = [
          p.c.artist ? `${p.c.artist} — ${p.c.title}` : p.c.title,
          `${p.bpm} BPM`,
          p.c.camelot || '',
          eVal !== null ? `Energy ${Math.round(eVal * 100)}%` : ''
        ].filter(Boolean).join(' · ');
        return `
          <circle cx="${p.x}" cy="${p.y}" r="${p.now ? 4 : 2.8}" fill="${p.now ? '#fbbf24' : 'var(--accent, #5ce1e6)'}" stroke="#091018" stroke-width="1">
            <title>${esc(tip)}</title>
          </circle>
        `;
      }).join('');
    }

    const midY = (padTop + plotH * 0.5).toFixed(1);
    return `
      <svg class="adjc-arc-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="adjcEngGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.32" />
            <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${midY}" x2="${vw - padX}" y2="${midY}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="2 3" />
        ${engArea}
        ${engPath}
        ${bpmPath}
        ${engCircles}
        ${bpmCircles}
      </svg>
    `;
  }

  function renderFactorBars(factors) {
    if (!factors || typeof factors !== 'object') return '';
    const entries = [
      ['Genre', factors.genre],
      ['Flow', factors.flow],
      ['Steer', factors.steering],
      ['Rotate', factors.diversity],
      ['Era', factors.era],
      ['Learn', factors.feedback]
    ].filter(([, v]) => Number.isFinite(Number(v)) && Math.abs(Number(v)) >= 0.05);
    if (!entries.length) return '';
    const maxAbs = Math.max(1.5, ...entries.map(([, v]) => Math.abs(Number(v))));
    return `
      <div class="adjc-factors">
        ${entries.map(([lbl, raw]) => {
          const val = Number(raw);
          const pct = Math.min(100, Math.round((Math.abs(val) / maxAbs) * 100));
          const sign = val > 0 ? '+' : '';
          return `
            <div class="adjc-factor">
              <div class="adjc-factor-head">
                <span>${esc(lbl)}</span>
                <span>${sign}${val.toFixed(1)}</span>
              </div>
              <div class="adjc-factor-track">
                <div class="adjc-factor-fill ${val >= 0 ? 'pos' : 'neg'}" style="width:${pct}%;"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function mountPanel(container) {
    injectStyles();
    let autoReroll = false;
    try { autoReroll = localStorage.getItem(AUTO_REROLL_KEY) === '1'; } catch { /* ignore */ }

    container.innerHTML = `
      <div class="adjc-wrap">
        <div class="adjc-head">
          <div>
            <div class="adjc-title"><span class="adjc-pulse" id="adjc-pulse"></span>Auto-DJ Cockpit</div>
            <div class="adjc-sub" id="adjc-status">Ready</div>
          </div>
          <div class="adjc-pills">
            <button class="adjc-btn" id="adjc-autoreroll-btn" title="Automatically reroll unlocked upcoming picks when you change steering">⚡ Auto</button>
            <button class="adjc-btn" id="adjc-reroll-btn" title="Drop unlocked Auto-DJ picks and re-sequence with current steering">↻ Reroll</button>
            <button class="adjc-btn" id="adjc-reset-btn" title="Reset steering &amp; clear banned artists">Reset</button>
          </div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Engine Mode</strong>
            <div class="adjc-pills" id="adjc-modes">
              <button class="adjc-btn" data-mode="off">Off</button>
              <button class="adjc-btn" data-mode="smart">Smart</button>
              <button class="adjc-btn" data-mode="discovery">Discovery</button>
              <button class="adjc-btn" data-mode="genre-any">Genre</button>
              <button class="adjc-btn" data-mode="random">Random</button>
            </div>
          </div>
          <div class="adjc-row">
            <span class="adjc-sub">Quick Vibes</span>
            <div class="adjc-pills" id="adjc-macros">
              ${VIBE_MACROS.map((m) => `<button class="adjc-btn macro" data-macro="${esc(m.id)}" title="${esc(m.title)}">${esc(m.label)}</button>`).join('')}
            </div>
          </div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Energy Arc</strong>
            <div class="adjc-pills" id="adjc-energy">
              <button class="adjc-btn" data-energy="neutral">Neutral</button>
              <button class="adjc-btn" data-energy="chill" title="Ease tempo &amp; acoustic energy down">Chill</button>
              <button class="adjc-btn" data-energy="lock" title="Lock tight BPM (±6%) &amp; Camelot key">Lock</button>
              <button class="adjc-btn" data-energy="ramp" title="Climb BPM &amp; harmonic energy (+2/+7 boost)">Ramp Up</button>
              <button class="adjc-btn" data-energy="heavy" title="Favor high acoustic energy &amp; driving BPM">Heavy</button>
              <button class="adjc-btn" data-energy="sludge" title="Low-ish BPM (55–108), heavy density/low-end &amp; minor keys">Sludge</button>
            </div>
          </div>
          <div class="adjc-row">
            <strong>Audiophile &amp; Discovery</strong>
            <div class="adjc-pills">
              <button class="adjc-btn" id="adjc-highdr" title="Boost tracks with DR ≥ 10, penalize brickwalled masters">High DR</button>
              <button class="adjc-btn" id="adjc-clean" title="Penalize tracks flagged with 16 kHz spectral cutoff">Clean Masters</button>
              <button class="adjc-btn" id="adjc-deep" title="Strong boost for unplayed &amp; low-play tracks">Deep Cuts</button>
              <button class="adjc-btn" id="adjc-era" title="Lock selections within ±4 years of current era">Era Lock</button>
            </div>
          </div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Live Feedback</strong>
            <div class="adjc-pills">
              <button class="adjc-btn warn" id="adjc-fb-fast" title="Switch Energy Arc to Chill &amp; reroll upcoming">Too Fast</button>
              <button class="adjc-btn warn" id="adjc-fb-heavy" title="Enable Chill + High DR &amp; reroll upcoming">Too Heavy</button>
              <button class="adjc-btn warn" id="adjc-fb-ban" title="Exclude current artist until unbanned">Ban Artist</button>
              <button class="adjc-btn ok" id="adjc-fb-exempt" title="Persistently exempt current artist from Clean Masters 16 kHz shelf penalty">Exempt Artist</button>
            </div>
          </div>
          <div class="adjc-pills" id="adjc-bans" style="display:none;"></div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Energy Arc &amp; Transition Queue</strong>
            <span class="adjc-sub" id="adjc-arc-meta"></span>
          </div>
          <div class="adjc-legend">
            <span><span class="adjc-swatch" style="background:var(--accent,#5ce1e6);"></span>BPM</span>
            <span><span class="adjc-swatch" style="background:#f59e0b;"></span>Acoustic Energy</span>
            <span id="adjc-now-energy" style="margin-left:auto;font-family:var(--font-mono,monospace);"></span>
          </div>
          <div id="adjc-arc-chart"></div>
          <div id="adjc-upcoming" style="display:flex;flex-direction:column;gap:2px;"></div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Why These Picks?</strong>
            <span class="adjc-sub" id="adjc-pick-meta"></span>
          </div>
          <div id="adjc-picks" style="display:flex;flex-direction:column;gap:5px;"></div>
        </div>

        <details class="adjc-details" id="adjc-exempt-details">
          <summary>
            <span>Clean Masters Exemptions</span>
            <span class="adjc-sub" id="adjc-exempt-meta">None</span>
          </summary>
          <div class="adjc-details-body">
            <div class="adjc-inline-form">
              <input type="text" class="adjc-input" id="adjc-exempt-input" placeholder="Add artist (e.g. Dragon's Forge)…" />
              <button class="adjc-btn" id="adjc-exempt-add-btn" title="Exempt this artist from Clean Masters 16 kHz shelf penalty">+ Exempt</button>
            </div>
            <div class="adjc-pills" id="adjc-exempts" style="display:none;"></div>
          </div>
        </details>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);

    const maybeAutoReroll = () => {
      if (!autoReroll) return;
      const api = window.OmniDeckAutoDJ;
      if (api && api.getState()?.mode !== 'off') {
        api.rerollUpcoming?.();
      }
    };

    function render() {
      const api = window.OmniDeckAutoDJ;
      const core = window.OmniDeckAutoDjCore || {};
      if (!api) {
        el('#adjc-status').textContent = 'Auto-DJ engine unavailable';
        return;
      }
      const st = api.getState();
      const s = st.steering;

      el('#adjc-pulse').classList.toggle('off', st.mode === 'off');
      el('#adjc-status').textContent = st.busy
        ? 'Sequencing beam-search arc…'
        : `Mode: ${String(st.mode).toUpperCase()} • Arc: ${s.energy.toUpperCase()}`;
      el('#adjc-reroll-btn').disabled = Boolean(st.busy) || st.mode === 'off';
      el('#adjc-autoreroll-btn').classList.toggle('on', autoReroll);

      container.querySelectorAll('[data-mode]').forEach((b) => {
        b.classList.toggle('on', b.dataset.mode === st.mode);
      });
      container.querySelectorAll('[data-energy]').forEach((b) => {
        b.classList.toggle('on', b.dataset.energy === s.energy);
      });
      el('#adjc-highdr').classList.toggle('on', s.highDr);
      el('#adjc-clean').classList.toggle('on', s.cleanOnly);
      el('#adjc-deep').classList.toggle('on', s.deepCuts);
      el('#adjc-era').classList.toggle('on', s.eraLock);

      const bansEl = el('#adjc-bans');
      if (s.bannedArtists.length) {
        bansEl.style.display = '';
        bansEl.innerHTML = s.bannedArtists.map((a) => `<span class="adjc-chip" data-unban="${esc(a)}">✕ ${esc(a)}</span>`).join('');
        bansEl.querySelectorAll('[data-unban]').forEach((c) => {
          c.addEventListener('click', () => api.unbanArtist(c.dataset.unban));
        });
      } else {
        bansEl.style.display = 'none';
        bansEl.innerHTML = '';
      }

      const curTrack = st.currentTrack;
      const curArtist = curTrack?.artist || '';
      const curAlbumArtist = curTrack?.albumArtist || '';
      const isCurExempt = Boolean(curArtist && api.isCleanExempt?.(curArtist, curAlbumArtist));
      const exemptBtn = el('#adjc-fb-exempt');
      if (exemptBtn) {
        exemptBtn.classList.toggle('on', isCurExempt);
        exemptBtn.disabled = !curArtist;
        exemptBtn.textContent = isCurExempt ? '✓ Exempt' : 'Exempt Artist';
      }

      const exemptList = Array.isArray(s.cleanExemptArtists) ? s.cleanExemptArtists : [];
      el('#adjc-exempt-meta').textContent = exemptList.length ? `${exemptList.length} saved` : 'None';
      const exemptsEl = el('#adjc-exempts');
      if (exemptList.length) {
        exemptsEl.style.display = '';
        exemptsEl.innerHTML = exemptList.map((a) => `<span class="adjc-chip exempt" data-unexempt="${esc(a)}" title="Click to remove exemption">✕ ${esc(a)}</span>`).join('');
        exemptsEl.querySelectorAll('[data-unexempt]').forEach((c) => {
          c.addEventListener('click', () => api.unexemptCleanArtist?.(c.dataset.unexempt));
        });
      } else {
        exemptsEl.style.display = 'none';
        exemptsEl.innerHTML = '';
      }

      const upcoming = typeof api.getUpcoming === 'function' ? api.getUpcoming(8) : [];
      const chain = [];
      if (curTrack) {
        chain.push({
          now: true,
          title: curTrack.title || 'Now Playing',
          artist: curTrack.artist || '',
          bpm: Number(curTrack.bpm || 0) || null,
          camelot: curTrack.camelot || null,
          lufs: curTrack.lufs ?? null,
          drScore: curTrack.drScore ?? curTrack.dr ?? null
        });
      }
      for (const u of upcoming.slice(0, 6)) {
        chain.push({
          now: false,
          title: u.title,
          artist: u.artist,
          bpm: Number(u.bpm || 0) || null,
          camelot: u.camelot || null,
          lufs: u.lufs ?? null,
          drScore: u.drScore ?? u.dr ?? null
        });
      }

      const nowEng = curTrack && typeof core.computeTrackEnergy === 'function'
        ? core.computeTrackEnergy(curTrack)
        : null;
      el('#adjc-now-energy').textContent = nowEng !== null ? `NOW ${Math.round(nowEng * 100)}%` : '';

      const lockCount = upcoming.filter((u) => u.locked).length;
      el('#adjc-arc-meta').textContent = upcoming.length
        ? `${upcoming.length} upcoming${lockCount ? ` · ${lockCount} locked` : ''}`
        : 'Queue empty';

      el('#adjc-arc-chart').innerHTML = buildDualArcSvg(chain, core);

      const upcomingEl = el('#adjc-upcoming');
      if (!upcoming.length) {
        upcomingEl.innerHTML = '<div class="adjc-sub">No upcoming tracks queued yet.</div>';
      } else {
        const rows = [];
        let prevNode = curTrack ? chain[0] : null;
        for (const u of upcoming) {
          const curNode = {
            bpm: Number(u.bpm || 0) || null,
            camelot: u.camelot || null,
            lufs: u.lufs ?? null,
            drScore: u.drScore ?? u.dr ?? null
          };
          if (prevNode) {
            const handoff = buildHandoffBadge(prevNode, curNode, s.energy, core);
            if (handoff) rows.push(handoff);
          }
          const badges = [];
          const uEng = typeof core.computeTrackEnergy === 'function' ? core.computeTrackEnergy(curNode) : null;
          const uDens = s.energy === 'sludge' && typeof core.computeTrackDensity === 'function'
            ? core.computeTrackDensity(curNode)
            : null;
          if (u.bpm) badges.push(`${Math.round(u.bpm)} BPM`);
          if (u.camelot) badges.push(u.camelot);
          if (uDens !== null) badges.push(`W:${Math.round(uDens * 100)}%`);
          else if (uEng !== null) badges.push(`E:${Math.round(uEng * 100)}%`);
          if (u.dr) badges.push(`DR${Math.round(Number(u.dr))}`);
          if (u.autoDj) badges.push('Auto-DJ');
          rows.push(`
            <div class="adjc-slot ${u.locked ? 'locked' : ''}">
              <div class="adjc-slot-meta">
                <div class="adjc-slot-title">${u.artist ? `${esc(u.artist)} — ` : ''}${esc(u.title)}</div>
                <div class="adjc-sub">${esc(badges.join(' · ') || u.autoDjReason || 'Queued')}</div>
              </div>
              <div class="adjc-slot-actions">
                ${u.autoDj ? `<button class="adjc-mini ${u.locked ? 'locked' : ''}" data-lock-idx="${u.index}" title="${u.locked ? 'Unlock so Reroll can replace this pick' : 'Lock this pick so Reroll keeps it'}">${u.locked ? '🔒' : '🔓'}</button>` : ''}
                ${u.autoDj ? `<button class="adjc-mini" data-swap-idx="${u.index}" title="Swap just this slot for a fresh Auto-DJ pick">⇄</button>` : ''}
              </div>
            </div>
          `);
          prevNode = curNode;
        }
        upcomingEl.innerHTML = rows.join('');
        upcomingEl.querySelectorAll('[data-lock-idx]').forEach((b) => {
          b.addEventListener('click', () => api.toggleLockTrack?.(Number(b.dataset.lockIdx)));
        });
        upcomingEl.querySelectorAll('[data-swap-idx]').forEach((b) => {
          b.addEventListener('click', async () => {
            b.disabled = true;
            b.textContent = '…';
            await api.swapUpcomingTrack?.(Number(b.dataset.swapIdx));
          });
        });
      }

      const picksEl = el('#adjc-picks');
      const dec = st.lastDecision;
      if (!dec || !Array.isArray(dec.picks) || !dec.picks.length) {
        el('#adjc-pick-meta').textContent = 'No Auto-DJ batch yet';
        picksEl.innerHTML = '<div class="adjc-sub">Click <strong>↻ Reroll</strong> or let Auto-DJ queue a batch to inspect factor bars.</div>';
      } else {
        el('#adjc-pick-meta').textContent = `${dec.picks.length} sequenced`;
        picksEl.innerHTML = dec.picks.map((p) => {
          const stats = [];
          const pEng = typeof core.computeTrackEnergy === 'function' ? core.computeTrackEnergy(p) : null;
          if (p.bpm) stats.push(`${Math.round(p.bpm)} BPM`);
          if (p.camelot) stats.push(p.camelot);
          if (pEng !== null) stats.push(`Energy ${Math.round(pEng * 100)}%`);
          if (p.dr) stats.push(`DR${p.dr}`);
          if (p.lufs !== null && Number.isFinite(Number(p.lufs))) stats.push(`${Number(p.lufs).toFixed(1)} LUFS`);
          return `
            <div class="adjc-pick">
              <div class="adjc-pick-top">
                <span>${p.artist ? `${esc(p.artist)} — ` : ''}${esc(p.title || 'Unknown')}</span>
                <span style="opacity:0.75;font-family:var(--font-mono,monospace);">${esc(p.score)}</span>
              </div>
              <div class="adjc-sub">${esc(p.reason)}</div>
              ${stats.length ? `<div class="adjc-badges">${stats.map((x) => `<span>[${esc(x)}]</span>`).join('')}</div>` : ''}
              ${renderFactorBars(p.factors)}
            </div>
          `;
        }).join('');
      }
    }

    el('#adjc-autoreroll-btn').addEventListener('click', () => {
      autoReroll = !autoReroll;
      try { localStorage.setItem(AUTO_REROLL_KEY, autoReroll ? '1' : '0'); } catch { /* ignore */ }
      render();
    });

    container.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => window.OmniDeckAutoDJ?.setMode(b.dataset.mode));
    });
    container.querySelectorAll('[data-macro]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = VIBE_MACROS.find((x) => x.id === b.dataset.macro);
        if (!m || !window.OmniDeckAutoDJ) return;
        window.OmniDeckAutoDJ.setMode(m.mode);
        window.OmniDeckAutoDJ.setSteering(m.steering);
        window.OmniDeckAutoDJ.rerollUpcoming?.();
      });
    });
    container.querySelectorAll('[data-energy]').forEach((b) => {
      b.addEventListener('click', () => {
        window.OmniDeckAutoDJ?.setSteering({ energy: b.dataset.energy });
        maybeAutoReroll();
      });
    });
    el('#adjc-highdr').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.highDr;
      window.OmniDeckAutoDJ?.setSteering({ highDr: !cur });
      maybeAutoReroll();
    });
    el('#adjc-clean').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.cleanOnly;
      window.OmniDeckAutoDJ?.setSteering({ cleanOnly: !cur });
      maybeAutoReroll();
    });
    el('#adjc-deep').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.deepCuts;
      window.OmniDeckAutoDJ?.setSteering({ deepCuts: !cur });
      maybeAutoReroll();
    });
    el('#adjc-era').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.eraLock;
      window.OmniDeckAutoDJ?.setSteering({ eraLock: !cur });
      maybeAutoReroll();
    });
    el('#adjc-reroll-btn').addEventListener('click', () => window.OmniDeckAutoDJ?.rerollUpcoming());
    el('#adjc-reset-btn').addEventListener('click', () => window.OmniDeckAutoDJ?.resetSteering());

    el('#adjc-fb-fast').addEventListener('click', () => {
      window.OmniDeckAutoDJ?.setSteering({ energy: 'chill' });
      window.OmniDeckAutoDJ?.rerollUpcoming();
    });
    el('#adjc-fb-heavy').addEventListener('click', () => {
      window.OmniDeckAutoDJ?.setSteering({ energy: 'chill', highDr: true });
      window.OmniDeckAutoDJ?.rerollUpcoming();
    });
    el('#adjc-fb-ban').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.currentTrack;
      if (cur?.artist) {
        window.OmniDeckAutoDJ?.banArtist(cur.artist);
        window.OmniDeckAutoDJ?.rerollUpcoming();
      }
    });
    el('#adjc-fb-exempt').addEventListener('click', () => {
      const api = window.OmniDeckAutoDJ;
      const cur = api?.getState()?.currentTrack;
      if (!api || !cur?.artist) return;
      if (api.isCleanExempt?.(cur.artist, cur.albumArtist)) {
        api.unexemptCleanArtist?.(cur.artist);
        if (cur.albumArtist) api.unexemptCleanArtist?.(cur.albumArtist);
      } else {
        api.exemptCleanArtist?.(cur.artist);
      }
    });

    const addManualExempt = () => {
      const input = el('#adjc-exempt-input');
      const val = input?.value?.trim() || '';
      if (!val) return;
      window.OmniDeckAutoDJ?.exemptCleanArtist?.(val, { usePrimary: false });
      input.value = '';
    };
    el('#adjc-exempt-add-btn').addEventListener('click', addManualExempt);
    el('#adjc-exempt-input').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        addManualExempt();
      }
    });

    const onUpdate = () => render();
    window.addEventListener('omnideck:autodj-updated', onUpdate);
    render();

    container.__adjcCleanup = () => {
      window.removeEventListener('omnideck:autodj-updated', onUpdate);
    };
  }

  function unmountPanel(container) {
    if (container && typeof container.__adjcCleanup === 'function') {
      container.__adjcCleanup();
      delete container.__adjcCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({
    id: PANEL_ID,
    label: 'Auto-DJ',
    pref: 'compact',
    mount: mountPanel,
    unmount: unmountPanel
  });
})();
