/* ============================================================================
 * OmniDeck Studio v5 — Renderer Plugin Loader & Runtime Host
 * Loads enabled user plugins from <userData>/plugins/ via window.deckBridge.plugins
 * ============================================================================ */
(() => {
  'use strict';

  const loadedPlugins = new Map(); // id -> { manifest, panelIds, styleEl }
  const loadErrors = new Map();    // id -> error string

  function clearInjectedPlugins() {
    for (const [id, entry] of loadedPlugins.entries()) {
      if (entry.styleEl && entry.styleEl.parentNode) {
        entry.styleEl.parentNode.removeChild(entry.styleEl);
      }
      for (const pid of entry.panelIds || []) {
        try { window.OmniDeckPanels?.unregisterPanel?.(pid); } catch {}
      }
      loadedPlugins.delete(id);
    }
    loadErrors.clear();
  }

  function runPluginBundle(bundle) {
    let styleEl = null;
    if (bundle.css) {
      styleEl = document.createElement('style');
      styleEl.dataset.omnideckPluginStyle = bundle.id;
      styleEl.textContent = bundle.css;
      document.head.appendChild(styleEl);
    }

    // Track panels registered synchronously by this plugin so reload/disable cleans them up
    const registeredPanelIds = new Set(
      Array.isArray(bundle.manifest?.panels) ? bundle.manifest.panels.map((p) => p?.id).filter(Boolean) : []
    );
    const origRegister = window.OmniDeckPanels?.registerPanel;
    if (typeof origRegister === 'function') {
      window.OmniDeckPanels.registerPanel = (def) => {
        if (def?.id) registeredPanelIds.add(String(def.id).trim());
        return origRegister.call(window.OmniDeckPanels, def);
      };
    }

    try {
      const sourceUrl = `//# sourceURL=omnideck-plugin://${bundle.id}/${bundle.main || 'index.js'}`;
      const fn = new Function('plugin', `${bundle.js}\n${sourceUrl}`);
      fn(Object.freeze({
        id: bundle.id,
        name: bundle.name,
        version: bundle.version,
        manifest: bundle.manifest
      }));
      loadedPlugins.set(bundle.id, {
        manifest: bundle.manifest,
        panelIds: [...registeredPanelIds],
        styleEl
      });
    } catch (err) {
      if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      const msg = err?.message || String(err);
      loadErrors.set(bundle.id, msg);
      console.error(`[OmniDeck Plugin "${bundle.id}"] Load error:`, err);
    } finally {
      if (typeof origRegister === 'function') {
        window.OmniDeckPanels.registerPanel = origRegister;
      }
    }
  }

  async function loadAllPlugins() {
    const api = window.deckBridge?.plugins;
    if (!api?.getEnabledBundles) return { loaded: [], errors: [] };

    clearInjectedPlugins();
    try {
      const res = await api.getEnabledBundles();
      const bundles = Array.isArray(res?.bundles) ? res.bundles : [];
      for (const bundle of bundles) {
        runPluginBundle(bundle);
      }
    } catch (err) {
      console.warn('[OmniDeck Plugins] Failed to fetch bundles:', err);
    }

    const detail = {
      loaded: [...loadedPlugins.keys()],
      errors: Object.fromEntries(loadErrors.entries())
    };
    window.dispatchEvent(new CustomEvent('omnideck:plugins-loaded', { detail }));
    return detail;
  }

  window.OmniDeckPluginHost = {
    reload: loadAllPlugins,
    getLoaded: () => [...loadedPlugins.entries()].map(([id, v]) => ({ id, manifest: v.manifest, panelIds: v.panelIds })),
    getErrors: () => Object.fromEntries(loadErrors.entries()),
    listInstalled: () => window.deckBridge?.plugins?.list?.(),
    openPluginsDir: () => window.deckBridge?.plugins?.openDir?.(),
    async setEnabled(id, enabled) {
      const res = await window.deckBridge?.plugins?.setEnabled?.(id, enabled);
      await loadAllPlugins();
      return res;
    },
    async installPlugin(archivePath) {
      const res = await window.deckBridge?.plugins?.installArchive?.(archivePath || null);
      if (res?.ok) await loadAllPlugins();
      return res;
    },
    async uninstallPlugin(id) {
      const res = await window.deckBridge?.plugins?.uninstall?.(id);
      await loadAllPlugins();
      return res;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { loadAllPlugins(); });
  } else {
    loadAllPlugins();
  }
})();
