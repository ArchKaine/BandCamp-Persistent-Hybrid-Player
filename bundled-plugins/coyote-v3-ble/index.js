(() => {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  const hex2 = (n) => clamp(n, 0, 255).toString(16).padStart(2, '0').toUpperCase();

  function findAnalysers() {
    const dsp = window.OmniDeckDSP;
    if (dsp?.getAnalysers) {
      const a = dsp.getAnalysers();
      if (a?.left || a?.right) return { L: a.left || a.right, R: a.right || a.left };
    }
    if (dsp?.getAnalyser) {
      const a = dsp.getAnalyser();
      if (a) return { L: a, R: a };
    }
    if (window.__deckAnalyser) return { L: window.__deckAnalyser, R: window.__deckAnalyser };
    return null;
  }

  function sampleRms(analyser, buf) {
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length) * 2.2;
  }

  // Apply boost gain + optional soft-knee brickwall limiter
  function applyBoostLimiter(rawRms, boostGain, limiterOn, ceilingNorm) {
    const boosted = Math.max(0, rawRms * boostGain);
    if (!limiterOn) {
      return { value: Math.min(1, boosted), limiting: false };
    }
    const ceil = Math.max(0.15, Math.min(1, ceilingNorm));
    const knee = ceil * 0.8;
    if (boosted <= knee) {
      return { value: boosted, limiting: false };
    }
    const headroom = Math.max(0.01, ceil - knee);
    const excess = (boosted - knee) / headroom;
    const compressed = knee + headroom * Math.tanh(excess);
    return { value: Math.min(ceil, compressed), limiting: true };
  }

  function buildPulseHex(freqs, ints) {
    return (
      hex2(clamp(freqs[0], 10, 240)) +
      hex2(clamp(freqs[1], 10, 240)) +
      hex2(clamp(freqs[2], 10, 240)) +
      hex2(clamp(freqs[3], 10, 240)) +
      hex2(clamp(ints[0], 0, 100)) +
      hex2(clamp(ints[1], 0, 100)) +
      hex2(clamp(ints[2], 0, 100)) +
      hex2(clamp(ints[3], 0, 100))
    );
  }

  function mount(container) {
    if (!container) return;
    const api = window.deckBridge?.coyoteWs;

    const root = document.createElement('div');
    root.className = 'coyote-panel';
    root.innerHTML = `
      <div class="coyote-row">
        <span class="coyote-status" data-el="status">Relay Stopped</span>
        <span class="coyote-badge" data-el="badge">OFFLINE</span>
      </div>
      <div class="coyote-row">
        <select class="coyote-select" data-el="ipSel" title="LAN IP for DG-LAB Phone App"></select>
        <button class="coyote-btn" data-el="toggle">Start Relay</button>
      </div>
      <div class="coyote-row">
        <button class="coyote-btn" data-el="arm" disabled>Disarmed</button>
        <button class="coyote-btn danger" data-el="stop" disabled>STOP / Clear</button>
      </div>
      <div class="coyote-qr-box" data-el="qrBox" hidden>
        <img class="coyote-qr-img" data-el="qrImg" alt="DG-LAB Socket QR">
        <div class="coyote-qr-hint" data-el="qrHint">Scan in DG-LAB App → Socket Control</div>
      </div>
      <div class="coyote-dyn">
        <div class="coyote-row">
          <strong>Boost &amp; Limiter</strong>
          <div class="coyote-row">
            <span class="coyote-lim-led" data-el="limLed">LIM</span>
            <button class="coyote-btn armed" data-el="limBtn" title="Toggle soft-knee output limiter">Limiter: ON</button>
          </div>
        </div>
        <div class="coyote-dyn-row">
          <label>Boost</label>
          <input class="coyote-slider" type="range" min="100" max="400" step="10" value="150" data-el="boost" title="Input Gain Boost (1.0x - 4.0x)">
          <span class="coyote-dyn-val" data-el="boostVal">1.5x</span>
        </div>
        <div class="coyote-dyn-row">
          <label>Ceiling</label>
          <input class="coyote-slider" type="range" min="20" max="100" step="5" value="85" data-el="ceil" title="Limiter Ceiling (% of Soft Cap)">
          <span class="coyote-dyn-val" data-el="ceilVal">85%</span>
        </div>
      </div>
      <div class="coyote-grid">
        <div class="coyote-ch">
          <div class="coyote-row"><strong>Ch A (L)</strong><span data-el="valA">0 / 30</span></div>
          <input class="coyote-slider" type="range" min="0" max="200" value="30" data-el="limA" title="Channel A Soft Cap">
          <div class="coyote-meter"><div class="coyote-meter-fill" data-el="barA"></div></div>
        </div>
        <div class="coyote-ch">
          <div class="coyote-row"><strong>Ch B (R)</strong><span data-el="valB">0 / 30</span></div>
          <input class="coyote-slider" type="range" min="0" max="200" value="30" data-el="limB" title="Channel B Soft Cap">
          <div class="coyote-meter"><div class="coyote-meter-fill" data-el="barB"></div></div>
        </div>
      </div>
    `;
    container.appendChild(root);

    const q = (sel) => root.querySelector(`[data-el="${sel}"]`);
    const statusEl = q('status');
    const badgeEl = q('badge');
    const ipSel = q('ipSel');
    const toggleBtn = q('toggle');
    const armBtn = q('arm');
    const stopBtn = q('stop');
    const qrBox = q('qrBox');
    const qrImg = q('qrImg');
    const qrHint = q('qrHint');
    const limLedEl = q('limLed');
    const limBtn = q('limBtn');
    const boostEl = q('boost');
    const boostValEl = q('boostVal');
    const ceilEl = q('ceil');
    const ceilValEl = q('ceilVal');
    const limAEl = q('limA');
    const limBEl = q('limB');
    const valAEl = q('valA');
    const valBEl = q('valB');
    const barAEl = q('barA');
    const barBEl = q('barB');

    let relayState = { running: false, bound: false, host: '', port: 9999, ips: [], strength: { a: 0, b: 0, maxA: 200, maxB: 200 } };
    let armed = false;
    let softCapA = 30;
    let softCapB = 30;
    let boostGain = 1.5;
    let limiterOn = true;
    let ceilingNorm = 0.85;
    let destroyed = false;
    let sampleTimer = 0;
    let lastSentA = 0;
    let lastSentB = 0;
    let hasSentOnce = false;

    const subFreqA = [100, 100, 100, 100];
    const subIntA = [0, 0, 0, 0];
    const subFreqB = [100, 100, 100, 100];
    const subIntB = [0, 0, 0, 0];
    let subIdx = 0;
    let bufL = null;
    let bufR = null;

    function populateIps(ips, currentHost) {
      if (!Array.isArray(ips) || ips.length === 0) return;
      const prev = ipSel.value || currentHost;
      ipSel.innerHTML = '';
      ips.forEach((item) => {
        const opt = document.createElement('option');
        opt.value = item.address;
        opt.textContent = `${item.address} (${item.name})`;
        ipSel.appendChild(opt);
      });
      if (prev && ips.some((i) => i.address === prev)) ipSel.value = prev;
    }

    function updateUi() {
      const running = Boolean(relayState.running);
      const bound = Boolean(relayState.bound);
      const st = relayState.strength || { a: 0, b: 0, maxA: 200, maxB: 200 };

      if (!bound && armed) armed = false;

      toggleBtn.textContent = running ? 'Stop Relay' : 'Start Relay';
      armBtn.disabled = !bound;
      stopBtn.disabled = !bound;
      armBtn.textContent = armed ? 'ARMED (Live)' : 'Disarmed';
      armBtn.classList.toggle('armed', armed);

      limBtn.textContent = limiterOn ? 'Limiter: ON' : 'Limiter: OFF';
      limBtn.classList.toggle('armed', limiterOn);
      boostValEl.textContent = `${boostGain.toFixed(1)}x`;
      ceilValEl.textContent = `${Math.round(ceilingNorm * 100)}%`;
      ceilEl.disabled = !limiterOn;

      if (bound) {
        statusEl.textContent = `App Bound (${relayState.host}:${relayState.port})`;
        badgeEl.textContent = 'BOUND';
      } else if (running) {
        statusEl.textContent = `Listening ${relayState.host}:${relayState.port}`;
        badgeEl.textContent = 'SCAN QR';
      } else {
        statusEl.textContent = 'Relay Stopped';
        badgeEl.textContent = 'OFFLINE';
      }

      if (running && !bound && relayState.qrDataUrl) {
        qrImg.src = relayState.qrDataUrl;
        qrHint.textContent = `Scan in DG-LAB App → Socket Control (${relayState.host}:${relayState.port})`;
        qrBox.hidden = false;
      } else {
        qrBox.hidden = true;
      }

      const effA = Math.min(softCapA, st.maxA || 200);
      const effB = Math.min(softCapB, st.maxB || 200);
      valAEl.textContent = `${st.a} / ${effA} (App ${st.maxA})`;
      valBEl.textContent = `${st.b} / ${effB} (App ${st.maxB})`;
    }

    function zeroFlush() {
      armed = false;
      lastSentA = 0;
      lastSentB = 0;
      hasSentOnce = false;
      barAEl.style.width = '0%';
      barBEl.style.width = '0%';
      limLedEl.classList.remove('active');
      if (api && relayState.bound) {
        api.clear(1);
        api.clear(2);
        api.sendStrength(1, 0, 2);
        api.sendStrength(2, 0, 2);
      }
      updateUi();
    }

    const unsub = api?.onEvent?.((ev) => {
      if (destroyed || !ev) return;
      relayState = { ...relayState, ...ev };
      if (ev.ips) populateIps(ev.ips, ev.host);
      updateUi();
    });

    if (api?.getState) {
      api.getState().then((st) => {
        if (destroyed || !st) return;
        relayState = st;
        if (st.ips) populateIps(st.ips, st.host);
        updateUi();
      }).catch(() => {});
    }

    toggleBtn.addEventListener('click', async () => {
      if (!api) {
        statusEl.textContent = 'Relay bridge unavailable';
        return;
      }
      try {
        if (relayState.running) {
          zeroFlush();
          relayState = await api.stop();
        } else {
          relayState = await api.start({ host: ipSel.value || undefined, port: 9999 });
        }
        if (relayState.ips) populateIps(relayState.ips, relayState.host);
        updateUi();
      } catch (err) {
        statusEl.textContent = `Relay error: ${err?.message || err}`;
      }
    });

    armBtn.addEventListener('click', () => {
      if (!relayState.bound) return;
      if (armed) {
        zeroFlush();
      } else {
        armed = true;
        updateUi();
      }
    });

    stopBtn.addEventListener('click', () => zeroFlush());

    limBtn.addEventListener('click', () => {
      limiterOn = !limiterOn;
      if (!limiterOn) limLedEl.classList.remove('active');
      updateUi();
    });

    boostEl.addEventListener('input', () => {
      boostGain = Math.max(1, Math.min(4, Number(boostEl.value) / 100));
      updateUi();
    });

    ceilEl.addEventListener('input', () => {
      ceilingNorm = Math.max(0.2, Math.min(1, Number(ceilEl.value) / 100));
      updateUi();
    });

    limAEl.addEventListener('input', () => {
      softCapA = clamp(Number(limAEl.value), 0, 200);
      updateUi();
    });
    limBEl.addEventListener('input', () => {
      softCapB = clamp(Number(limBEl.value), 0, 200);
      updateUi();
    });

    // 25 ms audio sampler -> 100 ms pulse-A / pulse-B hex frames + limited strength updates
    sampleTimer = window.setInterval(() => {
      if (destroyed || !armed || !relayState.bound || !api) return;
      const audioEl = document.querySelector('audio');
      if (audioEl && (audioEl.paused || audioEl.ended)) {
        zeroFlush();
        return;
      }
      const an = findAnalysers();
      let rawL = 0;
      let rawR = 0;
      if (an) {
        if (!bufL || bufL.length !== an.L.fftSize) bufL = new Float32Array(an.L.fftSize);
        if (!bufR || bufR.length !== an.R.fftSize) bufR = new Float32Array(an.R.fftSize);
        rawL = sampleRms(an.L, bufL);
        rawR = sampleRms(an.R, bufR);
      }

      const procL = applyBoostLimiter(rawL, boostGain, limiterOn, ceilingNorm);
      const procR = applyBoostLimiter(rawR, boostGain, limiterOn, ceilingNorm);
      const rmsL = procL.value;
      const rmsR = procR.value;

      subIntA[subIdx] = clamp(rmsL * 100, 0, 100);
      subIntB[subIdx] = clamp(rmsR * 100, 0, 100);
      subFreqA[subIdx] = clamp(40 + rmsL * 140, 10, 240);
      subFreqB[subIdx] = clamp(40 + rmsR * 140, 10, 240);
      subIdx++;

      if (subIdx >= 4) {
        subIdx = 0;
        const st = relayState.strength || { maxA: 200, maxB: 200 };
        const capA = Math.min(softCapA, st.maxA || 200);
        const capB = Math.min(softCapB, st.maxB || 200);

        let targetA = clamp(rmsL * capA, 0, capA);
        let targetB = clamp(rmsR * capB, 0, capB);

        // Slew-rate limit upward jumps when limiter is ON (max +8 strength per 100 ms tick)
        let slewHit = false;
        if (limiterOn) {
          const maxStepA = Math.max(4, Math.ceil(capA * 0.25));
          const maxStepB = Math.max(4, Math.ceil(capB * 0.25));
          if (targetA > lastSentA + maxStepA) { targetA = lastSentA + maxStepA; slewHit = true; }
          if (targetB > lastSentB + maxStepB) { targetB = lastSentB + maxStepB; slewHit = true; }
        }

        limLedEl.classList.toggle('active', procL.limiting || procR.limiting || slewHit);
        barAEl.style.width = `${Math.round(rmsL * 100)}%`;
        barBEl.style.width = `${Math.round(rmsR * 100)}%`;

        if (!hasSentOnce || targetA !== lastSentA) {
          lastSentA = targetA;
          api.sendStrength(1, targetA, 2);
        }
        if (!hasSentOnce || targetB !== lastSentB) {
          lastSentB = targetB;
          api.sendStrength(2, targetB, 2);
        }
        hasSentOnce = true;
        api.sendPulse('A', [buildPulseHex(subFreqA, subIntA)]);
        api.sendPulse('B', [buildPulseHex(subFreqB, subIntB)]);
      }
    }, 25);

    container.__coyoteStop = () => {
      destroyed = true;
      if (sampleTimer) { clearInterval(sampleTimer); sampleTimer = 0; }
      if (typeof unsub === 'function') unsub();
      zeroFlush();
    };

    updateUi();
  }

  function unmount(container) {
    if (container && typeof container.__coyoteStop === 'function') {
      container.__coyoteStop();
      delete container.__coyoteStop;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({
    id: 'coyote-v3-ble',
    label: 'Coyote V3',
    pref: 'compact',
    mount,
    unmount
  });
})();
