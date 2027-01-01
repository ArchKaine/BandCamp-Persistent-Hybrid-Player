'use strict';

const BC_URL_RE = /https?:\/\/([a-z0-9-]+)\.bandcamp\.com(\/[^\s"'<>)]*)?/i;
const BCBITS_ART_RE = /https?:\/\/f\d+\.bcbits\.com\/img\/a(\d+)_\d+\.(jpg|png|webp)/i;

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : _m;
    });
}

function upgradeBcbitsUrl(url) {
  const s = String(url || '').trim();
  const m = s.match(BCBITS_ART_RE);
  if (!m) return s;
  return `https://f4.bcbits.com/img/a${m[1]}_10.jpg`;
}

function extractBandcampUrl(input) {
  const candidates = [];
  const pushVal = (v) => {
    if (!v) return;
    if (Array.isArray(v)) {
      for (const item of v) pushVal(item);
    } else if (typeof v === 'object') {
      if (v.text) candidates.push(String(v.text));
      if (v.comment) pushVal(v.comment);
      if (v.website) pushVal(v.website);
    } else if (typeof v === 'string') {
      candidates.push(v);
    }
  };
  pushVal(input);

  for (const raw of candidates) {
    const m = raw.match(BC_URL_RE);
    if (!m) continue;
    const sub = String(m[1] || '').toLowerCase();
    if (!sub || sub === 'www' || sub === 'daily' || sub === 'get') continue;
    const clean = m[0].replace(/[.,;!?]+$/, '');
    return clean.replace(/^http:\/\//i, 'https://');
  }
  return '';
}

function extractMetaContent(html, propName) {
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  const target = String(propName || '').toLowerCase();
  for (const tag of tags) {
    const propMatch = tag.match(/(?:property|name)=["']([^"']+)["']/i);
    if (!propMatch || propMatch[1].toLowerCase() !== target) continue;
    const contentMatch = tag.match(/content=["']([^"']+)["']/i);
    if (contentMatch && contentMatch[1]) {
      return decodeHtmlEntities(contentMatch[1]).trim();
    }
  }
  return '';
}

function defaultNorm(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*[([][^)\]]*(?:remaster|deluxe|edition|bonus|explicit|ep|single)[^)\]]*[)\]]/gi, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function defaultSim(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const map = new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    map.set(bg, (map.get(bg) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = map.get(bg) || 0;
    if (cnt > 0) {
      map.set(bg, cnt - 1);
      hits++;
    }
  }
  return (2 * hits) / ((a.length - 1) + (b.length - 1));
}

function parseBandcampHtmlForCover(html, pageUrl, { album = '', normFn = defaultNorm, simFn = defaultSim } = {}) {
  const src = String(html || '');
  if (!src) return null;

  let origin = '';
  let pathname = '';
  try {
    const u = new URL(pageUrl);
    origin = u.origin;
    pathname = u.pathname || '/';
  } catch {
    return null;
  }

  const ogImage = extractMetaContent(src, 'og:image');
  const ogTitle = extractMetaContent(src, 'og:title');
  const isReleasePage = /^\/(album|track)\//i.test(pathname);

  if (isReleasePage && ogImage) {
    return { coverUrl: upgradeBcbitsUrl(ogImage), matchedTitle: ogTitle, nextPageUrl: '' };
  }

  const nTarget = normFn(album, true);
  if (!nTarget || nTarget.length < 2) {
    return ogImage ? { coverUrl: upgradeBcbitsUrl(ogImage), matchedTitle: ogTitle, nextPageUrl: '' } : null;
  }

  // Some artist root pages redirect directly to a featured release
  if (ogImage && ogTitle) {
    const cleanOgTitle = ogTitle.replace(/,\s*by\s+.*$/i, '').trim();
    if (simFn(nTarget, normFn(cleanOgTitle, true)) >= 0.85) {
      return { coverUrl: upgradeBcbitsUrl(ogImage), matchedTitle: cleanOgTitle, nextPageUrl: '' };
    }
  }

  const candidates = [];

  // 1. Rendered music-grid-item <li> blocks
  const liRe = /<li\b[^>]*class=["'][^"']*music-grid-item[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = liRe.exec(src)) !== null) {
    const block = m[1];
    const hrefMatch = block.match(/href=["'](\/(?:album|track)\/[^"'?#]+)["']/i);
    const titleMatch = block.match(/<p\b[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
    const titleText = titleMatch
      ? decodeHtmlEntities(titleMatch[1].replace(/<span\b[\s\S]*?<\/span>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
      : '';
    const imgMatch = block.match(/(?:data-original|src)=["'](https?:\/\/f\d+\.bcbits\.com\/img\/a\d+_\d+\.(?:jpg|png|webp))["']/i);
    if (titleText && (imgMatch || hrefMatch)) {
      candidates.push({
        title: titleText,
        coverUrl: imgMatch ? upgradeBcbitsUrl(imgMatch[1]) : '',
        nextPageUrl: hrefMatch ? `${origin}${hrefMatch[1]}` : ''
      });
    }
  }

  // 2. Bandcamp overflow grid JSON in data-client-items="..."
  const clientMatch = src.match(/data-client-items=["']([^"']+)["']/i);
  if (clientMatch && clientMatch[1]) {
    try {
      const items = JSON.parse(decodeHtmlEntities(clientMatch[1]));
      if (Array.isArray(items)) {
        for (const it of items) {
          const titleText = String(it?.title || '').trim();
          if (!titleText) continue;
          const artId = it?.art_id ? String(it.art_id) : '';
          const pagePath = String(it?.page_url || '').trim();
          candidates.push({
            title: titleText,
            coverUrl: artId ? `https://f4.bcbits.com/img/a${artId}_10.jpg` : '',
            nextPageUrl: pagePath.startsWith('/') ? `${origin}${pagePath}` : pagePath
          });
        }
      }
    } catch { /* ignore malformed client items */ }
  }

  let best = null;
  let bestSim = -1;
  for (const cand of candidates) {
    const sim = simFn(nTarget, normFn(cand.title, true));
    if (sim >= 0.80 && sim > bestSim) {
      bestSim = sim;
      best = cand;
    }
  }

  if (!best) return null;
  return {
    coverUrl: best.coverUrl || '',
    matchedTitle: best.title,
    nextPageUrl: best.nextPageUrl || ''
  };
}

async function fetchHtml(url, userAgent, timeoutMs = 6500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': userAgent || 'OmniDeckStudio/5.0',
        Accept: 'text/html,application/xhtml+xml'
      }
    });
    if (!resp.ok) return null;
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('html')) return null;
    return { html: await resp.text(), finalUrl: resp.url || url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function findBandcampCover({ bandcampUrl, album, normFn = defaultNorm, simFn = defaultSim, userAgent = 'OmniDeckStudio/5.0', timeoutMs = 6500 } = {}) {
  const cleanUrl = extractBandcampUrl(bandcampUrl);
  if (!cleanUrl) return null;

  let targetUrl = cleanUrl;
  try {
    const u = new URL(cleanUrl);
    if (!u.pathname || u.pathname === '/') {
      targetUrl = `${u.origin}/music`;
    }
  } catch {
    return null;
  }

  let page = await fetchHtml(targetUrl, userAgent, timeoutMs);
  if (!page && targetUrl !== cleanUrl) {
    page = await fetchHtml(cleanUrl, userAgent, timeoutMs);
  }
  if (!page) return null;

  const parsed = parseBandcampHtmlForCover(page.html, page.finalUrl, { album, normFn, simFn });
  if (!parsed) return null;
  if (parsed.coverUrl) return parsed.coverUrl;

  if (parsed.nextPageUrl) {
    const relPage = await fetchHtml(parsed.nextPageUrl, userAgent, timeoutMs);
    if (!relPage) return null;
    const relParsed = parseBandcampHtmlForCover(relPage.html, relPage.finalUrl, { album, normFn, simFn });
    return relParsed?.coverUrl || null;
  }
  return null;
}

module.exports = {
  extractBandcampUrl,
  upgradeBcbitsUrl,
  parseBandcampHtmlForCover,
  findBandcampCover
};
