(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.OmniDeckVideoUI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const SB_CAT_META = {
    sponsor: { label: 'Sponsor', color: '#00d400' },
    selfpromo: { label: 'Self-Promo', color: '#ffff00' },
    interaction: { label: 'Interaction', color: '#cc00ff' },
    intro: { label: 'Intro', color: '#00ffff' },
    outro: { label: 'Outro', color: '#0202ed' },
    preview: { label: 'Preview', color: '#008fd6' },
    music_offtopic: { label: 'Non-Music', color: '#ff9900' },
    filler: { label: 'Filler', color: '#7300ff' }
  };

  const VIDEO_SYNC_STEPS_MS = [0, 50, 100, 150, 200, 300, 400];

  function buildSponsorMarkersHtml(segments, dur, enabled = true) {
    if (!enabled || !Array.isArray(segments) || !segments.length || !(dur > 0)) {
      return '';
    }
    return segments.map((seg) => {
      const start = Math.max(0, Number(seg?.start) || 0);
      const end = Math.max(start, Number(seg?.end) || 0);
      const startPct = Math.max(0, Math.min(100, (start / dur) * 100));
      const endPct = Math.max(startPct, Math.min(100, (end / dur) * 100));
      const widthPct = Math.max(0.4, endPct - startPct);
      const meta = SB_CAT_META[seg?.category] || { color: '#00d400' };
      return `<div class="sb-seg" style="left:${startPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;background:${meta.color}"></div>`;
    }).join('');
  }

  function findMatchingSponsorSegment(segments, curTime, skippedSet) {
    if (!Array.isArray(segments) || !segments.length) return null;
    for (const seg of segments) {
      if (!seg) continue;
      if (skippedSet && skippedSet.has(seg.uuid)) continue;
      if (curTime >= seg.start && curTime < seg.end - 0.5) {
        return seg;
      }
    }
    return null;
  }

  function resolveActiveChapter(chapters, curTime) {
    if (!Array.isArray(chapters) || !chapters.length) return null;
    return chapters.find((ch) => curTime >= ch.start && (ch.end <= ch.start || curTime < ch.end))
      || chapters[chapters.length - 1]
      || null;
  }

  function formatPlaybackSpeedLabel(rate) {
    const r = Number(rate || 1.0);
    return `${r.toFixed(2).replace(/\.00$/, '.0')}×`;
  }

  function defaultEscapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildAudioLangOptionsHtml(langs, escFn) {
    const esc = typeof escFn === 'function' ? escFn : defaultEscapeHtml;
    const list = Array.isArray(langs) ? langs : [];
    return `<option value="auto">🌐 Auto</option>` +
      list.map((l) => `<option value="${esc(l.code)}">🌐 ${esc(l.label || String(l.code || '').toUpperCase())}</option>`).join('');
  }

  function getTrackBookmarkUrl(track) {
    if (!track) return '';
    const u = String(track.webUrl || track.pageUrl || track.releaseUrl || '').trim();
    return /^https?:\/\//i.test(u) ? u : '';
  }

  function getTrackMediaKey(track) {
    if (!track) return '';
    const web = String(track.webUrl || '').trim();
    if (/^https?:\/\//i.test(web)) return web;
    const fp = String(track.localPath || track.filePath || track.path || '').trim();
    if (fp) return fp;
    const rel = String(track.pageUrl || track.releaseUrl || '').trim();
    if (/^https?:\/\//i.test(rel)) return rel;
    return track.id ? String(track.id) : '';
  }

  function getTrackSourceKind(track, isWebFn) {
    if (!track) return 'local';
    const isWeb = typeof isWebFn === 'function' ? Boolean(isWebFn(track)) : Boolean(track.webUrl);
    if (isWeb) {
      const u = String(track.webUrl || '').toLowerCase();
      if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
      if (u.includes('vimeo.com')) return 'vimeo';
      return 'web';
    }
    if (!track.isLocal) return 'bandcamp';
    return 'local';
  }

  return {
    SB_CAT_META,
    VIDEO_SYNC_STEPS_MS,
    buildSponsorMarkersHtml,
    findMatchingSponsorSegment,
    resolveActiveChapter,
    formatPlaybackSpeedLabel,
    buildAudioLangOptionsHtml,
    getTrackBookmarkUrl,
    getTrackMediaKey,
    getTrackSourceKind
  };
});
