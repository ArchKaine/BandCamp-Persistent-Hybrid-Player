/* ============================================================================
 * OmniDeck Studio v5 — Renderer Plugin Loader & Runtime Host
 * Loads enabled user plugins from <userData>/plugins/ via window.deckBridge.plugins
 * Uses CSP-safe blob: <script> injection (no unsafe-eval required).
 * ============================================================================ */
(() => {
  'use strict';

  const loadedPlugins = new Map(); // id -> { manifest, panelIds, styleEl, scriptEl }
  const loadErrors = new Map();    // id -> error string

  function clearInjectedPlugins() {
    for (const [id, entry] of loadedPlugins.entries()) {
      if (entry.styleEl && entry.styleEl.parentNode) {
        entry.styleEl.parentNode.removeChild(entry.styleEl);
      }
      if (entry.scriptEl && entry.scriptEl.parentNode) {
        entry.scriptEl.parentNode.removeChild(entry.scriptEl);
      }
      for (const pid of entry.panelIds || []) {
        try { window.OmniDeckPanels?.unregisterPanel?.(pid); } catch {}
      }
      for (const iid of entry.insertIds || []) {
        try { window.OmniDeckDSP?.unregisterInsert?.(iid); } catch {}
      }
      for (const sid of entry.scorerIds || []) {
        try { window.OmniDeckAutoDJ?.unregisterScorer?.(sid); } catch {}
      }
      loadedPlugins.delete(id);
    }
    loadErrors.clear();
  }

  function runPluginBundle(bundle) {
    return new Promise((resolve) => {
      let styleEl = null;
      if (bundle.css) {
        styleEl = document.createElement('style');
        styleEl.dataset.omnideckPluginStyle = bundle.id;
        styleEl.textContent = bundle.css;
        document.head.appendChild(styleEl);
      }

      const registeredPanelIds = new Set(
        Array.isArray(bundle.manifest?.panels) ? bundle.manifest.panels.map((p) => p?.id).filter(Boolean) : []
      );
      const registeredInsertIds = new Set();
      const registeredScorerIds = new Set();
      const origRegister = window.OmniDeckPanels?.registerPanel;
      if (typeof origRegister === 'function') {
        window.OmniDeckPanels.registerPanel = (def) => {
          if (def?.id) registeredPanelIds.add(String(def.id).trim());
          return origRegister.call(window.OmniDeckPanels, def);
        };
      }
      const origRegisterInsert = window.OmniDeckDSP?.registerInsert;
      if (typeof origRegisterInsert === 'function') {
        window.OmniDeckDSP.registerInsert = (def) => {
          if (def?.id) registeredInsertIds.add(String(def.id).trim());
          return origRegisterInsert.call(window.OmniDeckDSP, def);
        };
      }
      const origRegisterScorer = window.OmniDeckAutoDJ?.registerScorer;
      if (typeof origRegisterScorer === 'function') {
        window.OmniDeckAutoDJ.registerScorer = (id, fn) => {
          if (id) registeredScorerIds.add(String(id));
          return origRegisterScorer.call(window.OmniDeckAutoDJ, id, fn);
        };
      }

      const restoreRegister = () => {
        if (typeof origRegister === 'function') {
          window.OmniDeckPanels.registerPanel = origRegister;
        }
        if (typeof origRegisterInsert === 'function') {
          window.OmniDeckDSP.registerInsert = origRegisterInsert;
        }
        if (typeof origRegisterScorer === 'function') {
          window.OmniDeckAutoDJ.registerScorer = origRegisterScorer;
        }
      };

      const pluginMeta = Object.freeze({
        id: bundle.id,
        name: bundle.name,
        version: bundle.version,
        manifest: bundle.manifest
      });

      const errKey = `__odPluginErr_${bundle.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
      window.__odCurrentPlugin = pluginMeta;
      delete window[errKey];

      const sourceUrl = `//# sourceURL=omnideck-plugin://${bundle.id}/${bundle.main || 'index.js'}`;
      const wrapped = `((plugin) => {\n  try {\n${bundle.js}\n  } catch (err) {\n    window[${JSON.stringify(errKey)}] = err?.message || String(err);\n    console.error(${JSON.stringify(`[OmniDeck Plugin "${bundle.id}"] Runtime error:`)}, err);\n  }\n})(window.__odCurrentPlugin);\n${sourceUrl}`;

      const blob = new Blob([wrapped], { type: 'text/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const scriptEl = document.createElement('script');
      scriptEl.src = blobUrl;
      scriptEl.dataset.omnideckPluginScript = bundle.id;

      const finish = (loadErr) => {
        URL.revokeObjectURL(blobUrl);
        delete window.__odCurrentPlugin;
        restoreRegister();

        const runtimeErr = window[errKey];
        delete window[errKey];
        const finalErr = loadErr || runtimeErr || null;

        if (finalErr) {
          if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
          if (scriptEl && scriptEl.parentNode) scriptEl.parentNode.removeChild(scriptEl);
          loadErrors.set(bundle.id, finalErr);
        } else {
          loadedPlugins.set(bundle.id, {
            manifest: bundle.manifest,
            panelIds: [...registeredPanelIds],
            insertIds: [...registeredInsertIds],
            scorerIds: [...registeredScorerIds],
            styleEl,
            scriptEl
          });
        }
        resolve();
      };

      scriptEl.onload = () => finish(null);
      scriptEl.onerror = () => finish('Failed to execute plugin script (check CSP or syntax).');
      document.head.appendChild(scriptEl);
    });
  }

  async function loadAllPlugins() {
    const api = window.deckBridge?.plugins;
    if (!api?.getEnabledBundles) return { loaded: [], errors: [] };

    clearInjectedPlugins();
    try {
      const res = await api.getEnabledBundles();
      const bundles = Array.isArray(res?.bundles) ? res.bundles : [];
      for (const bundle of bundles) {
        await runPluginBundle(bundle);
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
