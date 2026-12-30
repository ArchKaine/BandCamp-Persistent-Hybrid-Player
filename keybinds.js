/* ============================================================================
 * OmniDeck Studio v5 — Remappable Controls & Keybind Registry
 * Persists in-app keybinds & mouse/slider ergonomics in localStorage.
 * ============================================================================ */
(() => {
  'use strict';

  const STORAGE_KEY = 'omnideck_controls_v1';

  const ACTIONS = [
    { id: 'play-pause',      group: 'Playback',   label: 'Play / Pause',            def: 'Space' },
    { id: 'prev',            group: 'Playback',   label: 'Previous Track',          def: '[' },
    { id: 'next',            group: 'Playback',   label: 'Next Track',              def: ']' },
    { id: 'seek-back',       group: 'Playback',   label: 'Seek Back (-5s)',         def: 'ArrowLeft' },
    { id: 'seek-fwd',        group: 'Playback',   label: 'Seek Forward (+5s)',      def: 'ArrowRight' },
    { id: 'vol-up',          group: 'Playback',   label: 'Volume Up (+5%)',         def: 'ArrowUp' },
    { id: 'vol-down',        group: 'Playback',   label: 'Volume Down (-5%)',       def: 'ArrowDown' },
    { id: 'mute',            group: 'Playback',   label: 'Toggle Mute',             def: 'M' },
    { id: 'shuffle',         group: 'Playback',   label: 'Toggle Shuffle',          def: 'S' },
    { id: 'repeat',          group: 'Playback',   label: 'Cycle Repeat',            def: 'R' },
    { id: 'jump',            group: 'Navigation', label: 'Jump to Track',           def: 'J' },
    { id: 'viz-cycle',       group: 'Navigation', label: 'Cycle Visualizer',        def: 'V' },
    { id: 'projectm',        group: 'Navigation', label: 'Toggle projectM',         def: 'Alt+V' },
    { id: 'prefs',           group: 'Navigation', label: 'Open Preferences',        def: 'Ctrl+P' },
    { id: 'panel-eq',        group: 'Panels',     label: 'Toggle 10-Band EQ',       def: 'E' },
    { id: 'panel-queue',     group: 'Panels',     label: 'Toggle Queue',            def: 'L' },
    { id: 'panel-library',   group: 'Panels',     label: 'Toggle Media Library',    def: 'Ctrl+L' },
    { id: 'panel-lyrics',    group: 'Panels',     label: 'Toggle Lyrics',           def: 'Ctrl+Y' },
    { id: 'panel-analysis',  group: 'Panels',     label: 'Toggle Analysis & Meters',def: 'Shift+A' },
    { id: 'panel-inspector', group: 'Panels',     label: 'Open Live Inspector',     def: 'Shift+I', direct: 'audio-lab' },
    { id: 'panel-dsprack',   group: 'Panels',     label: 'Open DSP Rack',           def: 'Shift+D', direct: 'dsp-rack' },
    { id: 'ws-1',            group: 'Workspaces', label: 'Workspace 1 (Classic)',   def: 'Alt+1' },
    { id: 'ws-2',            group: 'Workspaces', label: 'Workspace 2 (Studio)',    def: 'Alt+2' },
    { id: 'ws-3',            group: 'Workspaces', label: 'Workspace 3 (Library)',   def: 'Alt+3' },
    { id: 'ws-4',            group: 'Workspaces', label: 'Workspace 4 (Focus)',     def: 'Alt+4' },
    { id: 'ws-5',            group: 'Workspaces', label: 'Workspace 5 (Bandcamp)',  def: 'Alt+5' }
  ];

  const DEFAULT_MOUSE = {
    wheelEnabled: true,
    wheelInvert: false,
    wheelFineMod: 'shift', // 'shift' | 'ctrl' | 'alt'
    dblRightClickReset: true
  };

  let recording = false;

  function loadState() {
    const keys = {};
    for (const a of ACTIONS) keys[a.id] = a.def;
    let mouse = { ...DEFAULT_MOUSE };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.keys && typeof parsed.keys === 'object') {
          for (const a of ACTIONS) {
            if (typeof parsed.keys[a.id] === 'string') keys[a.id] = parsed.keys[a.id];
          }
        }
        if (parsed?.mouse && typeof parsed.mouse === 'object') {
          mouse = { ...mouse, ...parsed.mouse };
        }
      }
    } catch {}
    return { keys, mouse };
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    window.dispatchEvent(new CustomEvent('omnideck:controls-updated', { detail: state }));
  }

  const CODE_TO_KEY = {
    BracketLeft: '[',
    BracketRight: ']',
    Minus: '-',
    Equal: '=',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: "'",
    Backquote: '`',
    Backslash: '\\'
  };
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i);
    CODE_TO_KEY[`Key${ch}`] = ch;
  }
  for (let i = 0; i < 10; i++) {
    CODE_TO_KEY[`Digit${i}`] = String(i);
    CODE_TO_KEY[`Numpad${i}`] = String(i);
  }

  function normalizeKeyName(e) {
    if (e.code === 'Space' || e.key === ' ') return 'Space';
    if (!e.key) return '';
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return '';
    if (e.key === 'Dead' || (e.altKey && e.key.length === 1 && e.key.charCodeAt(0) > 127)) {
      if (e.code && CODE_TO_KEY[e.code]) return CODE_TO_KEY[e.code];
    }
    if (e.key.length === 1) return e.key.toUpperCase();
    return e.key;
  }

  function eventToCombo(e) {
    const k = normalizeKeyName(e);
    if (!k) return '';
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    parts.push(k);
    return parts.join('+');
  }

  function comboToAccelerator(combo) {
    if (!combo) return '';
    return combo
      .split('+')
      .map((p) => {
        if (p === 'Ctrl') return 'CommandOrControl';
        if (p === 'ArrowLeft') return 'Left';
        if (p === 'ArrowRight') return 'Right';
        if (p === 'ArrowUp') return 'Up';
        if (p === 'ArrowDown') return 'Down';
        return p;
      })
      .join('+');
  }

  function formatCombo(combo) {
    if (!combo) return '';
    const isMac = window.deckBridge?.platform === 'darwin';
    if (!isMac) return combo;
    return String(combo)
      .split('+')
      .map((p) => {
        if (p === 'CommandOrControl' || p === 'Ctrl') return 'Cmd';
        if (p === 'Alt') return 'Option';
        return p;
      })
      .join('+');
  }

  function dispatchSyntheticDefault(defCombo) {
    const parts = defCombo.split('+');
    const rawKey = parts.pop() || '';
    const ctrlKey = parts.includes('Ctrl');
    const altKey = parts.includes('Alt');
    const shiftKey = parts.includes('Shift');
    const isSpace = rawKey === 'Space';
    const key = isSpace ? ' ' : (rawKey.length === 1 && !shiftKey ? rawKey.toLowerCase() : rawKey);
    let code = '';
    if (isSpace) code = 'Space';
    else if (/^[A-Z]$/.test(rawKey)) code = `Key${rawKey}`;
    else if (/^[0-9]$/.test(rawKey)) code = `Digit${rawKey}`;
    else if (rawKey === '[') code = 'BracketLeft';
    else if (rawKey === ']') code = 'BracketRight';

    const ev = new KeyboardEvent('keydown', {
      key,
      code,
      ctrlKey,
      altKey,
      shiftKey,
      bubbles: true,
      cancelable: true
    });
    Object.defineProperty(ev, '__odSynthetic', { value: true });
    window.dispatchEvent(ev);
    if (!ev.defaultPrevented) {
      document.dispatchEvent(ev);
    }
  }

  // Capture-phase interceptor: routes custom keybinds & blocks rebound/unbound defaults
  window.addEventListener('keydown', (e) => {
    if (e.__odSynthetic || recording) return;

    const tag = (e.target?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);
    const combo = eventToCombo(e);
    if (!combo) return;

    // Allow Ctrl+P / Ctrl+L (Cmd on macOS) even while focused; never steal Alt+ or Windows AltGr typing in inputs
    const isAltGr = Boolean(e.getModifierState?.('AltGraph')) || (e.ctrlKey && e.altKey && !e.metaKey);
    const hasCmdOrCtrl = e.ctrlKey || e.metaKey;
    if (typing && (!hasCmdOrCtrl || isAltGr)) return;

    // 1. Check if this combo is bound to an action
    const matched = ACTIONS.find((a) => state.keys[a.id] === combo);
    if (matched) {
      if (matched.direct) {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.OmniDeckPanels?.openPanel?.(matched.direct);
        return;
      }
      // If still on its default key, let native listeners handle it untouched
      if (combo === matched.def) return;

      // Otherwise, translate custom combo -> default key event
      e.preventDefault();
      e.stopImmediatePropagation();
      dispatchSyntheticDefault(matched.def);
      return;
    }

    // 2. If not bound, check if it's an old default that was unbound or moved elsewhere
    const displaced = ACTIONS.find((a) => a.def === combo && state.keys[a.id] !== combo);
    if (displaced) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  window.OmniDeckControls = {
    getActions: () => ACTIONS.map((a) => ({ ...a, current: state.keys[a.id] ?? '' })),
    getKeybinds: () => ({ ...state.keys }),
    setKeybind(actionId, combo) {
      if (!ACTIONS.some((a) => a.id === actionId)) return false;
      const clean = String(combo || '').trim();
      // Unbind any conflicting action using the same combo
      if (clean) {
        for (const a of ACTIONS) {
          if (a.id !== actionId && state.keys[a.id] === clean) {
            state.keys[a.id] = '';
          }
        }
      }
      state.keys[actionId] = clean;
      saveState();
      return true;
    },
    resetKeybinds() {
      for (const a of ACTIONS) state.keys[a.id] = a.def;
      saveState();
    },
    getMouseSettings: () => ({ ...state.mouse }),
    updateMouseSettings(patch) {
      state.mouse = { ...state.mouse, ...(patch || {}) };
      saveState();
      return { ...state.mouse };
    },
    resetMouseSettings() {
      state.mouse = { ...DEFAULT_MOUSE };
      saveState();
    },
    setRecording(flag) { recording = Boolean(flag); },
    isRecording: () => recording,
    eventToCombo,
    comboToAccelerator,
    formatCombo
  };
})();
