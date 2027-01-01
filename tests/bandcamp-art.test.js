'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bc = require('../main/bandcamp-art');

test('extractBandcampUrl parses standard Bandcamp COMMENT tags and skips generic domains', () => {
  assert.equal(
    bc.extractBandcampUrl({ comment: [{ text: 'Visit https://midnightdrift.bandcamp.com' }] }),
    'https://midnightdrift.bandcamp.com'
  );
  assert.equal(
    bc.extractBandcampUrl('Downloaded from http://synthlabel.bandcamp.com/album/neon-signals.'),
    'https://synthlabel.bandcamp.com/album/neon-signals'
  );
  assert.equal(
    bc.extractBandcampUrl({ comment: ['Visit https://www.bandcamp.com for more'] }),
    ''
  );
});

test('parseBandcampHtmlForCover extracts and upgrades og:image on direct album pages', () => {
  const html = `
    <html><head>
      <meta property="og:title" content="Neon Signals, by Synth Artist">
      <meta property="og:image" content="https://f4.bcbits.com/img/a1234567890_5.jpg">
    </head><body></body></html>
  `;
  const res = bc.parseBandcampHtmlForCover(html, 'https://synthartist.bandcamp.com/album/neon-signals', {
    album: 'Neon Signals'
  });
  assert.equal(res?.coverUrl, 'https://f4.bcbits.com/img/a1234567890_10.jpg');
});

test('parseBandcampHtmlForCover matches album on /music grid and data-client-items overflow', () => {
  const gridHtml = `
    <ol class="music-grid" data-client-items='[{&quot;title&quot;:&quot;Hidden Tape&quot;,&quot;art_id&quot;:99887766,&quot;page_url&quot;:&quot;/album/hidden-tape&quot;}]'>
      <li class="music-grid-item square">
        <a href="/album/other-ep">
          <img src="https://f4.bcbits.com/img/a111111_2.jpg" />
          <p class="title">Other EP</p>
        </a>
      </li>
      <li class="music-grid-item square">
        <a href="/album/midnight-drift">
          <img data-original="https://f4.bcbits.com/img/a222222_2.jpg" />
          <p class="title">Midnight Drift (Remastered)</p>
        </a>
      </li>
    </ol>
  `;

  const gridHit = bc.parseBandcampHtmlForCover(gridHtml, 'https://artist.bandcamp.com/music', {
    album: 'Midnight Drift'
  });
  assert.equal(gridHit?.coverUrl, 'https://f4.bcbits.com/img/a222222_10.jpg');

  const overflowHit = bc.parseBandcampHtmlForCover(gridHtml, 'https://artist.bandcamp.com/music', {
    album: 'Hidden Tape'
  });
  assert.equal(overflowHit?.coverUrl, 'https://f4.bcbits.com/img/a99887766_10.jpg');
});
