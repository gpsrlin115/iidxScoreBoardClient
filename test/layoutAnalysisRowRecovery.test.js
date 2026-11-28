import test from 'node:test';
import assert from 'node:assert/strict';
import { findBannerRows } from '../src/features/layoutAnalysis/ocrRows.js';
import { recoverBannerRows } from '../src/features/layoutAnalysis/ocrRowRecovery.js';

// Two rows of bright glyphs in a dark panel bordered by a stage header.
// Shift the whole panel to cover different player layouts.
function panel(offset = 0, blank = false) {
  const width = 300, height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  const paint = (x, y, value) => data.fill(value, 4 * (y * width + x), 4 * (y * width + x) + 3);
  if (!blank) {
    for (let x = offset + 5; x < offset + 145; x++) {
      for (let y = 4; y < 13; y++) paint(x, y, 180);
    }
    for (const [left, right, top, bottom] of [[68, 82, 16, 23], [45, 105, 26, 32]]) {
      for (let x = left; x < right; x += 3) {
        for (let y = top; y < bottom; y++) paint(x + offset, y, 230);
      }
    }
  }
  const image = { data, width, height };
  return { image, canvas: {
    width, height, getContext: () => ({ getImageData: () => image }),
    ownerDocument: { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) },
  } };
}

async function recognize(frames, texts) {
  let calls = 0;
  const worker = { async recognize() {
    const text = texts[calls++];
    const line = { text, confidence: 90, words: text.split(' ').map(text => ({ text, confidence: 90 })) };
    return { data: { blocks: [{ paragraphs: [{ lines: [line] }] }] } };
  } };
  return { result: await recoverBannerRows(worker, frames.map(f => f.canvas)), calls };
}

test('row locations follow the panel and a blank frame has no location', () => {
  const first = findBannerRows(panel().image);
  const moved = findBannerRows(panel(110).image);
  assert.equal(moved[0].left - first[0].left, 110);
  assert.ok(first[0].top + first[0].height <= first[1].top);
  assert.equal(findBannerRows(panel(0, true).image), null);
});

test('two different sampled frames must support the location and the text', async () => {
  assert.equal((await recognize([panel(), panel(110)], [])).calls, 0);
  const good = await recognize([panel(), panel(), panel()], ['RS', 'dj TAKA', 'R5', 'dj TAKA', 'R3', 'other']);
  assert.deepEqual(good.result, { titles: ['RS', 'R5'], artists: ['dj TAKA'] });
  const artistOnly = await recognize([panel(), panel()], ['RS', 'dj TAKA', 'R3', 'dj TAKA']);
  assert.deepEqual(artistOnly.result, { titles: [], artists: ['dj TAKA'] });
});

test('difficulty and timer text cannot become title or artist evidence', async () => {
  const hud = await recognize([panel(), panel()], ['ANOTHER', 'TIME LIMIT 06:07', 'ANOTHER', 'TIME LIMIT 06:07']);
  assert.deepEqual(hud.result, { titles: [], artists: [] });
  const level = await recognize([panel(), panel()], ['ANOTHER12', 'Lv11', 'ANOTHER12', 'Lv11']);
  assert.deepEqual(level.result, { titles: [], artists: [] });
  assert.equal((await recognize([panel(0, true), panel(0, true)], [])).calls, 0);
});
