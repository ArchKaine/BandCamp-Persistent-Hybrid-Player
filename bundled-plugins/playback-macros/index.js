(() => {
  'use strict';

  if (typeof window.__odPlaybackMacrosReset === 'function') {
    try { window.__odPlaybackMacrosReset(); } catch {}
  }

  function getAudio() { return window.OmniDeckDSP?.getAudio?.() || document.querySelector('audio'); }
  function getVolSlider() { return document.getElementById('vol') || document.getElementById('shade-vol'); }
  function getHostStopBtn() { return document.getElementById('dsp-stop-after-btn'); }

  function getCurrentVol() {
    const sl = getVolSlider();
    return sl ? Number(sl.value) : (getAudio()?.volume ?? 0.85);
  }

  function setDeckVolume(v) {
    const clamped = Math.max(0, Math.min(1, v));
    const sl = getVolSlider();
    if (sl) {
      sl.value = String(clamped);
      sl.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      const a = getAudio();
      if (a) a.volume = clamped;
    }
  }

  function pauseDeckCleanly() {
    const a = getAudio();
    if (!a || a.paused) return;
    const playBtn = document.getElementById('play-btn');
    if (playBtn) {
      playBtn.click();
      if (!a.paused) {
        try { a.pause(); } catch {}
      }
    } else {
      try { a.pause(); } catch {}
    }
  }

  // Persistent module-level sleep timer state so closing/switching panels preserves active countdowns
  let sleepEndAt = 0;
  let sleepFadeMs = 30000;
  let origVol = null;
  let sleepTimerId = 0;
  let statusMessage = 'No active timer.';
  let restoreTimerId = 0;
  const uiListeners = new Set();

  function notifyUi() {
    for (const fn of uiListeners) {
      try { fn(); } catch {}
    }
  }

  function ensureSleepTick() {
    if (sleepTimerId) return;
    sleepTimerId = setInterval(() => {
      if (sleepEndAt <= 0) {
        clearInterval(sleepTimerId);
        sleepTimerId = 0;
        return;
      }
      const remMs = sleepEndAt - Date.now();
      if (remMs <= 0) {
        pauseDeckCleanly();
        const saved = origVol;
        sleepEndAt = 0;
        origVol = null;
        clearInterval(sleepTimerId);
        sleepTimerId = 0;
        statusMessage = 'Sleep timer finished — playback paused.';
        if (saved !== null) {
          clearTimeout(restoreTimerId);
          restoreTimerId = setTimeout(() => {
            restoreTimerId = 0;
            setDeckVolume(saved);
          }, 400);
        }
        notifyUi();
      } else {
        const secs = Math.ceil(remMs / 1000);
        const m = Math.floor(secs / 60);
        const s = String(secs % 60).padStart(2, '0');
        const fading = remMs <= sleepFadeMs;
        statusMessage = `Sleeping in ${m}:${s}${fading ? ' (fading…)' : ''}`;
        if (fading && origVol !== null && sleepFadeMs > 0) {
          setDeckVolume(origVol * (remMs / sleepFadeMs));
        }
        notifyUi();
      }
    }, 250);
  }

  function armSleep(durationMs, fadeMs = 30000, label = '') {
    clearTimeout(restoreTimerId);
    restoreTimerId = 0;
    if (origVol === null) origVol = getCurrentVol();
    sleepFadeMs = Math.max(1000, Math.min(fadeMs, durationMs));
    sleepEndAt = Date.now() + durationMs;
    const totalSecs = Math.ceil(durationMs / 1000);
    const m = Math.floor(totalSecs / 60);
    const s = String(totalSecs % 60).padStart(2, '0');
    statusMessage = label || `Sleep timer armed: ${m}:${s} remaining`;
    ensureSleepTick();
    notifyUi();
  }

  function clearSleep(restoreVol) {
    if (sleepTimerId) { clearInterval(sleepTimerId); sleepTimerId = 0; }
    clearTimeout(restoreTimerId);
    restoreTimerId = 0;
    const saved = origVol;
    const wasActive = sleepEndAt > 0;
    sleepEndAt = 0;
    origVol = null;
    statusMessage = 'No active timer.';
    if (restoreVol && wasActive && saved !== null) setDeckVolume(saved);
    notifyUi();
  }

  window.__odPlaybackMacrosReset = () => {
    clearSleep(true);
    uiListeners.clear();
  };

  function mount(container) {
    container.innerHTML = `
      <div class="pm-root">
        <div class="pm-row">
          <button class="pm-btn" id="pm-stop-after">⏹ Stop After Current Track: OFF</button>
        </div>
        <div class="pm-sec">Sleep Timer (30s smooth fade-out)</div>
        <div class="pm-row">
          <button class="pm-btn" data-min="5">5m</button>
          <button class="pm-btn" data-min="15">15m</button>
          <button class="pm-btn" data-min="30">30m</button>
          <button class="pm-btn" data-min="45">45m</button>
          <button class="pm-btn" data-min="60">60m</button>
          <button class="pm-btn" id="pm-fade-now" title="Smoothly fade out over 5 seconds and pause">Fade &amp; Pause (5s)</button>
          <button class="pm-btn" id="pm-cancel" disabled>Cancel</button>
        </div>
        <div class="pm-status" id="pm-status">No active timer.</div>
      </div>
    `;

    const stopBtn = container.querySelector('#pm-stop-after');
    const fadeNowBtn = container.querySelector('#pm-fade-now');
    const cancelBtn = container.querySelector('#pm-cancel');
    const statusEl = container.querySelector('#pm-status');

    let fallbackStopAfter = false;
    let fallbackTimerId = 0;
    let lastSrc = '';

    function isHostStopActive() {
      const hostBtn = getHostStopBtn();
      return hostBtn ? hostBtn.classList.contains('active') : fallbackStopAfter;
    }

    function updateStopUi() {
      const on = isHostStopActive();
      stopBtn.textContent = `⏹ Stop After Current Track: ${on ? 'ON' : 'OFF'}`;
      stopBtn.classList.toggle('active', on);
    }

    function syncUi() {
      if (!container.isConnected) return;
      updateStopUi();
      cancelBtn.disabled = sleepEndAt <= 0;
      statusEl.textContent = statusMessage;
    }

    stopBtn.addEventListener('click', () => {
      const hostBtn = getHostStopBtn();
      if (hostBtn) {
        hostBtn.click();
        updateStopUi();
      } else {
        fallbackStopAfter = !fallbackStopAfter;
        const a = getAudio();
        lastSrc = a?.currentSrc || a?.src || '';
        updateStopUi();
        if (fallbackStopAfter && !fallbackTimerId) {
          fallbackTimerId = setInterval(() => {
            if (!fallbackStopAfter) {
              clearInterval(fallbackTimerId);
              fallbackTimerId = 0;
              return;
            }
            const aud = getAudio();
            if (!aud) return;
            const curSrc = aud.currentSrc || aud.src || '';
            if ((lastSrc && curSrc && curSrc !== lastSrc) || aud.ended) {
              pauseDeckCleanly();
              fallbackStopAfter = false;
              clearInterval(fallbackTimerId);
              fallbackTimerId = 0;
              statusMessage = 'Stopped at track boundary.';
              syncUi();
            }
            lastSrc = curSrc;
          }, 350);
        }
      }
    });

    container.querySelectorAll('[data-min]').forEach((b) => {
      b.addEventListener('click', () => {
        const mins = Number(b.dataset.min);
        armSleep(mins * 60 * 1000, 30000, `Sleep timer armed: ${mins}:00 remaining`);
      });
    });

    fadeNowBtn.addEventListener('click', () => {
      armSleep(5000, 5000, 'Fading out (5s)…');
    });

    cancelBtn.addEventListener('click', () => clearSleep(true));

    const hostStopBtn = getHostStopBtn();
    let stopMo = null;
    if (hostStopBtn && typeof MutationObserver === 'function') {
      stopMo = new MutationObserver(() => updateStopUi());
      stopMo.observe(hostStopBtn, { attributes: true, attributeFilter: ['class'] });
    }

    uiListeners.add(syncUi);
    syncUi();

    container.__pmStop = () => {
      uiListeners.delete(syncUi);
      if (stopMo) { try { stopMo.disconnect(); } catch {} stopMo = null; }
      if (fallbackTimerId) { clearInterval(fallbackTimerId); fallbackTimerId = 0; }
    };
  }

  function unmount(container) {
    if (container && typeof container.__pmStop === 'function') {
      container.__pmStop();
      delete container.__pmStop;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'playback-macros', label: 'Macros & Sleep', pref: 'compact', mount, unmount });
})();
