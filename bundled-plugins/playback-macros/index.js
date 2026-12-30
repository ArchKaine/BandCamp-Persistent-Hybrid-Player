(() => {
  'use strict';

  function getAudio() { return window.OmniDeckDSP?.getAudio?.() || document.querySelector('audio'); }
  function getVolSlider() { return document.getElementById('vol') || document.getElementById('shade-vol'); }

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

  function mount(container) {
    container.innerHTML = `
      <div class="pm-root">
        <div class="pm-row">
          <button class="pm-btn" id="pm-stop-after">⏹ Stop After Current Track: OFF</button>
        </div>
        <div class="pm-sec">Sleep Timer (30s smooth fade-out)</div>
        <div class="pm-row">
          <button class="pm-btn" data-min="15">15m</button>
          <button class="pm-btn" data-min="30">30m</button>
          <button class="pm-btn" data-min="45">45m</button>
          <button class="pm-btn" data-min="60">60m</button>
          <button class="pm-btn" id="pm-cancel" disabled>Cancel</button>
        </div>
        <div class="pm-status" id="pm-status">No active timer.</div>
      </div>
    `;

    const stopBtn = container.querySelector('#pm-stop-after');
    const cancelBtn = container.querySelector('#pm-cancel');
    const statusEl = container.querySelector('#pm-status');

    let stopAfter = false;
    let sleepEndAt = 0;
    let origVol = null;
    let timerId = 0;
    let lastSrc = '';

    function updateStopUi() {
      stopBtn.textContent = `⏹ Stop After Current Track: ${stopAfter ? 'ON' : 'OFF'}`;
      stopBtn.classList.toggle('active', stopAfter);
    }

    stopBtn.addEventListener('click', () => {
      stopAfter = !stopAfter;
      const a = getAudio();
      lastSrc = a?.currentSrc || a?.src || '';
      updateStopUi();
    });

    function clearSleep(restoreVol) {
      sleepEndAt = 0;
      cancelBtn.disabled = true;
      statusEl.textContent = 'No active timer.';
      if (restoreVol && origVol !== null) setDeckVolume(origVol);
      origVol = null;
    }

    container.querySelectorAll('[data-min]').forEach((b) => {
      b.addEventListener('click', () => {
        const mins = Number(b.dataset.min);
        const sl = getVolSlider();
        origVol = sl ? Number(sl.value) : (getAudio()?.volume ?? 0.85);
        sleepEndAt = Date.now() + mins * 60 * 1000;
        cancelBtn.disabled = false;
        statusEl.textContent = `Sleep timer armed: ${mins}:00 remaining`;
      });
    });

    cancelBtn.addEventListener('click', () => clearSleep(true));

    timerId = setInterval(() => {
      const a = getAudio();
      if (stopAfter && a) {
        const curSrc = a.currentSrc || a.src || '';
        if (lastSrc && curSrc && curSrc !== lastSrc) {
          a.pause();
          stopAfter = false;
          updateStopUi();
          statusEl.textContent = 'Stopped at track boundary.';
        } else if (a.ended) {
          a.pause();
          stopAfter = false;
          updateStopUi();
        }
        lastSrc = curSrc;
      }

      if (sleepEndAt > 0) {
        const remMs = sleepEndAt - Date.now();
        if (remMs <= 0) {
          if (a) a.pause();
          const saved = origVol;
          clearSleep(false);
          if (saved !== null) setTimeout(() => setDeckVolume(saved), 400);
          statusEl.textContent = 'Sleep timer finished — playback paused.';
        } else {
          const secs = Math.ceil(remMs / 1000);
          const m = Math.floor(secs / 60);
          const s = String(secs % 60).padStart(2, '0');
          statusEl.textContent = `Sleeping in ${m}:${s}${secs <= 30 ? ' (fading…)' : ''}`;
          if (remMs <= 30000 && origVol !== null) {
            setDeckVolume(origVol * (remMs / 30000));
          }
        }
      }
    }, 350);

    container.__pmStop = () => clearInterval(timerId);
  }

  function unmount(container) {
    if (typeof container.__pmStop === 'function') container.__pmStop();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'playback-macros', label: 'Macros & Sleep', pref: 'compact', mount, unmount });
})();
