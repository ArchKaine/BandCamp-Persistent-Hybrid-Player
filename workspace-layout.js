/* ============================================================================
 * OmniDeck Studio v5 — Blender-Style BSP Workspace Layout Engine
 * Dependency-free recursive Binary Space Partitioning with zero-reset DOM
 * reparenting, resizable gutters, corner-drag splitting, and Mini-Bar polish.
 * ============================================================================ */
(() => {
  const STORAGE_KEY = 'omnideck.v5.workspaces.v2';
  const PREV_STORAGE_KEY = 'omnideck.v5.workspaces.v1';

  const VIEWS = [
    { id: 'eq',       label: '10-Band EQ',        elId: 'eq-panel',       btnId: 'eq-toggle-btn',       pref: 'compact', builtin: true },
    { id: 'queue',    label: 'Queue',             elId: 'queue-panel',    btnId: 'queue-toggle-btn',    pref: 'compact', builtin: true },
    { id: 'library',  label: 'Media Library',     elId: 'library-panel',  btnId: 'library-toggle-btn',  pref: 'wide',    builtin: true },
    { id: 'analysis', label: 'Analysis & Meters', elId: 'analysis-panel', btnId: 'analysis-toggle-btn', pref: 'wide',    builtin: true },
    { id: 'lyrics',   label: 'Lyrics',            elId: 'lyrics-panel',   btnId: 'lyrics-toggle-btn',   pref: 'tall',    builtin: true },
    { id: 'video',    label: 'Video',             elId: 'video-panel',    btnId: 'video-toggle-btn',    pref: 'wide',    builtin: true }
  ];
  const VIEW_MAP = new Map(VIEWS.map((v) => [v.id, v]));
  const pendingPanels = [];
  let panelApiBridge = null;

  window.OmniDeckPanels = {
    registerPanel(def) {
      if (!def || !def.id || !def.label) {
        throw new Error('registerPanel requires { id, label }');
      }
      if (panelApiBridge) return panelApiBridge.registerPanel(def);
      pendingPanels.push(def);
      return () => window.OmniDeckPanels.unregisterPanel(def.id);
    },
    unregisterPanel(id) {
      if (panelApiBridge) return panelApiBridge.unregisterPanel(id);
      const idx = pendingPanels.findIndex((p) => p.id === id);
      if (idx >= 0) pendingPanels.splice(idx, 1);
      return true;
    },
    openPanel(id) {
      return panelApiBridge ? panelApiBridge.openPanel(id) : false;
    },
    closePanel(id) {
      return panelApiBridge ? panelApiBridge.closePanel(id) : false;
    },
    activateWorkspace(id) {
      return panelApiBridge ? panelApiBridge.activateWorkspace(id) : false;
    },
    listWorkspaces() {
      return panelApiBridge ? panelApiBridge.listWorkspaces() : [];
    },
    listPanels() {
      return VIEWS.map((v) => ({
        id: v.id,
        label: v.label,
        pref: v.pref || 'wide',
        builtin: Boolean(v.builtin)
      }));
    }
  };

  let uidCounter = 1;
  const uid = () => `ws_${Date.now().toString(36)}_${uidCounter++}`;

  function leaf(view, opts = {}) {
    return { type: 'leaf', id: uid(), view, locked: Boolean(opts.locked) };
  }
  function split(dir, ratio, a, b) {
    return { type: 'split', id: uid(), dir, ratio, a, b };
  }

  function defaultWorkspaces() {
    return [
      { id: 'classic', name: 'Classic', builtin: true, mode: 'classic', tree: null },
      {
        id: 'studio',
        name: 'Studio',
        builtin: true,
        mode: 'bsp',
        // Top: EQ (left) + Queue (right); Middle: Media Library (full width); Bottom: Analyzer (full width, locked)
        tree: split('v', 0.72,
          split('v', 0.38,
            split('h', 0.5, leaf('eq'), leaf('queue')),
            leaf('library')
          ),
          leaf('analysis', { locked: true })
        )
      },
      {
        id: 'library',
        name: 'Library',
        builtin: true,
        mode: 'bsp',
        tree: split('v', 0.6,
          leaf('library'),
          split('h', 0.5, leaf('queue'), leaf('eq'))
        )
      },
      {
        id: 'focus',
        name: 'Focus',
        builtin: true,
        mode: 'bsp',
        tree: split('h', 0.58,
          split('v', 0.58, leaf('queue'), leaf('eq')),
          leaf('lyrics')
        )
      },
      {
        id: 'video',
        name: 'Video',
        builtin: true,
        mode: 'bsp',
        tree: split('h', 0.68,
          leaf('video'),
          split('v', 0.56, leaf('queue'), leaf('eq'))
        )
      },
      {
        id: 'bandcamp',
        name: 'Web / BC',
        builtin: true,
        mode: 'bandcamp',
        tree: null
      }
    ];
  }

  function cloneTree(node) {
    if (!node) return null;
    if (node.type === 'leaf') {
      return { type: 'leaf', id: uid(), view: node.view, locked: Boolean(node.locked) };
    }
    return {
      type: 'split',
      id: uid(),
      dir: node.dir === 'v' ? 'v' : 'h',
      ratio: Math.min(0.85, Math.max(0.15, Number(node.ratio) || 0.5)),
      a: cloneTree(node.a),
      b: cloneTree(node.b)
    };
  }

  function loadState() {
    const defaults = defaultWorkspaces();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.workspaces) && parsed.workspaces.length) {
          if (!parsed.workspaces.some((w) => w.id === 'video')) {
            const vidDef = defaults.find((w) => w.id === 'video');
            if (vidDef) {
              const bcIdx = parsed.workspaces.findIndex((w) => w.id === 'bandcamp');
              if (bcIdx >= 0) parsed.workspaces.splice(bcIdx, 0, vidDef);
              else parsed.workspaces.push(vidDef);
            }
          }
          const existingBc = parsed.workspaces.find((w) => w.id === 'bandcamp');
          if (!existingBc) {
            const bcDef = defaults.find((w) => w.id === 'bandcamp');
            if (bcDef) parsed.workspaces.push(bcDef);
          } else if (existingBc.builtin && existingBc.name === 'Bandcamp') {
            existingBc.name = 'Web / BC';
          }
          return {
            activeId: parsed.activeId || 'classic',
            workspaces: parsed.workspaces
          };
        }
      }
      // Migrate custom tabs from v1 while refreshing built-in presets to v2 defaults
      const prevRaw = localStorage.getItem(PREV_STORAGE_KEY);
      if (prevRaw) {
        const prev = JSON.parse(prevRaw);
        const customs = Array.isArray(prev?.workspaces) ? prev.workspaces.filter((w) => !w.builtin) : [];
        const merged = [...defaults, ...customs];
        const activeId = merged.some((w) => w.id === prev?.activeId) ? prev.activeId : 'classic';
        return { activeId, workspaces: merged };
      }
      return { activeId: 'classic', workspaces: defaults };
    } catch {
      return { activeId: 'classic', workspaces: defaults };
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function collectLeaves(node, out = []) {
    if (!node) return out;
    if (node.type === 'leaf') out.push(node);
    else {
      collectLeaves(node.a, out);
      collectLeaves(node.b, out);
    }
    return out;
  }

  function replaceNode(root, targetId, replacement) {
    if (!root) return root;
    if (root.id === targetId) return replacement;
    if (root.type === 'split') {
      return {
        ...root,
        a: replaceNode(root.a, targetId, replacement),
        b: replaceNode(root.b, targetId, replacement)
      };
    }
    return root;
  }

  function removeLeaf(root, targetId) {
    if (!root || root.type === 'leaf') return root;
    if (root.a.id === targetId) return root.b;
    if (root.b.id === targetId) return root.a;
    const nextA = removeLeaf(root.a, targetId);
    const nextB = removeLeaf(root.b, targetId);
    if (nextA !== root.a || nextB !== root.b) {
      return { ...root, a: nextA, b: nextB };
    }
    return root;
  }

  function initWorkspaceEngine() {
    const appEl = document.getElementById('app');
    const titlebar = document.getElementById('titlebar');
    const mainBody = document.getElementById('main-body');
    if (!appEl || !titlebar || !mainBody) return;

    // Record each panel's original DOM anchor for lossless Classic restoration
    const panelElements = new Map();
    const originalAnchors = new Map();
    for (const v of VIEWS) {
      const el = document.getElementById(v.elId);
      if (el) {
        panelElements.set(v.id, el);
        originalAnchors.set(v.id, {
          parent: el.parentNode,
          nextSibling: el.nextSibling,
          wasHidden: el.hidden
        });
      }
    }

    // Hidden parking container for panels not mounted in the active BSP tree
    const parking = document.createElement('div');
    parking.id = 'ws-parking';
    parking.hidden = true;
    document.body.appendChild(parking);

    // Workspace topbar (inserted right under #titlebar)
    const topbar = document.createElement('nav');
    topbar.className = 'ws-topbar no-drag';
    topbar.id = 'ws-topbar';
    topbar.innerHTML = `
      <div class="ws-tabs" id="ws-tabs"></div>
      <div class="ws-actions">
        <button class="ws-action-btn" id="ws-add-btn" title="Duplicate active workspace into a new custom tab">+ Tab</button>
        <button class="ws-action-btn" id="ws-reset-btn" title="Reset active workspace layout to default">↺ Reset</button>
      </div>
    `;
    titlebar.insertAdjacentElement('afterend', topbar);

    // BSP root container (inserted inside #main-body right after .transport)
    const wsRoot = document.createElement('div');
    wsRoot.className = 'ws-root';
    wsRoot.id = 'workspace-root';
    const transport = mainBody.querySelector('.transport');
    if (transport) transport.insertAdjacentElement('afterend', wsRoot);
    else mainBody.appendChild(wsRoot);

    let state = loadState();
    let activeCtxMenu = null;

    function closeCtxMenu() {
      if (activeCtxMenu) {
        activeCtxMenu.remove();
        activeCtxMenu = null;
      }
    }
    document.addEventListener('pointerdown', (e) => {
      if (activeCtxMenu && !activeCtxMenu.contains(e.target)) closeCtxMenu();
    });

    function getActiveWorkspace() {
      return state.workspaces.find((w) => w.id === state.activeId) || state.workspaces[0];
    }

    function pickUnusedView(tree) {
      const used = new Set(collectLeaves(tree).map((l) => l.view));
      const free = VIEWS.find((v) => !used.has(v.id));
      return free ? free.id : null;
    }

    function syncToggleButtons(views) {
      const mounted = new Set((views || []).filter(Boolean));
      for (const v of VIEWS) {
        const btn = v.btnId ? document.getElementById(v.btnId) : null;
        if (btn) btn.classList.toggle('active', mounted.has(v.id));
      }
    }

    function emitWorkspaceViews(mode, views) {
      const list = Array.from(new Set((views || []).filter(Boolean)));
      syncToggleButtons(list);
      window.dispatchEvent(new CustomEvent('omnideck:workspace-views', {
        detail: { mode, views: list }
      }));
    }

    function restoreClassicDom() {
      document.body.classList.remove('ws-bsp-active');
      wsRoot.innerHTML = '';
      for (const v of VIEWS) {
        const el = panelElements.get(v.id);
        const anchor = originalAnchors.get(v.id);
        if (!el || !anchor || !anchor.parent) continue;
        if (anchor.nextSibling && anchor.nextSibling.parentNode === anchor.parent) {
          anchor.parent.insertBefore(el, anchor.nextSibling);
        } else {
          anchor.parent.appendChild(el);
        }
        el.hidden = anchor.wasHidden;
      }
      if (typeof closeLyricsPopoutState === 'function') closeLyricsPopoutState();
      const visibleViews = VIEWS
        .filter((v) => {
          const el = panelElements.get(v.id);
          return el && !el.hidden;
        })
        .map((v) => v.id);
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
        emitWorkspaceViews('classic', visibleViews);
      });
    }

    function renderTabs() {
      const tabsEl = topbar.querySelector('#ws-tabs');
      tabsEl.innerHTML = '';
      for (const ws of state.workspaces) {
        const btn = document.createElement('button');
        btn.className = 'ws-tab' + (ws.id === state.activeId ? ' active' : '');
        btn.textContent = ws.name;
        btn.addEventListener('click', () => switchWorkspace(ws.id));
        if (!ws.builtin) {
          const x = document.createElement('span');
          x.className = 'ws-tab-close';
          x.textContent = '×';
          x.title = 'Delete custom workspace';
          x.addEventListener('click', (e) => {
            e.stopPropagation();
            state.workspaces = state.workspaces.filter((w) => w.id !== ws.id);
            if (state.activeId === ws.id) state.activeId = 'classic';
            saveState(state);
            renderAll();
          });
          btn.appendChild(x);
        }
        tabsEl.appendChild(btn);
      }
    }

    function showGutterMenu(e, splitNode, ws) {
      e.preventDefault();
      closeCtxMenu();
      const menu = document.createElement('div');
      menu.className = 'ws-ctx-menu';
      const items = [
        { label: 'Equalize (50 / 50)', fn: () => { splitNode.ratio = 0.5; } },
        { label: 'Swap Panes', fn: () => { const tmp = splitNode.a; splitNode.a = splitNode.b; splitNode.b = tmp; } },
        {
          label: splitNode.dir === 'h' ? 'Flip to Top / Bottom' : 'Flip to Left / Right',
          fn: () => { splitNode.dir = splitNode.dir === 'h' ? 'v' : 'h'; }
        }
      ];
      for (const it of items) {
        const b = document.createElement('button');
        b.textContent = it.label;
        b.addEventListener('click', () => {
          it.fn();
          closeCtxMenu();
          saveState(state);
          renderWorkspaceTree(ws);
        });
        menu.appendChild(b);
      }
      menu.style.left = `${Math.min(window.innerWidth - 170, e.clientX)}px`;
      menu.style.top = `${Math.min(window.innerHeight - 110, e.clientY)}px`;
      document.body.appendChild(menu);
      activeCtxMenu = menu;
    }

    function startCornerSplit(e, leafNode, leafEl, ws) {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const rect = leafEl.getBoundingClientRect();
      const preview = document.createElement('div');
      preview.className = 'ws-split-preview';
      leafEl.appendChild(preview);

      let splitDir = null;

      function onMove(ev) {
        const dx = startX - ev.clientX; // dragging left into pane
        const dy = ev.clientY - startY; // dragging down into pane
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) {
          preview.style.display = 'none';
          splitDir = null;
          return;
        }
        preview.style.display = 'block';
        if (Math.abs(dx) >= Math.abs(dy)) {
          splitDir = 'h';
          preview.style.top = '26px';
          preview.style.bottom = '4px';
          preview.style.left = '50%';
          preview.style.right = '4px';
        } else {
          splitDir = 'v';
          preview.style.top = '50%';
          preview.style.bottom = '4px';
          preview.style.left = '4px';
          preview.style.right = '4px';
        }
      }

      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        preview.remove();
        if (splitDir) {
          const nextView = pickUnusedView(ws.tree);
          ws.tree = replaceNode(ws.tree, leafNode.id, split(splitDir, 0.5, leafNode, leaf(nextView)));
          saveState(state);
          renderWorkspaceTree(ws);
        }
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }

    function buildNodeDom(node, ws, totalLeaves) {
      if (node.type === 'leaf') {
        const isLocked = Boolean(node.locked);
        const leafEl = document.createElement('div');
        leafEl.className = 'ws-leaf' + (isLocked ? ' ws-locked' : '');
        leafEl.dataset.leafId = node.id;

        const header = document.createElement('div');
        header.className = 'ws-leaf-header';

        const select = document.createElement('select');
        select.className = 'ws-view-select';
        select.disabled = isLocked;
        select.title = isLocked ? 'Pane is locked — click 🔒 to unlock' : 'Switch panel view';
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '— Pick View —';
        if (!node.view) emptyOpt.selected = true;
        select.appendChild(emptyOpt);

        for (const v of VIEWS) {
          const opt = document.createElement('option');
          opt.value = v.id;
          opt.textContent = v.label;
          if (node.view === v.id) opt.selected = true;
          select.appendChild(opt);
        }

        select.addEventListener('change', () => {
          if (node.locked) return;
          const chosen = select.value || null;
          if (chosen) {
            const other = collectLeaves(ws.tree).find((l) => l.id !== node.id && l.view === chosen);
            if (other) {
              if (other.locked) {
                select.value = node.view || '';
                const lockedEl = wsRoot.querySelector(`[data-leaf-id="${other.id}"]`);
                if (lockedEl) {
                  lockedEl.classList.remove('ws-locked-flash');
                  void lockedEl.offsetWidth;
                  lockedEl.classList.add('ws-locked-flash');
                }
                return;
              }
              other.view = node.view; // Swap cleanly so DOM nodes never duplicate
            }
          }
          node.view = chosen;
          saveState(state);
          renderWorkspaceTree(ws);
        });

        const tools = document.createElement('div');
        tools.className = 'ws-leaf-tools';

        const btnLock = document.createElement('button');
        btnLock.className = 'ws-leaf-btn ws-lock-btn' + (isLocked ? ' locked' : '');
        btnLock.textContent = isLocked ? '🔒' : '🔓';
        btnLock.title = isLocked ? 'Unlock pane (allow resize, split, or close)' : 'Lock pane position and size';
        btnLock.addEventListener('click', () => {
          node.locked = !node.locked;
          saveState(state);
          renderWorkspaceTree(ws);
        });

        const btnH = document.createElement('button');
        btnH.className = 'ws-leaf-btn';
        btnH.textContent = '◫';
        btnH.title = 'Split Left / Right';
        btnH.disabled = isLocked;
        btnH.addEventListener('click', () => {
          if (node.locked) return;
          const nextView = pickUnusedView(ws.tree);
          ws.tree = replaceNode(ws.tree, node.id, split('h', 0.5, node, leaf(nextView)));
          saveState(state);
          renderWorkspaceTree(ws);
        });

        const btnV = document.createElement('button');
        btnV.className = 'ws-leaf-btn';
        btnV.textContent = '⬓';
        btnV.title = 'Split Top / Bottom';
        btnV.disabled = isLocked;
        btnV.addEventListener('click', () => {
          if (node.locked) return;
          const nextView = pickUnusedView(ws.tree);
          ws.tree = replaceNode(ws.tree, node.id, split('v', 0.5, node, leaf(nextView)));
          saveState(state);
          renderWorkspaceTree(ws);
        });

        const btnClose = document.createElement('button');
        btnClose.className = 'ws-leaf-btn';
        btnClose.textContent = '×';
        btnClose.title = 'Close / Join pane';
        btnClose.disabled = isLocked || totalLeaves <= 1;
        btnClose.addEventListener('click', () => {
          if (node.locked || totalLeaves <= 1) return;
          ws.tree = removeLeaf(ws.tree, node.id);
          saveState(state);
          renderWorkspaceTree(ws);
        });

        const grip = document.createElement('div');
        grip.className = 'ws-corner-grip';
        grip.title = 'Drag inward to split pane (Blender style)';
        if (isLocked) grip.hidden = true;
        grip.addEventListener('pointerdown', (e) => {
          if (node.locked) return;
          startCornerSplit(e, node, leafEl, ws);
        });

        tools.append(btnLock, btnH, btnV, btnClose, grip);
        header.append(select, tools);

        const body = document.createElement('div');
        body.className = 'ws-leaf-body';

        const panelEl = node.view ? panelElements.get(node.view) : null;
        if (panelEl) {
          panelEl.hidden = false;
          body.appendChild(panelEl);
        } else {
          const empty = document.createElement('div');
          empty.className = 'ws-empty-pane';
          empty.textContent = 'Choose a module from the top-left dropdown.';
          body.appendChild(empty);
        }

        leafEl.append(header, body);
        return leafEl;
      }

      // Split node
      const splitEl = document.createElement('div');
      splitEl.className = `ws-split ws-dir-${node.dir}`;

      const branchA = document.createElement('div');
      branchA.className = 'ws-branch';
      branchA.style.flex = `${node.ratio} 1 0%`;
      branchA.appendChild(buildNodeDom(node.a, ws, totalLeaves));

      const gutterLocked = (node.a.type === 'leaf' && node.a.locked) || (node.b.type === 'leaf' && node.b.locked);
      const gutter = document.createElement('div');
      gutter.className = 'ws-gutter' + (gutterLocked ? ' ws-gutter-locked' : '');
      gutter.title = gutterLocked
        ? 'Border locked by adjacent pane — click 🔒 to unlock'
        : 'Drag to resize · Right-click for split options';

      const branchB = document.createElement('div');
      branchB.className = 'ws-branch';
      branchB.style.flex = `${1 - node.ratio} 1 0%`;
      branchB.appendChild(buildNodeDom(node.b, ws, totalLeaves));

      gutter.addEventListener('contextmenu', (e) => {
        if (gutterLocked) return;
        showGutterMenu(e, node, ws);
      });
      gutter.addEventListener('pointerdown', (e) => {
        if (gutterLocked || e.button !== 0) return;
        e.preventDefault();
        gutter.classList.add('dragging');
        const rect = splitEl.getBoundingClientRect();
        const isNarrow = wsRoot.classList.contains('ws-narrow');
        const effectiveDir = (isNarrow && node.dir === 'h') ? 'v' : node.dir;

        function onMove(ev) {
          const pos = effectiveDir === 'h'
            ? (ev.clientX - rect.left) / Math.max(1, rect.width)
            : (ev.clientY - rect.top) / Math.max(1, rect.height);
          node.ratio = Math.min(0.85, Math.max(0.15, pos));
          branchA.style.flex = `${node.ratio} 1 0%`;
          branchB.style.flex = `${1 - node.ratio} 1 0%`;
          window.dispatchEvent(new Event('resize'));
        }

        function onUp() {
          gutter.classList.remove('dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          saveState(state);
          window.dispatchEvent(new Event('resize'));
        }

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      splitEl.append(branchA, gutter, branchB);
      return splitEl;
    }

    if (!window.__wsBcActivateWired && window.deckBridge?.bandcampView?.onActivate) {
      window.__wsBcActivateWired = true;
      window.deckBridge.bandcampView.onActivate(() => {
        const bcWs = state.workspaces.find((w) => w.id === 'bandcamp');
        if (!bcWs) return;
        state.activeId = bcWs.id;
        saveState(state);
        renderTabs();
        renderWorkspaceTree(bcWs);
      });
    }

    let bcResizeObserver = null;
    let bcModalObserver = null;
    let bcHostEl = null;

    function hideBandcampView() {
      if (bcResizeObserver) { bcResizeObserver.disconnect(); bcResizeObserver = null; }
      if (bcModalObserver) { bcModalObserver.disconnect(); bcModalObserver = null; }
      bcHostEl = null;
      window.deckBridge?.bandcampView?.setBounds({ visible: false }).catch(() => {});
    }

    function syncBandcampBounds() {
      if (!bcHostEl || !window.deckBridge?.bandcampView) return;
      const modalOpen = Boolean(document.getElementById('find-art-backdrop') || document.querySelector('.prefs-backdrop:not([hidden]), .modal-backdrop:not([hidden]), .theater-overlay:not([hidden])'));
      if (modalOpen) {
        window.deckBridge.bandcampView.setBounds({ visible: false }).catch(() => {});
        return;
      }
      const r = bcHostEl.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) {
        window.deckBridge.bandcampView.setBounds({ visible: false }).catch(() => {});
        return;
      }
      window.deckBridge.bandcampView.setBounds({
        visible: true,
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height)
      }).catch(() => {});
    }

    function renderBandcampWorkspace() {
      document.body.classList.add('ws-bsp-active');
      const shell = document.createElement('div');
      shell.className = 'ws-bc-shell';

      const bar = document.createElement('div');
      bar.className = 'ws-bc-toolbar';

      const mkBtn = (txt, title, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ws-bc-btn';
        b.textContent = txt;
        b.title = title;
        b.addEventListener('click', onClick);
        return b;
      };

      const btnBack = mkBtn('←', 'Back', () => window.deckBridge?.bandcampView?.nav({ action: 'back' }));
      const btnFwd = mkBtn('→', 'Forward', () => window.deckBridge?.bandcampView?.nav({ action: 'forward' }));
      const btnReload = mkBtn('↻', 'Reload', () => window.deckBridge?.bandcampView?.nav({ action: 'reload' }));
      const btnBc = mkBtn('BC', 'Bandcamp Home', () => window.deckBridge?.bandcampView?.nav({ action: 'home' }));
      const btnYt = mkBtn('YT', 'YouTube', () => window.deckBridge?.bandcampView?.nav({ action: 'youtube' }));
      const btnYtMusic = mkBtn('YT Music', 'YouTube Music', () => window.deckBridge?.bandcampView?.nav({ action: 'ytmusic' }));
      const btnVimeo = mkBtn('Vimeo', 'Vimeo', () => window.deckBridge?.bandcampView?.nav({ action: 'vimeo' }));

      const urlInput = document.createElement('input');
      urlInput.type = 'text';
      urlInput.className = 'ws-bc-url-input';
      urlInput.placeholder = 'Enter URL (YouTube, Bandcamp, Vimeo, Twitch…) or search YouTube…';
      urlInput.value = 'https://bandcamp.com/';
      urlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const val = urlInput.value.trim();
          if (val) window.deckBridge?.bandcampView?.nav({ action: 'url', url: val });
          urlInput.blur();
        }
      });

      const sendCurrentPageToVideo = async (audioOnly = false) => {
        try { await window.deckBridge?.bandcampView?.pauseMedia?.(); } catch {}
        let targetUrl = urlInput.value.trim();
        try {
          const cur = await window.deckBridge?.bandcampView?.getCurrentUrl?.();
          if (cur?.ok && cur.url) targetUrl = cur.url;
        } catch {}
        if (!targetUrl) return;
        window.dispatchEvent(new CustomEvent('omnideck:send-web-url', {
          detail: { url: targetUrl, audioOnly: Boolean(audioOnly), switchToVideoTab: true }
        }));
      };

      let autoSendOn = true;
      const btnAutoSend = mkBtn('⚡ Auto-Send: ON', 'When ON, clicking any video on YouTube/Vimeo automatically opens it in OmniDeck Video Player with EQ & DSP', async () => {
        autoSendOn = !autoSendOn;
        btnAutoSend.textContent = autoSendOn ? '⚡ Auto-Send: ON' : 'Auto-Send: OFF';
        btnAutoSend.classList.toggle('accent', autoSendOn);
        try { await window.deckBridge?.bandcampView?.setAutoSend?.(autoSendOn); } catch {}
      });
      btnAutoSend.classList.add('accent');
      window.deckBridge?.bandcampView?.getAutoSend?.().then((r) => {
        if (r && typeof r.enabled === 'boolean') {
          autoSendOn = r.enabled;
          btnAutoSend.textContent = autoSendOn ? '⚡ Auto-Send: ON' : 'Auto-Send: OFF';
          btnAutoSend.classList.toggle('accent', autoSendOn);
        }
      }).catch(() => {});

      let adBlockOn = true;
      let adBlockCount = 0;
      const updateAdBlockBtn = (btn) => {
        if (!btn) return;
        btn.textContent = adBlockOn
          ? (adBlockCount > 0 ? `🛡 AdBlock: ON (${adBlockCount})` : '🛡 AdBlock: ON')
          : '🛡 AdBlock: OFF';
        btn.classList.toggle('accent', adBlockOn);
      };
      const btnAdBlock = mkBtn('🛡 AdBlock: ON', 'Built-in network + YouTube cosmetic Ad & Tracker Blocker (never blocks Bandcamp or media streams)', async () => {
        adBlockOn = !adBlockOn;
        updateAdBlockBtn(btnAdBlock);
        try {
          const r = await window.deckBridge?.bandcampView?.setAdBlock?.(adBlockOn);
          if (r && typeof r.enabled === 'boolean') {
            adBlockOn = r.enabled;
            adBlockCount = Number(r.blockedCount) || adBlockCount;
            updateAdBlockBtn(btnAdBlock);
          }
        } catch {}
      });
      btnAdBlock.classList.add('ws-bc-adblock-btn', 'accent');
      window.deckBridge?.bandcampView?.getAdBlock?.().then((r) => {
        if (r && typeof r.enabled === 'boolean') {
          adBlockOn = r.enabled;
          adBlockCount = Number(r.blockedCount) || 0;
          updateAdBlockBtn(btnAdBlock);
        }
      }).catch(() => {});

      const btnSendVideo = mkBtn('▶ Send to Video', 'Send current page/video to dedicated Video tab with full EQ & DSP', () => sendCurrentPageToVideo(false));
      const btnSendAudio = mkBtn('♪ Audio', 'Stream current page audio-only (Opus) through EQ & DSP', () => sendCurrentPageToVideo(true));

      const btnPop = mkBtn('↗ Pop Out', 'Open in separate Bandcamp window', async () => {
        await window.deckBridge?.bandcampView?.popOut();
        const studio = state.workspaces.find((w) => w.id === 'studio') || state.workspaces[0];
        if (studio) {
          state.activeId = studio.id;
          saveState(state);
          renderTabs();
          renderWorkspaceTree(studio);
        }
      });

      bar.append(btnBack, btnFwd, btnReload, btnBc, btnYt, btnYtMusic, btnVimeo, urlInput, btnAutoSend, btnAdBlock, btnSendVideo, btnSendAudio, btnPop);

      const host = document.createElement('div');
      host.className = 'ws-bc-host';
      host.id = 'ws-bc-host';

      shell.append(bar, host);
      wsRoot.appendChild(shell);
      bcHostEl = host;

      if (!window.__wsBcStateWired && window.deckBridge?.bandcampView?.onState) {
        window.__wsBcStateWired = true;
        window.deckBridge.bandcampView.onState((st) => {
          const uEl = wsRoot.querySelector('.ws-bc-url-input');
          if (uEl && st?.url && document.activeElement !== uEl) {
            uEl.value = st.url;
          }
        });
      }
      if (!window.__wsBcAdBlockWired && window.deckBridge?.bandcampView?.onAdBlockStats) {
        window.__wsBcAdBlockWired = true;
        window.deckBridge.bandcampView.onAdBlockStats((st) => {
          if (!st || typeof st !== 'object') return;
          const bEl = wsRoot.querySelector('.ws-bc-adblock-btn');
          if (!bEl) return;
          const on = Boolean(st.enabled);
          const cnt = Number(st.blockedCount) || 0;
          bEl.textContent = on ? (cnt > 0 ? `🛡 AdBlock: ON (${cnt})` : '🛡 AdBlock: ON') : '🛡 AdBlock: OFF';
          bEl.classList.toggle('accent', on);
        });
      }

      bcResizeObserver = new ResizeObserver(() => syncBandcampBounds());
      bcResizeObserver.observe(host);
      bcModalObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'childList') {
            syncBandcampBounds();
            return;
          }
          if (m.type === 'attributes' && m.target?.matches?.('.prefs-backdrop, .modal-backdrop, .theater-overlay, #find-art-backdrop')) {
            syncBandcampBounds();
            return;
          }
        }
      });
      bcModalObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });

      requestAnimationFrame(() => {
        syncBandcampBounds();
        emitWorkspaceViews('bandcamp', []);
      });
    }

    function renderWorkspaceTree(ws) {
      hideBandcampView();
      // Park all panels first and mark hidden so background rAF loops pause
      for (const el of panelElements.values()) {
        el.hidden = true;
        parking.appendChild(el);
      }
      wsRoot.innerHTML = '';
      if (ws && ws.mode === 'bandcamp') {
        syncPluginPanelLifecycles([], 'bandcamp');
        renderBandcampWorkspace();
        return;
      }
      if (!ws || ws.mode === 'classic' || !ws.tree) {
        syncPluginPanelLifecycles([], 'classic');
        restoreClassicDom();
        return;
      }
      document.body.classList.add('ws-bsp-active');
      const leaves = collectLeaves(ws.tree);
      wsRoot.appendChild(buildNodeDom(ws.tree, ws, leaves.length));
      const mountedViews = leaves.map((l) => l.view);
      if (window.__lyricsDetachedOpen && !mountedViews.includes('lyrics')) {
        mountedViews.push('lyrics');
      } else if (typeof syncLyricsPopoutMount === 'function' && syncLyricsPopoutMount(mountedViews)) {
        mountedViews.push('lyrics');
      }
      syncPluginPanelLifecycles(mountedViews, ws.id);
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
        emitWorkspaceViews('bsp', mountedViews);
      });
    }

    function switchWorkspace(id) {
      if (!state.workspaces.some((w) => w.id === id)) return;
      state.activeId = id;
      saveState(state);
      renderAll();
    }

    function renderAll() {
      renderTabs();
      renderWorkspaceTree(getActiveWorkspace());
    }

    // Topbar actions: + Tab and Reset
    topbar.querySelector('#ws-add-btn').addEventListener('click', () => {
      const cur = getActiveWorkspace();
      const baseTree = cur.mode === 'bsp' && cur.tree
        ? cloneTree(cur.tree)
        : cloneTree(defaultWorkspaces()[1].tree);
      const count = state.workspaces.filter((w) => !w.builtin).length + 1;
      const custom = {
        id: `custom_${Date.now().toString(36)}`,
        name: `Custom ${count}`,
        builtin: false,
        mode: 'bsp',
        tree: baseTree
      };
      state.workspaces.push(custom);
      state.activeId = custom.id;
      saveState(state);
      renderAll();
    });

    topbar.querySelector('#ws-reset-btn').addEventListener('click', () => {
      const cur = getActiveWorkspace();
      const fresh = defaultWorkspaces().find((w) => w.id === cur.id);
      if (fresh) {
        cur.tree = cloneTree(fresh.tree);
      } else {
        cur.tree = cloneTree(defaultWorkspaces()[1].tree);
      }
      saveState(state);
      renderAll();
    });

    // --- Floating Lyrics Pop-Out (does not alter BSP tree or Media Library) ---
    const LYRICS_POPOUT_KEY = 'omnideck.v5.lyricsPopout.v1';
    let lyricsPopoutOpen = false;
    let lyricsPopoutEl = null;
    let lyricsPopoutBody = null;

    function loadPopoutRect() {
      try {
        const raw = localStorage.getItem(LYRICS_POPOUT_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }

    function savePopoutRect() {
      if (!lyricsPopoutEl || lyricsPopoutEl.hidden) return;
      const r = lyricsPopoutEl.getBoundingClientRect();
      if (r.width < 180 || r.height < 160) return;
      try {
        localStorage.setItem(LYRICS_POPOUT_KEY, JSON.stringify({
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height)
        }));
      } catch { /* ignore */ }
    }

    function clampPopoutToViewport() {
      if (!lyricsPopoutEl || lyricsPopoutEl.hidden) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const r = lyricsPopoutEl.getBoundingClientRect();
      const w = Math.min(Math.max(240, r.width || 340), Math.max(240, vw - 24));
      const h = Math.min(Math.max(200, r.height || 460), Math.max(200, vh - 80));
      const left = Math.min(Math.max(8, r.left), Math.max(8, vw - w - 8));
      const top = Math.min(Math.max(44, r.top), Math.max(44, vh - h - 8));
      lyricsPopoutEl.style.width = `${Math.round(w)}px`;
      lyricsPopoutEl.style.height = `${Math.round(h)}px`;
      lyricsPopoutEl.style.left = `${Math.round(left)}px`;
      lyricsPopoutEl.style.top = `${Math.round(top)}px`;
      lyricsPopoutEl.style.right = 'auto';
    }

    function dockPopoutRight() {
      if (!lyricsPopoutEl) return;
      const w = Math.min(360, Math.max(260, Math.round(window.innerWidth * 0.34)));
      const h = Math.min(540, Math.max(280, window.innerHeight - 156));
      const left = Math.max(12, window.innerWidth - w - 14);
      const top = 128;
      lyricsPopoutEl.style.width = `${w}px`;
      lyricsPopoutEl.style.height = `${h}px`;
      lyricsPopoutEl.style.left = `${left}px`;
      lyricsPopoutEl.style.top = `${top}px`;
      lyricsPopoutEl.style.right = 'auto';
      savePopoutRect();
    }

    function ensureLyricsPopout() {
      if (lyricsPopoutEl) return lyricsPopoutEl;
      const box = document.createElement('div');
      box.id = 'ws-lyrics-popout';
      box.className = 'ws-lyrics-popout';
      box.hidden = true;

      const hdr = document.createElement('div');
      hdr.className = 'ws-popout-hdr';
      hdr.title = 'Drag to move Lyrics pop-out';

      const title = document.createElement('span');
      title.className = 'ws-popout-title';
      title.textContent = 'Lyrics';

      const acts = document.createElement('div');
      acts.className = 'ws-popout-acts';

      const dockBtn = document.createElement('button');
      dockBtn.type = 'button';
      dockBtn.className = 'ws-leaf-btn';
      dockBtn.textContent = '⇥';
      dockBtn.title = 'Snap to right edge';
      dockBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dockPopoutRight();
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ws-leaf-btn';
      closeBtn.textContent = '×';
      closeBtn.title = 'Close Lyrics pop-out (Esc)';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        lyricsPopoutOpen = false;
        const ws = getActiveWorkspace();
        if (ws && ws.mode === 'bsp') renderWorkspaceTree(ws);
        else closeLyricsPopoutState();
      });

      acts.append(dockBtn, closeBtn);
      hdr.append(title, acts);

      const body = document.createElement('div');
      body.className = 'ws-popout-body';

      box.append(hdr, body);
      document.body.appendChild(box);

      // Dragging via header
      hdr.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const startRect = box.getBoundingClientRect();
        box.classList.add('dragging');
        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          const maxL = Math.max(8, window.innerWidth - startRect.width - 8);
          const maxT = Math.max(44, window.innerHeight - 64);
          box.style.left = `${Math.round(Math.min(maxL, Math.max(8, startRect.left + dx)))}px`;
          box.style.top = `${Math.round(Math.min(maxT, Math.max(44, startRect.top + dy)))}px`;
          box.style.right = 'auto';
        };
        const onUp = () => {
          box.classList.remove('dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          savePopoutRect();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      box.addEventListener('pointerup', () => savePopoutRect());
      window.addEventListener('resize', () => clampPopoutToViewport());
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && lyricsPopoutOpen && !document.getElementById('find-art-backdrop')) {
          lyricsPopoutOpen = false;
          const ws = getActiveWorkspace();
          if (ws && ws.mode === 'bsp') renderWorkspaceTree(ws);
          else closeLyricsPopoutState();
        }
      });

      const saved = loadPopoutRect();
      if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        box.style.left = `${saved.left}px`;
        box.style.top = `${saved.top}px`;
        box.style.width = `${saved.width || 340}px`;
        box.style.height = `${saved.height || 460}px`;
        box.style.right = 'auto';
      } else {
        dockPopoutRight();
      }

      lyricsPopoutEl = box;
      lyricsPopoutBody = body;
      return box;
    }

    function closeLyricsPopoutState() {
      lyricsPopoutOpen = false;
      if (lyricsPopoutEl) lyricsPopoutEl.hidden = true;
    }

    function syncLyricsPopoutMount(mountedViews) {
      if (!lyricsPopoutOpen || mountedViews.includes('lyrics')) {
        if (lyricsPopoutEl) lyricsPopoutEl.hidden = true;
        return false;
      }
      const lyricsEl = panelElements.get('lyrics');
      if (!lyricsEl) return false;
      const box = ensureLyricsPopout();
      lyricsEl.hidden = false;
      lyricsPopoutBody.appendChild(lyricsEl);
      box.hidden = false;
      clampPopoutToViewport();
      return true;
    }

    function toggleViewInWorkspace(viewId) {
      const ws = getActiveWorkspace();
      if (!ws || ws.mode !== 'bsp' || !ws.tree) return false;

      if (viewId === 'lyrics') {
        const leaves = collectLeaves(ws.tree);
        const existingLeaf = leaves.find((l) => l.view === 'lyrics');
        if (!existingLeaf) {
          if (window.deckBridge?.openLyricsWindow) {
            if (!window.__wsDetachedCloseWired) {
              window.__wsDetachedCloseWired = true;
              window.deckBridge.onLyricsWindowClosed?.(() => {
                window.__lyricsDetachedOpen = false;
                const cur = getActiveWorkspace();
                if (cur && cur.mode === 'bsp') renderWorkspaceTree(cur);
              });
            }
            if (window.__lyricsDetachedOpen) {
              window.__lyricsDetachedOpen = false;
              window.deckBridge.closeLyricsWindow();
            } else {
              window.__lyricsDetachedOpen = true;
              window.deckBridge.openLyricsWindow();
            }
            renderWorkspaceTree(ws);
            return true;
          }
          lyricsPopoutOpen = !lyricsPopoutOpen;
          renderWorkspaceTree(ws);
          return true;
        }
      }

      const leaves = collectLeaves(ws.tree);
      const existing = leaves.find((l) => l.view === viewId);
      if (existing) {
        if (existing.locked) {
          const lockedEl = wsRoot.querySelector(`[data-leaf-id="${existing.id}"]`);
          if (lockedEl) {
            lockedEl.classList.remove('ws-locked-flash');
            void lockedEl.offsetWidth;
            lockedEl.classList.add('ws-locked-flash');
          }
          return true;
        }
        if (leaves.length > 1) {
          ws.tree = removeLeaf(ws.tree, existing.id);
        } else {
          existing.view = null;
        }
      } else {
        const emptyLeaf = leaves.find((l) => !l.view && !l.locked);
        if (emptyLeaf) {
          emptyLeaf.view = viewId;
        } else {
          const hasLocked = (n) => !n ? false : (n.type === 'leaf' ? Boolean(n.locked) : (hasLocked(n.a) || hasLocked(n.b)));
          const splitRespectingLocks = (n, dir, ratio, newLeaf) => {
            if (!n) return newLeaf;
            if (n.type === 'split') {
              const aLocked = hasLocked(n.a);
              const bLocked = hasLocked(n.b);
              if (bLocked && !aLocked) return { ...n, a: splitRespectingLocks(n.a, dir, ratio, newLeaf) };
              if (aLocked && !bLocked) return { ...n, b: splitRespectingLocks(n.b, dir, ratio, newLeaf) };
            }
            return split(dir, ratio, n, newLeaf);
          };

          const pref = VIEW_MAP.get(viewId)?.pref || 'compact';
          if (pref === 'wide') {
            const ratio = viewId === 'analysis' ? 0.72 : 0.45;
            ws.tree = splitRespectingLocks(ws.tree, 'v', ratio, leaf(viewId));
          } else if (pref === 'tall') {
            ws.tree = splitRespectingLocks(ws.tree, 'h', 0.62, leaf(viewId));
          } else {
            // Compact/snug: pair side-by-side with another open compact pane if available
            const compactPeer = leaves.find((l) => !l.locked && VIEW_MAP.get(l.view)?.pref === 'compact');
            if (compactPeer) {
              ws.tree = replaceNode(ws.tree, compactPeer.id, split('h', 0.5, compactPeer, leaf(viewId)));
            } else {
              const unlocked = leaves.filter((l) => !l.locked);
              if (unlocked.length) {
                const target = unlocked[unlocked.length - 1];
                ws.tree = replaceNode(ws.tree, target.id, split('v', 0.62, target, leaf(viewId)));
              } else {
                ws.tree = split('v', 0.42, leaf(viewId), ws.tree);
              }
            }
          }
        }
      }

      saveState(state);
      renderWorkspaceTree(ws);
      return true;
    }

    // Intercept transport toggle buttons in BSP mode (capture phase so Classic stays untouched)
    for (const v of VIEWS) {
      const btn = v.btnId ? document.getElementById(v.btnId) : null;
      if (!btn) continue;
      btn.addEventListener('click', (e) => {
        const ws = getActiveWorkspace();
        if (!ws || ws.mode !== 'bsp') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleViewInWorkspace(v.id);
      }, true);
    }

    // Intercept panel toggle shortcuts in BSP mode (E, L, Ctrl+L, Ctrl+Y, Shift+A)
    window.addEventListener('keydown', (e) => {
      const ws = getActiveWorkspace();
      if (!ws || ws.mode !== 'bsp') return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) {
        return;
      }
      const key = (e.key || '').toLowerCase();
      let viewId = null;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && key === 'e') viewId = 'eq';
      else if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && key === 'l') viewId = 'queue';
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 'l') viewId = 'library';
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 'y') viewId = 'lyrics';
      else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.shiftKey && key === 'a') viewId = 'analysis';

      if (viewId) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleViewInWorkspace(viewId);
      }
    }, true);

    // Alt+1..5 workspace shortcuts
    window.addEventListener('keydown', (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) {
        return;
      }
      let num = Number(e.key);
      if (!(Number.isInteger(num) && num >= 1 && num <= 9)) {
        if (e.key === 'Dead' || (e.key && e.key.length === 1 && e.key.charCodeAt(0) > 127)) {
          const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
          if (m) num = Number(m[1]);
        }
      }
      const idx = num - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < state.workspaces.length) {
        e.preventDefault();
        switchWorkspace(state.workspaces[idx].id);
      }
    });

    // Narrow-window responsive guard
    const ro = new ResizeObserver((entries) => {
      for (const ent of entries) {
        wsRoot.classList.toggle('ws-narrow', ent.contentRect.width > 0 && ent.contentRect.width < 640);
      }
    });
    ro.observe(wsRoot);

    // Mouse-wheel volume control over the 48px Mini-Bar windowshade
    const shadeBar = document.getElementById('shade-bar');
    const shadeVol = document.getElementById('shade-vol');
    if (shadeBar && shadeVol) {
      shadeBar.addEventListener('wheel', (e) => {
        if (!e.deltaY || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
        e.preventDefault();
        const step = e.deltaY < 0 ? 0.04 : -0.04;
        const next = Math.min(1, Math.max(0, (parseFloat(shadeVol.value) || 0) + step));
        shadeVol.value = next.toFixed(2);
        shadeVol.dispatchEvent(new Event('input', { bubbles: true }));
      }, { passive: false });
    }

    const mountedPlugins = new Map(); // id -> { el, ro }

    function syncPluginPanelLifecycles(mountedViews, workspaceId) {
      const activeSet = new Set(mountedViews || []);
      // Unmount panels no longer visible
      for (const [id, entry] of [...mountedPlugins.entries()]) {
        if (!activeSet.has(id)) {
          if (entry.ro) { try { entry.ro.disconnect(); } catch {} }
          const def = VIEW_MAP.get(id);
          if (def && typeof def.unmount === 'function') {
            try { def.unmount(entry.el); } catch (err) { console.warn('[Panels] unmount error:', id, err); }
          }
          mountedPlugins.delete(id);
        }
      }
      // Mount newly visible plugin panels
      for (const id of activeSet) {
        const def = VIEW_MAP.get(id);
        if (!def || def.builtin || mountedPlugins.has(id)) continue;
        const el = panelElements.get(id);
        if (!el) continue;
        if (typeof def.mount === 'function') {
          try { def.mount(el, { id, workspaceId }); } catch (err) { console.warn('[Panels] mount error:', id, err); }
        }
        let ro = null;
        if (typeof def.onResize === 'function') {
          ro = new ResizeObserver((entries) => {
            for (const ent of entries) {
              try { def.onResize(ent.contentRect, el); } catch {}
            }
          });
          ro.observe(el);
        }
        mountedPlugins.set(id, { el, ro });
      }
    }

    function registerPanelImpl(def) {
      const id = String(def.id).trim();
      const label = String(def.label).trim();
      const existing = VIEW_MAP.get(id);
      if (existing && existing.builtin) {
        console.warn('[Panels] Cannot overwrite builtin panel:', id);
        return () => {};
      }
      if (existing) unregisterPanelImpl(id);

      let el = def.el || (def.elId ? document.getElementById(def.elId) : null);
      let createdEl = false;
      if (!el) {
        el = document.createElement('div');
        el.id = `plugin-panel-${id}`;
        el.className = 'panel ws-plugin-panel';
        el.dataset.panelId = id;
        el.hidden = true;
        parking.appendChild(el);
        createdEl = true;
      }

      const entry = {
        id,
        label,
        elId: el.id,
        btnId: def.btnId || null,
        pref: def.pref || 'wide',
        builtin: false,
        createdEl,
        mount: typeof def.mount === 'function' ? def.mount : null,
        unmount: typeof def.unmount === 'function' ? def.unmount : null,
        onResize: typeof def.onResize === 'function' ? def.onResize : null
      };

      VIEWS.push(entry);
      VIEW_MAP.set(id, entry);
      panelElements.set(id, el);

      const active = state.workspaces.find((w) => w.id === state.activeId);
      if (active && active.mode === 'bsp') {
        renderWorkspaceTree(active);
      }
      window.dispatchEvent(new CustomEvent('omnideck:panel-registered', { detail: { id, label } }));
      return () => unregisterPanelImpl(id);
    }

    function unregisterPanelImpl(id) {
      const def = VIEW_MAP.get(id);
      if (!def || def.builtin) return false;
      if (mountedPlugins.has(id)) {
        const m = mountedPlugins.get(id);
        if (m.ro) { try { m.ro.disconnect(); } catch {} }
        if (def.unmount) { try { def.unmount(m.el); } catch {} }
        mountedPlugins.delete(id);
      }
      const el = panelElements.get(id);
      if (el && def.createdEl && el.parentNode) el.parentNode.removeChild(el);
      panelElements.delete(id);
      VIEW_MAP.delete(id);
      const idx = VIEWS.findIndex((v) => v.id === id);
      if (idx >= 0) VIEWS.splice(idx, 1);

      let changed = false;
      for (const ws of state.workspaces) {
        if (!ws.tree) continue;
        for (const l of collectLeaves(ws.tree)) {
          if (l.view === id) { l.view = null; changed = true; }
        }
      }
      if (changed) saveState(state);
      const active = state.workspaces.find((w) => w.id === state.activeId);
      if (active && active.mode === 'bsp') renderWorkspaceTree(active);
      return true;
    }

    function openPanelImpl(id) {
      if (!VIEW_MAP.has(id)) return false;
      let active = state.workspaces.find((w) => w.id === state.activeId);
      if (!active || active.mode !== 'bsp') {
        const studio = state.workspaces.find((w) => w.id === 'studio') || state.workspaces.find((w) => w.mode === 'bsp');
        if (!studio) return false;
        state.activeId = studio.id;
        saveState(state);
        renderTabs();
        renderWorkspaceTree(studio);
        active = studio;
      }
      const leaves = collectLeaves(active.tree);
      if (leaves.some((l) => l.view === id)) return true;
      toggleViewInWorkspace(id);
      return true;
    }

    function closePanelImpl(id) {
      const active = state.workspaces.find((w) => w.id === state.activeId);
      if (!active || active.mode !== 'bsp' || !active.tree) return false;
      const leaves = collectLeaves(active.tree);
      if (!leaves.some((l) => l.view === id)) return false;
      toggleViewInWorkspace(id);
      return true;
    }

    function activateWorkspaceImpl(id) {
      const target = state.workspaces.find((w) => w.id === id);
      if (!target) return false;
      if (state.activeId !== target.id) {
        state.activeId = target.id;
        saveState(state);
        renderTabs();
        renderWorkspaceTree(target);
      }
      return true;
    }

    panelApiBridge = {
      registerPanel: registerPanelImpl,
      unregisterPanel: unregisterPanelImpl,
      openPanel: openPanelImpl,
      closePanel: closePanelImpl,
      activateWorkspace: activateWorkspaceImpl,
      listWorkspaces: () => (state?.workspaces || []).map((w) => ({
        id: w.id,
        name: w.name || w.id,
        active: w.id === state?.activeId
      }))
    };

    while (pendingPanels.length) {
      registerPanelImpl(pendingPanels.shift());
    }

    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWorkspaceEngine);
  } else {
    initWorkspaceEngine();
  }
})();
