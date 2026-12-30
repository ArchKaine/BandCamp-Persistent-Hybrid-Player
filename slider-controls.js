/* ============================================================================
 * OmniDeck Studio v5 — Global Slider Ergonomics
 * - Mouse wheel control on all <input type="range"> (Shift/Ctrl/Alt = fine)
 * - Double-right-click to center / reset (0 for bipolar, midpoint otherwise)
 * ============================================================================ */
(() => {
  'use strict';

  const SEEK_IDS = new Set(['seek', 'shade-seek', 'th-seek']);
  const lastRightClick = new WeakMap();
  const wheelAccum = new WeakMap();
  const DBL_RCLICK_MS = 420;
  const FINE_WHEEL_THRESHOLD = 24;
  const FINE_WHEEL_RESET_MS = 200;

  function getDecimals(num) {
    const s = String(num);
    const i = s.indexOf('.');
    return i === -1 ? 0 : s.length - i - 1;
  }

  function snapAndClamp(val, min, max, step) {
    const clamped = Math.max(min, Math.min(max, val));
    if (!Number.isFinite(step) || step <= 0) return clamped;
    const snapped = min + Math.round((clamped - min) / step) * step;
    const bounded = Math.max(min, Math.min(max, snapped));
    const dec = Math.max(getDecimals(step), getDecimals(min));
    return Number(bounded.toFixed(Math.min(dec, 6)));
  }

  function emitSliderUpdate(el, nextVal) {
    const prev = el.value;
    el.value = String(nextVal);
    if (el.value !== prev) {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function flashSlider(el) {
    const prevOutline = el.style.outline;
    el.style.outline = '1px solid rgba(56, 189, 248, 0.85)';
    setTimeout(() => {
      el.style.outline = prevOutline;
    }, 180);
  }

  // 1. Mouse wheel control
  document.addEventListener('wheel', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.type !== 'range' || el.disabled) return;
    const mcfg = window.OmniDeckControls?.getMouseSettings?.() || {
      wheelEnabled: true,
      wheelInvert: false,
      wheelFineMod: 'shift'
    };
    if (!mcfg.wheelEnabled) return;
    const dx = Number(e.deltaX) || 0;
    const dy = Number(e.deltaY) || 0;
    if (!dy || Math.abs(dy) < Math.abs(dx)) return;

    e.preventDefault();

    const min = el.min !== '' ? Number(el.min) : 0;
    const max = el.max !== '' ? Number(el.max) : 100;
    const rawStep = el.step && el.step !== 'any' ? Number(el.step) : 1;
    const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;
    const cur = Number(el.value);
    if (!Number.isFinite(cur) || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) return;

    let effDeltaY = dy;
    if ((e.deltaMode === 0 || e.deltaMode === undefined) && Math.abs(dy) < 20) {
      const now = performance.now();
      const prev = wheelAccum.get(el) || { acc: 0, ts: 0 };
      let acc = (now - prev.ts > FINE_WHEEL_RESET_MS || (prev.acc !== 0 && Math.sign(prev.acc) !== Math.sign(dy)))
        ? 0
        : prev.acc;
      acc += dy;
      if (Math.abs(acc) < FINE_WHEEL_THRESHOLD) {
        wheelAccum.set(el, { acc, ts: now });
        return;
      }
      effDeltaY = Math.sign(acc);
      acc -= FINE_WHEEL_THRESHOLD * Math.sign(acc);
      wheelAccum.set(el, { acc, ts: now });
    }

    const dir = (effDeltaY < 0 ? 1 : -1) * (mcfg.wheelInvert ? -1 : 1);
    const fineHeld = mcfg.wheelFineMod === 'ctrl'
      ? (e.ctrlKey || e.metaKey)
      : mcfg.wheelFineMod === 'alt'
        ? e.altKey
        : e.shiftKey;

    let delta;
    if (SEEK_IDS.has(el.id)) {
      delta = fineHeld ? 1 : 5;
    } else {
      const totalSteps = (max - min) / step;
      const mult = (!fineHeld && totalSteps > 40) ? 5 : 1;
      delta = step * mult;
    }

    const next = snapAndClamp(cur + dir * delta, min, max, step);
    emitSliderUpdate(el, next);
  }, { passive: false });

  // 2. Double-right-click to center / reset
  document.addEventListener('contextmenu', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.type !== 'range' || el.disabled) return;
    const mcfg = window.OmniDeckControls?.getMouseSettings?.() || { dblRightClickReset: true };
    if (!mcfg.dblRightClickReset) return;

    e.preventDefault();

    const now = performance.now();
    const prev = lastRightClick.get(el) || 0;
    if (now - prev <= DBL_RCLICK_MS) {
      lastRightClick.delete(el);
      const min = el.min !== '' ? Number(el.min) : 0;
      const max = el.max !== '' ? Number(el.max) : 100;
      const rawStep = el.step && el.step !== 'any' ? Number(el.step) : 1;
      const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;

      let center;
      if (el.dataset.center !== undefined && Number.isFinite(Number(el.dataset.center))) {
        center = Number(el.dataset.center);
      } else if (min < 0 && max > 0) {
        center = 0;
      } else {
        center = (min + max) / 2;
      }

      const next = snapAndClamp(center, min, max, step);
      emitSliderUpdate(el, next);
      flashSlider(el);
    } else {
      lastRightClick.set(el, now);
    }
  });
})();
