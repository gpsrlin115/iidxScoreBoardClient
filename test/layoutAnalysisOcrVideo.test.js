import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOcrEvidence } from '../src/features/layoutAnalysis/ocrEvidence.js';
import { wordsInside, locatePanelRows } from '../src/features/layoutAnalysis/ocrReadRegion.js';
import { gameRectFromBars, stableGameCrops } from '../src/features/layoutAnalysis/ocrGameRegion.js';
import { recognizeVideoBanner } from '../src/features/layoutAnalysis/ocrVideo.js';

const labels = { difficulties: ['HYPER'], levels: { best: { level: 11, frames: 3 } } };
const read = (text, confidence = 92) => ({ text, confidence, isolated: true });
const panel = (title, artist = 'Artist') => ({ title: [read(title)], artist: [read(artist)], confirmed: true });

test('short standalone titles need two distinct high quality row readings, including meaningful punctuation', () => {
  for (const name of ['A', 'V', '冥', 'AA', 'R5', '5.1.1.', '[E]']) {
    const item = panel(name);
    assert.equal(buildOcrEvidence([item, item], labels).titles[0], name);
    assert.deepEqual(buildOcrEvidence([{ title: [read(name), read(name)] }], labels).titles, []);
    const broad = { title: [{ text: name, confidence: 99 }] };
    assert.deepEqual(buildOcrEvidence([broad, broad], labels).titles, []);
  }
  assert.deepEqual(buildOcrEvidence([panel('RS'), panel('RS')], labels).titles, ['RS', 'R5']);
  assert.deepEqual(buildOcrEvidence([panel('A'), panel('AA')], labels).titles, []);
});

test('keep a mixed-script title intact, use damaged runs as fragments and read the artist independently', () => {
  const good = panel('蒼い空 Blue Sky', 'DJ STAR');
  assert.equal(buildOcrEvidence([good, good], labels).titles[0], '蒼い空 Blue Sky');
  const a = panel('£7 feat. Singer', 'Short Composer');
  const b = panel('£7 feat. Singer', 'Short Composer');
  const actual = buildOcrEvidence([a, b], labels);
  assert.deepEqual(actual.titles, []);
  assert.deepEqual(actual.artists, ['Short Composer']);
  assert.ok(actual.fragments.includes('feat. Singer'));
  const partial = panel('BE F 0 | (Long English Subtitle)');
  const result = buildOcrEvidence([partial, partial], labels);
  assert.deepEqual(result.titles, []);
  assert.ok(result.fragments.includes('Long English Subtitle'));
  assert.equal(result.level, 11);
});

test('discard clocks, scores, decorations, screen labels and unrelated source text', () => {
  const bad = ['EXTRA STAGE', 'PLAYER 01', 'ANOTHER', 'Lv.11', '165321', 'AAA', 'SCORE 123',
    'TIME LMT 00:00', 'SCORE', '---', 'ー', 'www.invalid.example', 'name@example.org'];
  for (const text of bad) {
    const frame = { ...panel(text, text), text: 'unbounded text' };
    const evidence = buildOcrEvidence([frame, frame], labels);
    for (const field of ['titles', 'fragments', 'artists', 'bannerLines']) assert.deepEqual(evidence[field], [], text);
  }
  const artist = panel('BEMANI Sound Team', 'BEMANI Sound Team');
  assert.deepEqual(buildOcrEvidence([artist, artist], labels).titles, []);
});

test('bound all outgoing fields even with many alternatives and UTF-16 pairs', () => {
  const samples = Array.from({ length: 18 }, (_, i) => read(String(i).padStart(2, '0') + 'A'.repeat(252) + '🌟x'));
  const item = { title: samples, artist: samples, confirmed: true };
  const result = buildOcrEvidence([item, item], labels);
  assert.equal(result.titles.length, 5);
  assert.equal(result.artists.length, 5);
  assert.equal(result.bannerLines.length, 12);
  assert.ok(result.fragments.length <= 5);
  for (const value of [result.titles, result.artists, result.bannerLines, result.fragments].flat()) {
    assert.ok(value.length <= 255 && value.isWellFormed());
  }
});

test('use the actual words in a row, ignoring an oversized line and its separate sidebar words', () => {
  const word = (text, x0, y0) => ({ text, confidence: 90, bbox: { x0, y0, x1: x0 + 35, y1: y0 + 10 } });
  const lines = [{ text: 'Unrelated text', bbox: { x0: 0, x1: 900, y0: 0, y1: 170 }, words: [
    word('outside', 50, 42), word('Second', 355, 42), word('First', 310, 42), word('Artist', 350, 70),
  ] }];
  const title = wordsInside(lines, { left: 300, top: 38, width: 110, height: 25 });
  assert.deepEqual(title, { text: 'First Second', confidence: 90, height: 10, span: 80 });
  assert.equal(wordsInside(lines, { left: 0, top: 0, width: 10, height: 10 }), null);
});

test('a left badge points right to the song panel, a right badge points left', () => {
  const image = { width: 1200, height: 218, data: new Uint8ClampedArray(1200 * 218 * 4) };
  for (const side of ['P1', 'P2']) {
    const badge = { side, left: side === 'P1' ? 400 : 771, top: 112, width: 185, height: 27 };
    const [title, artist] = locatePanelRows(image, badge);
    const cx = title.left + title.width / 2;
    assert.ok(side === 'P1' ? cx > badge.left + badge.width : cx < badge.left);
    assert.ok(title.top + title.height <= artist.top && artist.top + artist.height < badge.top);
  }
});

const gameFrame = (width, height, x, y, bottom = y) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = y; row < height - bottom; row++) {
    data.fill(160, (row * width + x) * 4, ((row + 1) * width - x) * 4);
  }
  return { width, height, data };
};

test('only symmetric persistent bars revealing a wide game frame change the automatic crop', () => {
  const rect = gameRectFromBars(gameFrame(320, 220, 0, 20), 1600, 1100);
  assert.deepEqual(rect, { x: 0, y: 100, width: 1600, height: 900 });
  assert.deepEqual(gameRectFromBars(gameFrame(360, 180, 20, 0), 1800, 900),
    { x: 100, y: 0, width: 1600, height: 900 });
  assert.equal(gameRectFromBars(gameFrame(320, 220, 0, 20, 0), 1600, 1100), null);
  assert.equal(gameRectFromBars(gameFrame(320, 180, 0, 20), 1600, 900), null);
  assert.equal(gameRectFromBars(gameFrame(320, 180, 0, 0), 1600, 900), null);
  const item = { rect, measured: { score: 100 } };
  const partial = [item, item, {}, {}, {}];
  assert.equal(stableGameCrops(partial), partial);
  assert.deepEqual(stableGameCrops([item, item, {}, item, {}]), [item.measured, item.measured, item.measured]);
});

test('text outside a detected game panel never enters the network payload', async () => {
  const image = gameFrame(320, 60, 0, 0);
  const canvas = { width: 320, height: 60, getContext: () => ({ getImageData: () => image }) };
  const frames = Array.from({ length: 5 }, () => ({ canvas }));
  const text = 'Private browser title\nANOTHER\nLv.12';
  const worker = { recognize: async () => ({ data: { text, blocks: [] } }) };
  const value = await recognizeVideoBanner(worker, frames, null);
  assert.deepEqual(value.raw, [text]);
  assert.equal(value.colorDifficulty, null);
  assert.equal(value.textDifficulty, null);
  assert.equal(value.difficultyEvidence, null);
  assert.deepEqual(value.evidence, {
    titles: [], fragments: [], artists: [], difficulties: [], level: null, bannerLines: [],
  });
});

test('a badge-registered row keeps real names that contain screen words, digits or marks', () => {
  const anchored = (title, artist = 'Artist') => ({ ...panel(title, artist), anchored: true });
  const titles = ['Time to Air', 'FAKE TIME', 'Level One', 'Level 5', 'HYPER EUROBEAT(2DX style)', 'NO LIMIT',
    'SCORE', '2 Player', 'DXY!', 'S!ck', '1116', '少年A', 'If', 'g.m.d.', '.59', '∀', 'Ｘ↑Ｘ↓', '■□模様'];
  for (const title of titles) {
    const frame = anchored(title);
    assert.deepEqual(buildOcrEvidence([frame, frame], labels).titles.slice(0, 1), [title], title);
    // The same reading without a badge registration keeps the strict screen-word filter.
    if (/time|level|hyper|limit|score|player/i.test(title)) {
      assert.deepEqual(buildOcrEvidence([panel(title), panel(title)], labels).titles, [], title);
    }
  }
  for (const artist of ['Another Infinity', '290', '100-200-400']) {
    const frame = anchored('Some Title', artist);
    assert.deepEqual(buildOcrEvidence([frame, frame], labels).artists, [artist], artist);
  }
  // A whole screen label or a timer is still not a name, even in the song panel.
  for (const label of ['TIME LMT 00:00', 'TIME LIMIT', 'Lv.12', 'ANOTHER 12', 'HYPER', 'PLAYER 01', 'SCORE 123',
    'EXTRA STAGE', 'BPM 150', '01:23', 'www.invalid.example', 'ー', '|']) {
    const frame = anchored(label, label);
    const evidence = buildOcrEvidence([frame, frame], labels);
    for (const field of ['titles', 'fragments', 'artists', 'bannerLines']) assert.deepEqual(evidence[field], [], label);
  }
  // One frame is still not enough for a short name.
  assert.deepEqual(buildOcrEvidence([anchored('If'), anchored('Mel')], labels).titles, []);
});
