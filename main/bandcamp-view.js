'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Manages the embedded Hybrid Web / Bandcamp WebContentsView inside Studio Deck,
 * including auto-send interception, userscript injection, cosmetic ad cleaning,
 * and pop-in / pop-out transitions.
 */
function createBandcampViewManager({
  WebContentsView,
  shell,
  baseDir,
  bandcampHome,
  getSharedWebPreferences,
  isBandcampUrl,
  resolveUserscriptInfo,
  webVideoEngine,
  maybeInjectYouTubeAdCleaner,
  getDeckWindow,
  getMainWindow,
  createDeckWindow,
  hideWindowSafely
}) {
  let bandcampView = null;
  let bandcampViewAttached = false;
  let autoSendWebVideos = true;
  let lastAutoSentVideoUrl = '';
  let lastAutoSentVideoAt = 0;

  function getView() {
    return bandcampView;
  }

  function sendState() {
    const deckWindow = getDeckWindow();
    if (!bandcampView || !deckWindow || deckWindow.isDestroyed()) return;
    const wc = bandcampView.webContents;
    if (!wc || wc.isDestroyed()) return;
    deckWindow.webContents.send('deck:bc-view-state', {
      url: wc.getURL() || bandcampHome,
      title: wc.getTitle() || 'Bandcamp',
      canGoBack: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(),
      canGoForward: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward(),
      loading: wc.isLoading()
    });
  }

  function ensureView() {
    const deckWindow = getDeckWindow();
    if (!deckWindow || deckWindow.isDestroyed()) return null;
    if (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
      if (!bandcampViewAttached) {
        deckWindow.contentView.addChildView(bandcampView);
        bandcampViewAttached = true;
      }
      return bandcampView;
    }

    bandcampView = new WebContentsView({
      webPreferences: {
        ...getSharedWebPreferences(),
        backgroundThrottling: false
      }
    });
    deckWindow.contentView.addChildView(bandcampView);
    bandcampViewAttached = true;
    bandcampView.setVisible(false);

    const wc = bandcampView.webContents;

    wc.on('did-finish-load', async () => {
      sendState();
      const curUrl = wc.getURL();
      maybeInjectYouTubeAdCleaner(wc, curUrl);
      if (!isBandcampUrl(curUrl)) return;
      const scriptInfo = resolveUserscriptInfo();
      if (!scriptInfo) return;
      try {
        const shimCode = fs.readFileSync(path.join(baseDir, 'gm-shim.js'), 'utf8');
        await wc.executeJavaScript(shimCode, true);
        await wc.executeJavaScript(scriptInfo.code, true);
        await wc.executeJavaScript('window.__bchEmbeddedInDeck = true;', true);
        const enhPath = path.join(baseDir, 'browser-enhancer.js');
        if (fs.existsSync(enhPath)) {
          const enhCode = fs.readFileSync(enhPath, 'utf8');
          await wc.executeJavaScript(enhCode, true);
        }
      } catch (err) {
        console.error('[EmbeddedBandcamp] Inject failed:', err);
      }
    });

    const pauseEmbeddedMedia = () => {
      try {
        if (wc && !wc.isDestroyed()) {
          wc.executeJavaScript(
            `(() => { document.querySelectorAll('video, audio').forEach((m) => { try { m.pause(); m.muted = true; } catch {} }); return true; })()`,
            true
          ).catch(() => {});
        }
      } catch {}
    };

    const maybeAutoInterceptWebVideo = (targetUrl, fromWillNavigate = false) => {
      const win = getDeckWindow();
      if (!autoSendWebVideos || !targetUrl || !webVideoEngine.isDirectWatchVideoUrl(targetUrl)) return false;
      if (!win || win.isDestroyed()) return false;
      const now = Date.now();
      if (targetUrl === lastAutoSentVideoUrl && now - lastAutoSentVideoAt < 2500) {
        pauseEmbeddedMedia();
        return true;
      }
      lastAutoSentVideoUrl = targetUrl;
      lastAutoSentVideoAt = now;
      pauseEmbeddedMedia();
      setTimeout(pauseEmbeddedMedia, 250);
      if (!fromWillNavigate) {
        try {
          const canBack = wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack();
          if (canBack) {
            if (wc.navigationHistory) wc.navigationHistory.goBack();
            else wc.goBack();
          }
        } catch {}
      }
      win.webContents.send('deck:web-auto-send', {
        url: targetUrl,
        switchToVideoTab: true
      });
      return true;
    };

    wc.on('will-navigate', (e, url) => {
      if (maybeAutoInterceptWebVideo(url, true)) {
        e.preventDefault();
      }
    });
    wc.on('did-start-loading', sendState);
    wc.on('did-stop-loading', sendState);
    wc.on('did-navigate', (_e, url) => {
      sendState();
      maybeAutoInterceptWebVideo(url, false);
    });
    wc.on('did-navigate-in-page', (_e, url) => {
      sendState();
      maybeInjectYouTubeAdCleaner(wc, url);
      maybeAutoInterceptWebVideo(url, false);
    });
    wc.on('page-title-updated', sendState);

    wc.setWindowOpenHandler(({ url }) => {
      if (maybeAutoInterceptWebVideo(url, true)) {
        return { action: 'deny' };
      }
      if (isBandcampUrl(url) || webVideoEngine.isKnownWebVideoUrl(url)) {
        wc.loadURL(url);
        return { action: 'deny' };
      }
      shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });

    deckWindow.once('closed', () => {
      bandcampViewAttached = false;
      if (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
        try { bandcampView.webContents.destroy(); } catch {}
      }
      bandcampView = null;
    });

    wc.loadURL(bandcampHome);
    return bandcampView;
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('deck:bc-view-set-autosend', (_e, enabled) => {
      autoSendWebVideos = Boolean(enabled);
      return { ok: true, enabled: autoSendWebVideos };
    });

    ipcMain.handle('deck:bc-view-get-autosend', () => {
      return { ok: true, enabled: autoSendWebVideos };
    });

    ipcMain.handle('deck:bc-view-set-bounds', (_e, opts = {}) => {
      const deckWindow = getDeckWindow();
      if (!deckWindow || deckWindow.isDestroyed()) return { ok: false };
      const visible = Boolean(opts.visible);
      if (!visible) {
        if (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
          bandcampView.setVisible(false);
        }
        return { ok: true, visible: false };
      }
      const view = ensureView();
      if (!view) return { ok: false };
      const x = Math.max(0, Math.round(Number(opts.x) || 0));
      const y = Math.max(0, Math.round(Number(opts.y) || 0));
      const width = Math.max(100, Math.round(Number(opts.width) || 400));
      const height = Math.max(100, Math.round(Number(opts.height) || 300));
      view.setBounds({ x, y, width, height });
      view.setVisible(true);
      sendState();
      return { ok: true, visible: true };
    });

    ipcMain.handle('deck:bc-view-nav', (_e, opts = {}) => {
      const view = ensureView();
      if (!view) return { ok: false };
      const wc = view.webContents;
      const action = String(opts.action || '');
      if (action === 'back') {
        if (wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack()) {
          if (wc.navigationHistory) wc.navigationHistory.goBack();
          else wc.goBack();
        }
      } else if (action === 'forward') {
        if (wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward()) {
          if (wc.navigationHistory) wc.navigationHistory.goForward();
          else wc.goForward();
        }
      } else if (action === 'reload') {
        wc.reload();
      } else if (action === 'home') {
        wc.loadURL(bandcampHome);
      } else if (action === 'youtube') {
        wc.loadURL('https://www.youtube.com/');
      } else if (action === 'ytmusic') {
        wc.loadURL('https://music.youtube.com/');
      } else if (action === 'vimeo') {
        wc.loadURL('https://vimeo.com/watch');
      } else if (action === 'url' && opts.url) {
        const target = webVideoEngine.normalizeNavInput(opts.url);
        if (target) wc.loadURL(target);
      }
      return { ok: true };
    });

    ipcMain.handle('deck:bc-view-pause-media', async () => {
      if (!bandcampView || !bandcampView.webContents || bandcampView.webContents.isDestroyed()) {
        return { ok: false };
      }
      try {
        await bandcampView.webContents.executeJavaScript(
          `(() => { document.querySelectorAll('video, audio').forEach((m) => { try { m.pause(); } catch {} }); return true; })()`,
          true
        );
        return { ok: true };
      } catch {
        return { ok: false };
      }
    });

    ipcMain.handle('deck:bc-view-get-url', () => {
      if (!bandcampView || !bandcampView.webContents || bandcampView.webContents.isDestroyed()) {
        return { ok: false, url: '' };
      }
      return {
        ok: true,
        url: bandcampView.webContents.getURL() || '',
        title: bandcampView.webContents.getTitle() || ''
      };
    });

    ipcMain.handle('bc:pop-in-to-deck', () => {
      const mainWindow = getMainWindow();
      const url = (mainWindow && !mainWindow.isDestroyed())
        ? (mainWindow.webContents.getURL() || bandcampHome)
        : bandcampHome;
      if (mainWindow && !mainWindow.isDestroyed()) {
        hideWindowSafely(mainWindow);
      }
      let deckWindow = getDeckWindow();
      if (!deckWindow || deckWindow.isDestroyed()) {
        createDeckWindow();
        deckWindow = getDeckWindow();
      }
      if (deckWindow && !deckWindow.isDestroyed()) {
        if (deckWindow.isMinimized()) deckWindow.restore();
        deckWindow.show();
        deckWindow.focus();
        const view = ensureView();
        if (view && url && isBandcampUrl(url) && view.webContents.getURL() !== url) {
          view.webContents.loadURL(url);
        }
        deckWindow.webContents.send('deck:activate-bandcamp-tab');
      }
      return { ok: true, url };
    });

    ipcMain.handle('deck:bc-view-popout', () => {
      const url = (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed())
        ? (bandcampView.webContents.getURL() || bandcampHome)
        : bandcampHome;
      if (bandcampView) bandcampView.setVisible(false);
      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        if (url && isBandcampUrl(url) && mainWindow.webContents.getURL() !== url) {
          mainWindow.loadURL(url);
        }
      }
      return { ok: true, url };
    });
  }

  return {
    getView,
    sendState,
    ensureView,
    registerIpc
  };
}

module.exports = { createBandcampViewManager };
