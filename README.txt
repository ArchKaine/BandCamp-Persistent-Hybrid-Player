OmniDeck Studio v5.0.3 (Desktop) — with BCH_Player.js v1.9.0
Cross-platform media studio, mastering DSP bench, local/web video player, and persistent Bandcamp player.

Quick Start (from source):
  npm install
  npm run check && npm test && npm run test:smoke
  npm start

  Linux X11 fallback: npm run start:x11
  Low-spec / no-GPU:  electron . --low-spec  (or toggle in Preferences -> Performance)

Key Features:
  - BSP Tiling Workspaces (Classic / Studio / Library / Focus / Video / Web & BC)
  - Local & Web Video routed through the full Web Audio EQ/DSP chain (yt-dlp + ffmpeg)
  - Pro On-Video OSD, SponsorBlock auto-skip with undo, built-in AdBlock, Chrome extension loader
  - A-B clip markers & ffmpeg clip export (WAV, FLAC, MP3, MP4, MKV)
  - Context-Aware Music vs. Video/Speech DSP auto-profiles (opt-in in Preferences -> DSP)
  - Unified Media Library v3 (SQLite WAL): local tracks, Saved Streams, Continue/resume positions
  - 14 pre-bundled plugins including Universal Ctrl+K Omnibar v1.1.0, Auto-DJ Cockpit, MilkDrop & Coyote V3
  - Cross-platform App Launcher registration, Start at Login, and omnideck:// local control URIs
  - Unified Profile Backup & Restore (.zip) with SQLite VACUUM INTO snapshot & rollback copy
  - Zero Python required (pure-JS music-metadata, node-taglib-sharp, adm-zip)

Optional External Tools:
  - ffmpeg: Audio Lab, DR/BPM/Key/Fake-FLAC, transcoder, A/V sync remux, A-B clip export
  - yt-dlp: YouTube & 1,000+ web video site playback/search (installer built into Video Stage)
  - PipeWire CLI (wpctl/pactl): Linux volume sync for Fletcher-Munson Contour (AUTO)
  - projectM 4.x (optional native visualizer on Linux): npm run install-projectm

Config & Data Directory:
  Linux:   ~/.config/bandcamp-hybrid-desktop/
  Windows: %APPDATA%\bandcamp-hybrid-desktop\
  macOS:   ~/Library/Application Support/bandcamp-hybrid-desktop/

Docs:
  README.md         Overview & quick start
  MANUAL.md         Complete user manual
  API.md            Plugin & developer API reference
  RELEASE_NOTES.md  Release notes & recent updates on main
