'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mb = require('../main/musicbrainz');

test('scoreReleaseCandidate prefers Official studio album with matching trackCount and year', () => {
  const ctx = { trackCount: 10, year: '2019', album: 'Midnight Drift' };

  const studio = mb.scoreReleaseCandidate({
    score: 95,
    status: 'Official',
    primaryType: 'Album',
    secondaryTypes: [],
    trackCount: 10,
    year: '2019',
    format: 'Digital Media'
  }, ctx);

  const compilation = mb.scoreReleaseCandidate({
    score: 100,
    status: 'Official',
    primaryType: 'Album',
    secondaryTypes: ['Compilation'],
    trackCount: 24,
    year: '2023',
    format: 'CD'
  }, ctx);

  const bootleg = mb.scoreReleaseCandidate({
    score: 100,
    status: 'Bootleg',
    primaryType: 'Album',
    secondaryTypes: [],
    trackCount: 10,
    year: '2019',
    format: 'CD'
  }, ctx);

  assert.ok(studio > compilation, `expected studio (${studio}) > compilation (${compilation})`);
  assert.ok(studio > bootleg, `expected studio (${studio}) > bootleg (${bootleg})`);
});

test('scoreReleaseCandidate does not penalize Live secondary type when album query asks for Live', () => {
  const liveRelease = {
    score: 90,
    status: 'Official',
    primaryType: 'Album',
    secondaryTypes: ['Live'],
    trackCount: 8,
    year: '2021',
    format: 'CD'
  };

  const withoutLiveQuery = mb.scoreReleaseCandidate(liveRelease, { trackCount: 8, year: '2021', album: 'Session' });
  const withLiveQuery = mb.scoreReleaseCandidate(liveRelease, { trackCount: 8, year: '2021', album: 'Live Session' });

  assert.ok(withLiveQuery > withoutLiveQuery);
});

test('selectSamplePaths picks evenly spaced tracks including first and last', () => {
  const ten = Array.from({ length: 10 }, (_, i) => `/music/track-${i + 1}.flac`);
  const sampled = mb.selectSamplePaths(ten, 4);
  assert.equal(sampled.length, 4);
  assert.equal(sampled[0], '/music/track-1.flac');
  assert.equal(sampled[sampled.length - 1], '/music/track-10.flac');

  const short = mb.selectSamplePaths(ten.slice(0, 2), 4);
  assert.deepEqual(short, ['/music/track-1.flac', '/music/track-2.flac']);
});

test('buildAcoustIdConsensus ranks shared album release above higher-scoring single-track compilation', () => {
  const snapshots = [
    {
      rawResults: [
        {
          score: 0.99,
          recordings: [{
            artists: [{ name: 'Various Artists' }],
            releasegroups: [{
              id: 'rg-comp',
              title: 'Now Hits 99',
              type: 'Album',
              secondarytypes: ['Compilation'],
              releases: [{ id: 'rel-comp', title: 'Now Hits 99', track_count: 20, date: { year: 2022 } }]
            }]
          }]
        },
        {
          score: 0.91,
          recordings: [{
            artists: [{ name: 'Synth Artist' }],
            releasegroups: [{
              id: 'rg-album',
              title: 'Neon Signals',
              type: 'Album',
              secondarytypes: [],
              releases: [{ id: 'rel-album', title: 'Neon Signals', track_count: 8, date: { year: 2020 } }]
            }]
          }]
        }
      ]
    },
    {
      rawResults: [{
        score: 0.93,
        recordings: [{
          artists: [{ name: 'Synth Artist' }],
          releasegroups: [{
            id: 'rg-album',
            title: 'Neon Signals',
            type: 'Album',
            secondarytypes: [],
            releases: [{ id: 'rel-album', title: 'Neon Signals', track_count: 8, date: { year: 2020 } }]
          }]
        }]
      }]
    },
    {
      rawResults: [{
        score: 0.92,
        recordings: [{
          artists: [{ name: 'Synth Artist' }],
          releasegroups: [{
            id: 'rg-album',
            title: 'Neon Signals',
            type: 'Album',
            secondarytypes: [],
            releases: [{ id: 'rel-album', title: 'Neon Signals', track_count: 8, date: { year: 2020 } }]
          }]
        }]
      }]
    }
  ];

  const ranked = mb.buildAcoustIdConsensus(snapshots, 8);
  assert.ok(ranked.length >= 2);
  assert.equal(ranked[0].id, 'rel-album');
  assert.equal(ranked[0].matchedTracks, 3);
  assert.equal(ranked[0].sampledTracks, 3);
  assert.ok(ranked[0].consensusScore > ranked[1].consensusScore);
});
