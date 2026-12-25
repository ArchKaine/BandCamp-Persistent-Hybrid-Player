(() => {
  if (window.__bcGmShimReady || !window.__bcDesktopBridge) return;
  window.__bcGmShimReady = true;

  const STORAGE_KEY = 'bc_persistent_player_state';
  const bridge = window.__bcDesktopBridge;
  const { data, senderId } = bridge.getInitSync();
  const cache = new Map(Object.entries(data || {}));
  const listeners = new Map();
  let nextListenerId = 1;
  let nextReqId = 1;

  // Route BCH_Player.js's detach button (⧉) through window.open('...?bc_detached_player=1')
  // so main.js hands playback straight into the dedicated Studio Deck instead of a bare PiP box.
  try {
    Object.defineProperty(window, 'documentPictureInPicture', {
      value: undefined,
      configurable: true
    });
  } catch (_) {}

  // Extra belt-and-suspenders guard if an older BCH_Player.js (pre-1.6.1) is ever loaded
  let handoffGuardUntil = 0;
  let handoffOwnerTabId = '';

  function emit(key, oldValue, newValue, remote) {
    for (const entry of listeners.values()) {
      if (entry.key !== key) continue;
      try {
        entry.cb(key, oldValue, newValue, remote);
      } catch (err) {
        console.error('[BC GM Shim] listener error:', err);
      }
    }
  }

  bridge.onChange(({ key, oldValue, newValue, originSenderId }) => {
    if (originSenderId === senderId) return;
    if (key === STORAGE_KEY) {
      handoffGuardUntil = 0;
      handoffOwnerTabId = '';
    }
    if (newValue === undefined) cache.delete(key);
    else cache.set(key, newValue);
    emit(key, oldValue, newValue, true);
  });

  window.GM_getValue = (key, defaultValue = undefined) =>
    cache.has(key) ? structuredClone(cache.get(key)) : defaultValue;

  window.GM_setValue = (key, value) => {
    const oldValue = cache.has(key) ? structuredClone(cache.get(key)) : undefined;
    const cloned = value === undefined ? undefined : structuredClone(value);

    if (cloned === undefined) {
      cache.delete(key);
      bridge.deleteValue(key);
      emit(key, oldValue, undefined, false);
      return;
    }

    const isStateKey = key === STORAGE_KEY && cloned && typeof cloned === 'object';
    if (
      isStateKey &&
      Date.now() < handoffGuardUntil &&
      cloned.handingOff === false &&
      cloned.isPlaying === false &&
      (cloned.ownerTabId || '') === handoffOwnerTabId
    ) {
      return;
    }

    const isHandoffWrite = isStateKey && cloned.handingOff === true && cloned.isPlaying === true;
    if (isHandoffWrite) {
      handoffGuardUntil = Date.now() + 2000;
      handoffOwnerTabId = cloned.ownerTabId || '';
    } else if (isStateKey && cloned.isPlaying === true && cloned.handingOff === false) {
      handoffGuardUntil = 0;
      handoffOwnerTabId = '';
    }

    cache.set(key, cloned);
    if (isHandoffWrite) bridge.setValueSync(key, cloned);
    else bridge.setValue(key, cloned);
    emit(key, oldValue, cloned, false);
  };

  window.GM_deleteValue = (key) => {
    const oldValue = cache.has(key) ? structuredClone(cache.get(key)) : undefined;
    cache.delete(key);
    bridge.deleteValue(key);
    emit(key, oldValue, undefined, false);
  };

  window.GM_addValueChangeListener = (key, cb) => {
    const id = nextListenerId++;
    listeners.set(id, { key, cb });
    return id;
  };

  window.GM_removeValueChangeListener = (id) => {
    listeners.delete(id);
  };

  window.GM_xmlhttpRequest = (details = {}) => {
    const reqId = `xhr-${senderId}-${nextReqId++}`;
    const {
      method = 'GET',
      url,
      headers = {},
      data: body,
      timeout = 30000,
      onload,
      onerror,
      ontimeout
    } = details;

    bridge.xhr(reqId, { method, url, headers, data: body, timeout }).then((res) => {
      if (res.timedOut) ontimeout?.(res);
      else if (res.error) onerror?.(res);
      else onload?.(res);
    }).catch((err) => {
      onerror?.({ status: 0, statusText: String(err), responseText: '' });
    });

    return {
      abort: () => bridge.abortXhr(reqId)
    };
  };
})();
