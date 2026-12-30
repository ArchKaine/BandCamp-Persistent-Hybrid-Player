'use strict';

const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { Readable } = require('node:stream');

/**
 * Manages bc-local://web-stream and bc-local://video-transcode proxies,
 * stream plan caching, ffmpeg remux/transcode pipelines, and webVideo IPC.
 */
function createWebStreamManager({
  app,
  findExecutable,
  resolveFfmpegCommand,
  webVideoEngine,
  localTrackMap,
  userDataDir,
  getDeckWindow
}) {
  const activeVideoTranscodes = new Set();
  const webStreamRegistry = new Map(); // webId -> { url, subtitle, duration }
  const webStreamPlanCache = new Map(); // `${url}|${quality}|${lowSpec}|${lang}` -> { expiresAt, plan, duration, subtitle, audioLangs, chapters }

  function registerWebTrackEntry(track) {
    if (!track || !track.webId || !track.webUrl) return track;
    webStreamRegistry.set(track.webId, {
      url: track.webUrl,
      subtitle: track.webSubtitle || null,
      duration: Number(track.duration) || 0
    });
    const q = webVideoEngine.sanitizeQuality(track.webQuality || 'auto');
    track.streamUrl = `bc-local://web-stream/${encodeURIComponent(track.webId)}?q=${encodeURIComponent(q)}&u=${encodeURIComponent(track.webUrl)}`;
    return track;
  }

  function getPreferredAudioLang() {
    try {
      return String(app.getLocale() || 'en').trim() || 'en';
    } catch {
      return 'en';
    }
  }

  function cacheResolvedPlan(cacheKey, entry) {
    webStreamPlanCache.set(cacheKey, entry);
    if (webStreamPlanCache.size > 60) {
      const oldestKey = webStreamPlanCache.keys().next().value;
      if (oldestKey) webStreamPlanCache.delete(oldestKey);
    }
  }

  async function getOrResolveWebPlan(webUrl, quality, lowSpec, langOverride) {
    const q = webVideoEngine.sanitizeQuality(quality);
    const lang = (langOverride && String(langOverride).trim() && String(langOverride).trim().toLowerCase() !== 'auto')
      ? String(langOverride).trim()
      : getPreferredAudioLang();
    const cacheKey = `${webUrl}|${q}|${lowSpec ? 1 : 0}|${lang}`;
    const cached = webStreamPlanCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }
    const resolved = await webVideoEngine.resolveStreamInfoForUrl(webUrl, {
      quality: q,
      lowSpec,
      preferredLang: lang,
      userDataDir
    });
    if (!resolved.ok || !resolved.plan) return resolved;
    const entry = {
      ok: true,
      plan: resolved.plan,
      duration: resolved.duration || 0,
      subtitle: resolved.subtitle || null,
      audioLangs: resolved.audioLangs || [],
      chapters: resolved.chapters || [],
      expiresAt: Date.now() + 12 * 60 * 1000
    };
    cacheResolvedPlan(cacheKey, entry);
    return entry;
  }

  function stopAllVideoTranscodes() {
    for (const proc of [...activeVideoTranscodes]) {
      try { proc.kill('SIGKILL'); } catch {}
      activeVideoTranscodes.delete(proc);
    }
  }

  function spawnFfmpegStream(args, requestSignal, contentType) {
    const ffmpegBin = findExecutable(['ffmpeg']) || resolveFfmpegCommand();
    const proc = spawn(ffmpegBin, args, {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true
    });
    activeVideoTranscodes.add(proc);
    const cleanupProc = () => {
      activeVideoTranscodes.delete(proc);
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
    };
    proc.once('close', () => activeVideoTranscodes.delete(proc));
    proc.once('error', cleanupProc);
    if (requestSignal) {
      requestSignal.addEventListener('abort', cleanupProc, { once: true });
    }
    const webStream = Readable.toWeb(proc.stdout);
    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }

  async function handleWebStreamRequest(request, parsed, id) {
    const reg = webStreamRegistry.get(id) || null;
    const webUrl = reg?.url || parsed.searchParams.get('u') || '';
    if (!webUrl || !webVideoEngine.isHttpUrl(webUrl)) {
      return new Response('Web stream URL not found', { status: 404 });
    }
    const quality = webVideoEngine.sanitizeQuality(parsed.searchParams.get('q') || 'auto');
    const startSec = Math.max(0, Number(parsed.searchParams.get('t')) || 0);
    const lowSpec = parsed.searchParams.get('low') === '1';
    const langOverride = String(parsed.searchParams.get('lang') || '').trim();

    const resolved = await getOrResolveWebPlan(webUrl, quality, lowSpec, langOverride);
    if (!resolved?.ok || !resolved.plan) {
      return new Response(resolved?.error || 'Could not resolve web stream', { status: 502 });
    }
    const plan = resolved.plan;

    if (plan.mode === 'direct-proxy' && startSec < 0.05) {
      const upstreamUrl = plan.videoUrl || plan.audioUrl;
      const upHeaders = {
        'User-Agent': 'Mozilla/5.0 OmniDeckStudio/5.0',
        ...(plan.headers && typeof plan.headers === 'object' ? plan.headers : {})
      };
      const reqRange = request.headers.get('range');
      if (reqRange) upHeaders.Range = reqRange;
      const upRes = await fetch(upstreamUrl, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upHeaders,
        redirect: 'follow',
        signal: request.signal
      });
      const outHeaders = {
        'Content-Type': upRes.headers.get('content-type') || plan.contentType || 'video/webm',
        'Accept-Ranges': upRes.headers.get('accept-ranges') || 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
      };
      const cl = upRes.headers.get('content-length');
      const cr = upRes.headers.get('content-range');
      if (cl) outHeaders['Content-Length'] = cl;
      if (cr) outHeaders['Content-Range'] = cr;
      return new Response(request.method === 'HEAD' ? null : upRes.body, {
        status: upRes.status,
        headers: outHeaders
      });
    }

    const reconnectArgs = ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5'];
    const syncInputArgs = ['-fflags', '+genpts+discardcorrupt'];
    const syncOutArgs = ['-avoid_negative_ts', 'make_zero'];
    const headerLines = Object.entries(plan.headers || {})
      .filter(([k, v]) => k && v && !/^host|accept-encoding|connection$/i.test(k))
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
    const headerArgs = headerLines ? ['-headers', `${headerLines}\r\n`] : [];
    const seekArgs = startSec > 0.05 ? ['-ss', startSec.toFixed(2)] : [];
    let args = [];

    if (plan.mode === 'ffmpeg-audio') {
      const srcUrl = plan.audioUrl || plan.videoUrl;
      args = [
        '-hide_banner', '-loglevel', 'error',
        ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs,
        '-i', srcUrl,
        '-vn',
        '-c:a', 'libopus', '-b:a', '192k',
        ...syncOutArgs,
        '-f', 'webm', '-cluster_time_limit', '1000',
        'pipe:1'
      ];
    } else if (plan.mode === 'ffmpeg-remux-webm' && plan.videoUrl && plan.audioUrl) {
      args = [
        '-hide_banner', '-loglevel', 'error',
        ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl,
        ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.audioUrl,
        '-map', '0:v:0', '-map', '1:a:0',
        '-c:v', 'copy', '-c:a', 'copy',
        ...syncOutArgs,
        '-f', 'webm', '-cluster_time_limit', '1000', '-cluster_size_limit', '2097152',
        'pipe:1'
      ];
    } else if (plan.mode === 'ffmpeg-remux-video-transcode-audio' && plan.videoUrl && plan.audioUrl) {
      args = [
        '-hide_banner', '-loglevel', 'error',
        ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl,
        ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.audioUrl,
        '-map', '0:v:0', '-map', '1:a:0',
        '-c:v', 'copy',
        '-c:a', 'libopus', '-b:a', '192k',
        ...syncOutArgs,
        '-f', 'webm', '-cluster_time_limit', '1000', '-cluster_size_limit', '2097152',
        'pipe:1'
      ];
    } else {
      const scaleExpr = lowSpec ? "scale='min(854,iw)':-2" : "scale='min(1280,iw)':-2";
      const vBitrate = lowSpec ? '1200k' : '2500k';
      const inputArgs = (plan.videoUrl && plan.audioUrl)
        ? [
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl,
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.audioUrl,
            '-map', '0:v:0', '-map', '1:a:0'
          ]
        : [
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl || plan.audioUrl,
            '-map', '0:v:0?', '-map', '0:a:0?'
          ];
      args = [
        '-hide_banner', '-loglevel', 'error',
        ...inputArgs,
        '-vf', scaleExpr,
        '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '6',
        '-crf', lowSpec ? '32' : '28', '-b:v', vBitrate,
        '-c:a', 'libopus', '-b:a', '192k',
        ...syncOutArgs,
        '-f', 'webm', '-cluster_time_limit', '1000', '-cluster_size_limit', '2097152',
        'pipe:1'
      ];
    }

    return spawnFfmpegStream(
      args,
      request.signal,
      plan.mode === 'ffmpeg-audio' ? 'audio/webm' : 'video/webm'
    );
  }

  function handleVideoTranscodeRequest(request, parsed, id) {
    const srcPath = localTrackMap.get(id) || null;
    if (!srcPath || !fs.existsSync(srcPath)) {
      return new Response('Not found', { status: 404 });
    }
    const startSec = Math.max(0, Number(parsed.searchParams.get('t')) || 0);
    const lowSpec = parsed.searchParams.get('low') === '1';
    const scaleExpr = lowSpec ? "scale='min(854,iw)':-2" : "scale='min(1280,iw)':-2";
    const vBitrate = lowSpec ? '1200k' : '2500k';
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      ...(startSec > 0.05 ? ['-ss', startSec.toFixed(2)] : []),
      '-i', srcPath,
      '-map', '0:v:0?',
      '-map', '0:a:0?',
      '-vf', scaleExpr,
      '-c:v', 'libvpx',
      '-deadline', 'realtime',
      '-cpu-used', '6',
      '-crf', lowSpec ? '32' : '28',
      '-b:v', vBitrate,
      '-c:a', 'libopus',
      '-b:a', '192k',
      '-f', 'webm',
      '-cluster_time_limit', '1000',
      '-cluster_size_limit', '2097152',
      'pipe:1'
    ];
    return spawnFfmpegStream(args, request.signal, 'video/webm');
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('deck:web-ytdlp-status', async () => {
      return webVideoEngine.getYtDlpStatus(userDataDir);
    });

    ipcMain.handle('deck:web-ytdlp-install', async () => {
      return webVideoEngine.installOrUpdateYtDlp(userDataDir, (info) => {
        const deckWindow = getDeckWindow();
        if (deckWindow && !deckWindow.isDestroyed()) {
          deckWindow.webContents.send('deck:web-ytdlp-progress', info);
        }
      });
    });

    ipcMain.handle('deck:web-resolve-url', async (_e, opts = {}) => {
      const url = String(opts?.url || '').trim();
      const quality = webVideoEngine.sanitizeQuality(opts?.quality || 'auto');
      const res = await webVideoEngine.resolveWebUrl(url, {
        quality,
        audioOnly: Boolean(opts?.audioOnly) || quality === 'audio',
        singleOnly: Boolean(opts?.singleOnly),
        playlistLimit: Number(opts?.playlistLimit) || 50,
        userDataDir
      });
      if (res?.ok && Array.isArray(res.tracks)) {
        res.tracks.forEach((tr) => registerWebTrackEntry(tr));
        if (res.tracks.length === 1 && res.rawInfo) {
          const lowSpec = Boolean(opts?.lowSpec);
          const lang = getPreferredAudioLang();
          const plan = webVideoEngine.selectPlayableFormats(res.rawInfo, quality, lowSpec, lang);
          if (plan) {
            const cacheKey = `${res.tracks[0].webUrl}|${quality}|${lowSpec ? 1 : 0}|${lang}`;
            cacheResolvedPlan(cacheKey, {
              ok: true,
              plan,
              duration: res.tracks[0].duration || 0,
              subtitle: res.tracks[0].webSubtitle || null,
              audioLangs: res.tracks[0].webAudioLangs || [],
              chapters: res.tracks[0].chapters || [],
              expiresAt: Date.now() + 12 * 60 * 1000
            });
          }
        }
        delete res.rawInfo;
      }
      return res;
    });

    ipcMain.handle('deck:web-search', async (_e, opts = {}) => {
      return webVideoEngine.searchWebVideos(opts?.query || '', {
        limit: Number(opts?.limit) || 12,
        userDataDir
      });
    });

    ipcMain.handle('deck:web-fetch-subtitle', async (_e, opts = {}) => {
      const webId = String(opts?.webId || '').trim();
      const webUrl = String(opts?.webUrl || '').trim();
      let subEntry = opts?.subtitle && opts.subtitle.url ? opts.subtitle : null;
      if (!subEntry && webId && webStreamRegistry.has(webId)) {
        subEntry = webStreamRegistry.get(webId)?.subtitle || null;
      }
      if (!subEntry && webUrl && webVideoEngine.isHttpUrl(webUrl)) {
        const resolved = await getOrResolveWebPlan(webUrl, opts?.quality || 'auto', Boolean(opts?.lowSpec));
        if (resolved?.subtitle) subEntry = resolved.subtitle;
      }
      if (!subEntry) return { ok: false };
      return webVideoEngine.fetchWebSubtitleVtt(subEntry);
    });

    ipcMain.handle('deck:web-sponsorblock', async (_e, opts = {}) => {
      return webVideoEngine.fetchSponsorBlockSegments(opts?.url || opts?.videoId || '', opts?.categories);
    });
  }

  return {
    registerWebTrackEntry,
    getPreferredAudioLang,
    getOrResolveWebPlan,
    stopAllVideoTranscodes,
    handleWebStreamRequest,
    handleVideoTranscodeRequest,
    registerIpc
  };
}

module.exports = { createWebStreamManager };
