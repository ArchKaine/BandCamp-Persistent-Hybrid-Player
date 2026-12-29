/* ============================================================================
 * OmniDeck Studio Plugin — Auto-DJ Cockpit
 * Consumer of window.OmniDeckAutoDJ & window.OmniDeckPanels.registerPanel()
 * ============================================================================ */
(() => {
  'use strict';

  const PANEL_ID = 'auto-dj-cockpit';

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectStyles() {
    if (document.getElementById('adjc-styles')) return;
    const style = document.createElement('style');
    style.id = 'adjc-styles';
    style.textContent = `
      .adjc-wrap { padding: 10px 12px; display: flex; flex-direction: column; gap: 9px; font-size: 12px; color: var(--text, #e8ecf5); height: 100%; box-sizing: border-box; overflow: auto; }
      .adjc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .adjc-title { font-weight: 700; font-size: 13px; }
      .adjc-sub { color: var(--text-muted, #939cad); font-size: 11px; }
      .adjc-card { background: var(--bg-elevated, rgba(255,255,255,0.04)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 8px 10px; display: flex; flex-direction: column; gap: 7px; }
      .adjc-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .adjc-pills { display: flex; gap: 5px; flex-wrap: wrap; }
      .adjc-btn { background: var(--bg-panel, rgba(255,255,255,0.07)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: var(--radius-sm, 6px); padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
      .adjc-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.13)); }
      .adjc-btn.on { background: var(--accent, #5ce1e6); color: var(--accent-fg, #091018); border-color: var(--accent-border, transparent); }
      .adjc-btn.warn:hover { background: var(--danger-tint, rgba(255,95,109,0.28)); border-color: var(--danger, rgba(255,95,109,0.5)); }
      .adjc-btn.ok.on { background: rgba(34,197,94,0.2); color: var(--ok, #22c55e); border-color: rgba(34,197,94,0.55); }
      .adjc-pick { padding: 6px 8px; border-radius: var(--radius-sm, 6px); background: var(--bg-inset, rgba(0,0,0,0.2)); border: 1px solid var(--border, rgba(255,255,255,0.08)); display: flex; flex-direction: column; gap: 3px; }
      .adjc-pick-top { display: flex; justify-content: space-between; gap: 8px; font-weight: 600; font-size: 11.5px; }
      .adjc-badges { display: flex; gap: 5px; flex-wrap: wrap; font-size: 10px; color: var(--text-muted, #939cad); font-family: var(--font-mono, monospace); }
      .adjc-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--danger-tint, rgba(255,95,109,0.16)); border: 1px solid var(--danger, rgba(255,95,109,0.45)); color: var(--text, inherit); border-radius: 999px; padding: 2px 7px; font-size: 10.5px; cursor: pointer; }
      .adjc-chip.exempt { background: rgba(34,197,94,0.16); border-color: rgba(34,197,94,0.48); color: var(--text, inherit); }
      .adjc-inline-form { display: flex; gap: 5px; align-items: center; }
      .adjc-input { flex: 1; min-width: 110px; background: var(--bg-inset, rgba(0,0,0,0.25)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.16)); border-radius: var(--radius-sm, 6px); padding: 4px 7px; font-size: 11px; outline: none; }
      .adjc-input:focus { border-color: var(--accent, #5ce1e6); }
      .adjc-arc-svg { width: 100%; height: 42px; display: block; border-radius: var(--radius-sm, 6px); background: var(--bg-inset, rgba(0,0,0,0.22)); }
      .adjc-flow { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; font-size: 10px; font-family: var(--font-mono, monospace); }
      .adjc-flow-node { padding: 2px 6px; border-radius: 4px; background: var(--bg-inset, rgba(255,255,255,0.06)); border: 1px solid var(--border, rgba(255,255,255,0.1)); max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .adjc-flow-node.now { border-color: var(--accent-border, var(--accent, #5ce1e6)); color: var(--accent, #5ce1e6); font-weight: 700; }
      .adjc-flow-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
      .adjc-flow-dot.good { background: var(--ok, #4ade80); }
      .adjc-flow-dot.mid { background: #eab308; }
      .adjc-flow-dot.bad { background: var(--danger, #f87171); }
      .adjc-flow-dot.unk { background: var(--text-dim, rgba(128,128,128,0.45)); }
      .adjc-slot { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 7px; border-radius: var(--radius-sm, 6px); background: var(--bg-inset, rgba(255,255,255,0.03)); border: 1px solid var(--border, rgba(255,255,255,0.06)); }
      .adjc-slot.locked { border-color: var(--accent-border, rgba(92,225,230,0.45)); background: var(--accent-tint, rgba(92,225,230,0.08)); }
      .adjc-slot-meta { min-width: 0; flex: 1; }
      .adjc-slot-title { font-weight: 600; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .adjc-slot-actions { display: flex; gap: 4px; flex-shrink: 0; }
      .adjc-mini { background: var(--bg-panel, rgba(255,255,255,0.07)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: 5px; padding: 2px 6px; font-size: 10.5px; cursor: pointer; }
      .adjc-mini:hover { background: var(--bg-hover, rgba(255,255,255,0.16)); }
      .adjc-mini.locked { background: var(--accent, #5ce1e6); border-color: var(--accent-border, transparent); color: var(--accent-fg, #091018); }
    `;
    document.head.appendChild(style);
  }

  function mountPanel(container) {
    injectStyles();
    container.innerHTML = `
      <div class="adjc-wrap">
        <div class="adjc-head">
          <div>
            <div class="adjc-title">Auto-DJ Cockpit</div>
            <div class="adjc-sub" id="adjc-status">Ready</div>
          </div>
          <div class="adjc-pills">
            <button class="adjc-btn" id="adjc-reroll-btn" title="Drop unplayed Auto-DJ picks and re-queue with current steering">↻ Reroll</button>
            <button class="adjc-btn" id="adjc-reset-btn" title="Reset steering &amp; clear session bans">Reset</button>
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
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Energy Arc</strong>
            <div class="adjc-pills" id="adjc-energy">
              <button class="adjc-btn" data-energy="neutral">Neutral</button>
              <button class="adjc-btn" data-energy="chill" title="Ease tempo down &amp; favor dynamic tracks">Chill</button>
              <button class="adjc-btn" data-energy="lock" title="Lock tight BPM (±6%) &amp; Camelot key">Lock</button>
              <button class="adjc-btn" data-energy="ramp" title="Gradually climb BPM (+2–15%)">Ramp Up</button>
              <button class="adjc-btn" data-energy="heavy" title="Favor higher energy &amp; faster BPM">Heavy</button>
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
            <strong>Current Track Feedback</strong>
            <div class="adjc-pills">
              <button class="adjc-btn warn" id="adjc-fb-fast" title="Switch Energy Arc to Chill &amp; reroll upcoming">Too Fast</button>
              <button class="adjc-btn warn" id="adjc-fb-heavy" title="Enable Chill + High DR &amp; reroll upcoming">Too Heavy</button>
              <button class="adjc-btn warn" id="adjc-fb-ban" title="Exclude current artist for the rest of this session">Ban Artist</button>
              <button class="adjc-btn ok" id="adjc-fb-exempt" title="Persistently exempt current artist from Clean Masters 16 kHz shelf penalty">Exempt Artist</button>
            </div>
          </div>
          <div class="adjc-pills" id="adjc-bans" style="display:none;"></div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Clean Masters Exemptions</strong>
            <span class="adjc-sub" id="adjc-exempt-meta">Saved</span>
          </div>
          <div class="adjc-inline-form">
            <input type="text" class="adjc-input" id="adjc-exempt-input" placeholder="Add artist (e.g. Dragon's Forge)…" />
            <button class="adjc-btn" id="adjc-exempt-add-btn" title="Exempt this artist from Clean Masters 16 kHz shelf penalty">+ Exempt</button>
          </div>
          <div class="adjc-pills" id="adjc-exempts" style="display:none;"></div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Energy Arc &amp; Upcoming Queue</strong>
            <span class="adjc-sub" id="adjc-arc-meta"></span>
          </div>
          <div id="adjc-arc-chart"></div>
          <div class="adjc-flow" id="adjc-flow"></div>
          <div id="adjc-upcoming" style="display:flex;flex-direction:column;gap:4px;"></div>
        </div>

        <div class="adjc-card">
          <div class="adjc-row">
            <strong>Why These Picks?</strong>
            <span class="adjc-sub" id="adjc-pick-meta"></span>
          </div>
          <div id="adjc-picks" style="display:flex;flex-direction:column;gap:5px;"></div>
        </div>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);

    function render() {
      const api = window.OmniDeckAutoDJ;
      if (!api) {
        el('#adjc-status').textContent = 'Auto-DJ engine unavailable';
        return;
      }
      const st = api.getState();
      const s = st.steering;
      el('#adjc-status').textContent = `Mode: ${String(st.mode).toUpperCase()} • Energy: ${s.energy.toUpperCase()}`;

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
        exemptBtn.title = curArtist
          ? (isCurExempt
              ? `Remove "${curArtist}" from Clean Masters exemptions`
              : `Persistently exempt "${curArtist}" from Clean Masters 16 kHz shelf penalty`)
          : 'No active track artist';
      }

      const exemptList = Array.isArray(s.cleanExemptArtists) ? s.cleanExemptArtists : [];
      const exemptMeta = el('#adjc-exempt-meta');
      if (exemptMeta) {
        exemptMeta.textContent = exemptList.length ? `${exemptList.length} saved` : 'None';
      }
      const exemptsEl = el('#adjc-exempts');
      if (exemptsEl) {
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
      }

      // Energy Arc BPM Sparkline + Camelot Transition Strip + Per-Slot Lock/Swap
      const upcoming = typeof api.getUpcoming === 'function' ? api.getUpcoming(8) : [];
      const arcChartEl = el('#adjc-arc-chart');
      const flowEl = el('#adjc-flow');
      const upcomingEl = el('#adjc-upcoming');
      const arcMetaEl = el('#adjc-arc-meta');
      const core = window.OmniDeckAutoDjCore || {};

      const chain = [];
      if (curTrack) {
        chain.push({
          now: true,
          title: curTrack.title || 'Now Playing',
          artist: curTrack.artist || '',
          bpm: Number(curTrack.bpm || 0) || null,
          camelot: curTrack.camelot || null
        });
      }
      for (const u of upcoming.slice(0, 6)) {
        chain.push({
          now: false,
          title: u.title,
          artist: u.artist,
          bpm: Number(u.bpm || 0) || null,
          camelot: u.camelot || null
        });
      }

      if (arcMetaEl) {
        const lockCount = upcoming.filter((u) => u.locked).length;
        arcMetaEl.textContent = upcoming.length
          ? `${upcoming.length} upcoming${lockCount ? ` · ${lockCount} locked` : ''}`
          : 'Queue empty';
      }

      if (arcChartEl) {
        const bpmPoints = chain.map((c, idx) => ({ idx, bpm: c.bpm })).filter((p) => p.bpm && p.bpm > 0);
        if (bpmPoints.length >= 2) {
          const minBpm = Math.min(...bpmPoints.map((p) => p.bpm)) - 6;
          const maxBpm = Math.max(...bpmPoints.map((p) => p.bpm)) + 6;
          const span = Math.max(10, maxBpm - minBpm);
          const vw = 260;
          const vh = 42;
          const coords = bpmPoints.map((p) => {
            const x = 14 + (p.idx / Math.max(1, chain.length - 1)) * (vw - 28);
            const y = (vh - 10) - ((p.bpm - minBpm) / span) * (vh - 20);
            return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), bpm: Math.round(p.bpm), now: p.idx === 0 && Boolean(curTrack) };
          });
          const pts = coords.map((c) => `${c.x},${c.y}`).join(' ');
          arcChartEl.innerHTML = `
            <svg class="adjc-arc-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none">
              <polyline fill="none" stroke="var(--accent, #5ce1e6)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
              ${coords.map((c) => `
                <circle cx="${c.x}" cy="${c.y}" r="${c.now ? 3.5 : 2.6}" fill="${c.now ? '#fbbf24' : 'var(--accent, #5ce1e6)'}">
                  <title>${c.bpm} BPM</title>
                </circle>
              `).join('')}
            </svg>
          `;
        } else {
          arcChartEl.innerHTML = '';
        }
      }

      if (flowEl) {
        if (chain.length) {
          const parts = [];
          chain.forEach((node, i) => {
            const lbl = `${node.bpm ? Math.round(node.bpm) : '—'}${node.camelot ? ' ' + node.camelot : ''}`;
            parts.push(`<span class="adjc-flow-node ${node.now ? 'now' : ''}" title="${esc(node.artist ? `${node.artist} — ${node.title}` : node.title)}">${esc(lbl)}</span>`);
            if (i < chain.length - 1) {
              const next = chain[i + 1];
              let cls = 'unk';
              let tip = 'Harmonic flow: unscanned';
              if (node.camelot && next.camelot && typeof core.camelotCompat === 'function') {
                const sc = core.camelotCompat(node.camelot, next.camelot);
                if (sc >= 0.8) { cls = 'good'; tip = `Harmonic match: ${node.camelot} → ${next.camelot}`; }
                else if (sc >= 0) { cls = 'mid'; tip = `Adjacent key: ${node.camelot} → ${next.camelot}`; }
                else { cls = 'bad'; tip = `Key clash: ${node.camelot} → ${next.camelot}`; }
              }
              parts.push(`<span class="adjc-flow-dot ${cls}" title="${esc(tip)}"></span>`);
            }
          });
          flowEl.innerHTML = parts.join('');
        } else {
          flowEl.innerHTML = '';
        }
      }

      if (upcomingEl) {
        if (!upcoming.length) {
          upcomingEl.innerHTML = '<div class="adjc-sub">No upcoming tracks queued yet.</div>';
        } else {
          upcomingEl.innerHTML = upcoming.map((u) => {
            const badges = [];
            if (u.bpm) badges.push(`${Math.round(u.bpm)} BPM`);
            if (u.camelot) badges.push(u.camelot);
            if (u.dr) badges.push(`DR${Math.round(Number(u.dr))}`);
            if (u.autoDj) badges.push('Auto-DJ');
            return `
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
            `;
          }).join('');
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
      }

      const picksEl = el('#adjc-picks');
      const dec = st.lastDecision;
      if (!dec || !Array.isArray(dec.picks) || !dec.picks.length) {
        el('#adjc-pick-meta').textContent = 'No Auto-DJ batch yet';
        picksEl.innerHTML = '<div class="adjc-sub">Click <strong>↻ Reroll</strong> or let Auto-DJ queue a batch to inspect scoring factors.</div>';
      } else {
        el('#adjc-pick-meta').textContent = `${dec.picks.length} queued`;
        picksEl.innerHTML = dec.picks.map((p) => {
          const stats = [];
          if (p.bpm) stats.push(`${Math.round(p.bpm)} BPM`);
          if (p.camelot) stats.push(p.camelot);
          if (p.dr) stats.push(`DR${p.dr}`);
          if (p.lufs !== null && Number.isFinite(Number(p.lufs))) stats.push(`${Number(p.lufs).toFixed(1)} LUFS`);
          return `
            <div class="adjc-pick">
              <div class="adjc-pick-top">
                <span>${p.artist ? `${esc(p.artist)} — ` : ''}${esc(p.title || 'Unknown')}</span>
                <span style="opacity:0.7;font-family:monospace;">${esc(p.score)}</span>
              </div>
              <div class="adjc-sub">${esc(p.reason)}</div>
              ${stats.length ? `<div class="adjc-badges">${stats.map((x) => `<span>[${esc(x)}]</span>`).join('')}</div>` : ''}
            </div>
          `;
        }).join('');
      }
    }

    container.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => window.OmniDeckAutoDJ?.setMode(b.dataset.mode));
    });
    container.querySelectorAll('[data-energy]').forEach((b) => {
      b.addEventListener('click', () => window.OmniDeckAutoDJ?.setSteering({ energy: b.dataset.energy }));
    });
    el('#adjc-highdr').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.highDr;
      window.OmniDeckAutoDJ?.setSteering({ highDr: !cur });
    });
    el('#adjc-clean').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.cleanOnly;
      window.OmniDeckAutoDJ?.setSteering({ cleanOnly: !cur });
    });
    el('#adjc-deep').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.deepCuts;
      window.OmniDeckAutoDJ?.setSteering({ deepCuts: !cur });
    });
    el('#adjc-era').addEventListener('click', () => {
      const cur = window.OmniDeckAutoDJ?.getState()?.steering?.eraLock;
      window.OmniDeckAutoDJ?.setSteering({ eraLock: !cur });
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
