import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { buildOcrEvidence } from '../src/features/layoutAnalysis/ocrEvidence.js';
import { normalizedTitle } from '../src/features/layoutAnalysis/ocrAgreement.js';

// LAYOUT_CATALOG: the chart catalogue JSON the search diagnostic reads
// ([{ songKey, title, artist, ... }]). It is not part of the repository.
const path = process.env.LAYOUT_CATALOG;
const labels = { difficulties: [], levels: { best: null } };
// The recogniser cannot tell a printed '|' from noise, so such a title is sent as fragments.
const UNREADABLE = /\|/;

test('every catalogue name read perfectly in a badge-registered panel is kept', { skip: !path }, () => {
  const songs = new Map();
  for (const entry of JSON.parse(readFileSync(path, 'utf8'))) if (!songs.has(entry.songKey)) songs.set(entry.songKey, entry);
  const lost = [], titles = [], artists = [];
  for (const { songKey, title: raw, artist } of songs.values()) {
    // The catalogue marks line breaks and small type with HTML; the screen shows plain text.
    const title = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const read = text => [{ text, confidence: 100, isolated: true }];
    const frame = { title: read(title), artist: read(artist), anchored: true, confirmed: true };
    const evidence = buildOcrEvidence([frame, frame, frame], labels);
    if (![...evidence.titles, ...evidence.fragments, ...evidence.bannerLines].length) lost.push(songKey);
    if (!UNREADABLE.test(title) && !evidence.titles.some(text => normalizedTitle(text) === normalizedTitle(title))) titles.push(title);
    if (artist && !evidence.artists.some(text => normalizedTitle(text) === normalizedTitle(artist))) artists.push(artist);
  }
  assert.deepEqual(lost, []);
  assert.deepEqual(titles, []);
  assert.deepEqual([...new Set(artists)], []);
});
