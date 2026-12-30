'use strict';

const NODE_GLOBALS = {
  __dirname: 'readonly',
  __filename: 'readonly',
  Buffer: 'readonly',
  clearImmediate: 'readonly',
  clearInterval: 'readonly',
  clearTimeout: 'readonly',
  console: 'readonly',
  exports: 'writable',
  fetch: 'readonly',
  FormData: 'readonly',
  global: 'readonly',
  globalThis: 'readonly',
  Headers: 'readonly',
  module: 'readonly',
  performance: 'readonly',
  process: 'readonly',
  queueMicrotask: 'readonly',
  ReadableStream: 'readonly',
  Request: 'readonly',
  require: 'readonly',
  Response: 'readonly',
  setImmediate: 'readonly',
  setInterval: 'readonly',
  setTimeout: 'readonly',
  structuredClone: 'readonly',
  TextDecoder: 'readonly',
  TextEncoder: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  Blob: 'readonly',
  crypto: 'readonly'
};

const BROWSER_GLOBALS = {
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  addEventListener: 'readonly',
  alert: 'readonly',
  atob: 'readonly',
  Audio: 'readonly',
  AudioContext: 'readonly',
  Blob: 'readonly',
  btoa: 'readonly',
  cancelAnimationFrame: 'readonly',
  CanvasRenderingContext2D: 'readonly',
  clearInterval: 'readonly',
  clearTimeout: 'readonly',
  confirm: 'readonly',
  console: 'readonly',
  crypto: 'readonly',
  CSS: 'readonly',
  CustomEvent: 'readonly',
  DataTransfer: 'readonly',
  devicePixelRatio: 'readonly',
  document: 'readonly',
  DOMParser: 'readonly',
  Element: 'readonly',
  Event: 'readonly',
  fetch: 'readonly',
  File: 'readonly',
  FileReader: 'readonly',
  FormData: 'readonly',
  getComputedStyle: 'readonly',
  globalThis: 'readonly',
  Headers: 'readonly',
  history: 'readonly',
  HTMLAudioElement: 'readonly',
  HTMLCanvasElement: 'readonly',
  HTMLElement: 'readonly',
  HTMLInputElement: 'readonly',
  HTMLMediaElement: 'readonly',
  HTMLVideoElement: 'readonly',
  Image: 'readonly',
  indexedDB: 'readonly',
  IntersectionObserver: 'readonly',
  KeyboardEvent: 'readonly',
  localStorage: 'readonly',
  location: 'readonly',
  matchMedia: 'readonly',
  MediaMetadata: 'readonly',
  MouseEvent: 'readonly',
  MutationObserver: 'readonly',
  navigator: 'readonly',
  Node: 'readonly',
  NodeFilter: 'readonly',
  Notification: 'readonly',
  OfflineAudioContext: 'readonly',
  performance: 'readonly',
  PointerEvent: 'readonly',
  prompt: 'readonly',
  queueMicrotask: 'readonly',
  removeEventListener: 'readonly',
  requestAnimationFrame: 'readonly',
  ResizeObserver: 'readonly',
  screen: 'readonly',
  sessionStorage: 'readonly',
  setInterval: 'readonly',
  setTimeout: 'readonly',
  structuredClone: 'readonly',
  TextDecoder: 'readonly',
  TextEncoder: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  webkitAudioContext: 'readonly',
  WheelEvent: 'readonly',
  window: 'readonly',
  XMLHttpRequest: 'readonly'
};

const BUG_GUARD_RULES = {
  'no-undef': 'error',
  'no-redeclare': 'error',
  'no-const-assign': 'error',
  'no-dupe-args': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-class-members': 'error',
  'no-duplicate-case': 'error',
  'no-unreachable': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'no-self-assign': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error'
};

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'native/**',
      'docs/**',
      '.git/**'
    ]
  },
  // Node / Electron Main Process, workers, tests, and scripts
  {
    files: [
      'main.js',
      'main/**/*.js',
      'library-manager.js',
      'db-manager.js',
      'tag-engine.js',
      'zip-utils.js',
      'web-video-engine.js',
      'plugin-manager.js',
      'lufs-worker.js',
      'eslint.config.js',
      'tests/**/*.js',
      'scripts/**/*.js'
    ],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'commonjs',
      globals: NODE_GLOBALS
    },
    rules: BUG_GUARD_RULES
  },
  // Dual-environment UMD helpers (Node CommonJS + Browser <script>)
  {
    files: [
      'autodj-core.js',
      'deck-prefs-schema.js',
      'video-utils.js',
      'video-stage-ui.js'
    ],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'script',
      globals: {
        ...NODE_GLOBALS,
        ...BROWSER_GLOBALS
      }
    },
    rules: BUG_GUARD_RULES
  },
  // Electron Preload scripts (Node + Browser globals)
  {
    files: [
      'preload.js',
      'deck-preload.js',
      'lyrics-preload.js'
    ],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'commonjs',
      globals: {
        ...NODE_GLOBALS,
        ...BROWSER_GLOBALS
      }
    },
    rules: BUG_GUARD_RULES
  },
  // Renderer scripts & bundled plugins
  {
    files: [
      'deck.js',
      'library-ui.js',
      'prefs-ui.js',
      'audio-lab.js',
      'dsp-rack.js',
      'workspace-layout.js',
      'plugin-loader.js',
      'keybinds.js',
      'slider-controls.js',
      'browser-enhancer.js',
      'gm-shim.js',
      'bundled-plugins/**/*.js'
    ],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'script',
      globals: BROWSER_GLOBALS
    },
    rules: BUG_GUARD_RULES
  },
  // Userscript (Tampermonkey / Greasemonkey + Browser globals)
  {
    files: ['BCH_Player.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'script',
      globals: {
        ...BROWSER_GLOBALS,
        unsafeWindow: 'readonly',
        GM_getValue: 'readonly',
        GM_setValue: 'readonly',
        GM_deleteValue: 'readonly',
        GM_addValueChangeListener: 'readonly',
        GM_removeValueChangeListener: 'readonly',
        GM_xmlhttpRequest: 'readonly',
        GM_registerMenuCommand: 'readonly',
        GM_info: 'readonly',
        GM_addStyle: 'readonly'
      }
    },
    rules: BUG_GUARD_RULES
  }
];
