import test from 'node:test';
import assert from 'node:assert/strict';
import { findBannerRows } from '../src/features/layoutAnalysis/ocrRows.js';
import { recoverBannerRows } from '../src/features/layoutAnalysis/ocrRowRecovery.js';

// A stage header of the given brightness over a dark panel, and two rows of
// bright glyphs centred under it.
function paintPanel(data, width, { left, right, header }) {
  const paint = (x, y, value) => data.fill(value, 4 * (y * width + x), 4 * (y * width + x) + 3);
  for (let x = left; x < right; x++) {
    for (let y = 4; y < 13; y++) paint(x, y, header);
  }
  const center = Math.round((left + right) / 2);
  for (const [half, top, bottom] of [[7, 16, 23], [30, 26, 32]]) {
    for (let x = center - half; x < center + half; x += 3) {
      for (let y = top; y < bottom; y++) paint(x, y, 230);
    }
  }
}

function frameOf(width, panels) {
  const height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  for (const item of panels) paintPanel(data, width, item);
  const image = { data, width, height };
  return { image, canvas: {
    width, height, getContext: () => ({ getImageData: () => image }),
    ownerDocument: { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) },
  } };
}

// Shift the whole panel to cover different player layouts.
const panel = (offset = 0, blank = false, header = 180) => frameOf(300, blank ? []
  : [{ left: offset + 5, right: offset + 145, header }]);

// A replay of what the recogniser returns, one reply per call: a line read at
// 90, a { text, confidence } line, or a list of texts read as separate lines.
async function recognize(frames, replies) {
  const widths = [];
  const lineOf = (text, confidence = 90) => ({
    text, confidence, words: text.split(' ').map(text => ({ text, confidence })),
  });
  const worker = { async recognize(image) {
    const reply = replies[widths.length];
    widths.push(image.width);
    const lines = Array.isArray(reply) ? reply.map(text => lineOf(text))
      : [typeof reply === 'string' ? lineOf(reply) : lineOf(reply.text, reply.confidence)];
    return { data: { blocks: [{ paragraphs: [{ lines }] }] } };
  } };
  return { result: await recoverBannerRows(worker, frames.map(f => f.canvas)), calls: widths.length, widths };
}

test('row locations follow the panel and a blank frame has no location', () => {
  const first = findBannerRows(panel().image);
  const moved = findBannerRows(panel(110).image);
  assert.equal(moved[0].left - first[0].left, 110);
  assert.ok(first[0].top + first[0].height <= first[1].top);
  assert.equal(findBannerRows(panel(0, true).image), null);
});

test('a faint panel edge locates the rows when no strong edge does', () => {
  const strong = findBannerRows(panel().image);
  // The pink-gray screen draws its separator 6.75-27.5 brighter than the panel.
  assert.deepEqual(findBannerRows(panel(0, false, 25).image), strong);
  assert.equal(findBannerRows(panel(0, false, 8).image), null);
});

test('a strong edge keeps its rows even when a longer faint edge has rows too', () => {
  const twoPanels = leftHeader => frameOf(310, [
    { left: 5, right: 145, header: leftHeader },
    { left: 150, right: 305, header: 25 },
  ]).image;
  assert.ok(findBannerRows(twoPanels(180)).every(box => box.left < 150));
  // Among edges of one strength, the longer is tried first.
  assert.ok(findBannerRows(twoPanels(25)).every(box => box.left >= 150));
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
  // A misread timer still shows its clock, and is not read a second time.
  const timer = 'a (E200) TIME LMT 00:00)!';
  const misread = await recognize([panel(), panel()], ['STEEL NEEDLE', timer, 'STEEL NEEDLE', timer]);
  assert.deepEqual(misread.result.artists, []);
  assert.equal(misread.calls, 4);
});

test('a faint artist row is read once more at twice the size', async () => {
  const faint = { text: 'D.J. Amuro', confidence: 20 };
  const clear = { text: 'D.J. Amuro', confidence: 92 };
  const read = await recognize([panel(), panel()], ['AA', faint, clear, 'AA', faint, clear]);
  assert.deepEqual(read.result.artists, ['D.J. Amuro']);
  assert.equal(read.calls, 6);
  assert.equal(read.widths[2], read.widths[1] * 2);
  // The enlarged reading has to be confident as well.
  const still = await recognize([panel(), panel()], ['AA', faint, faint, 'AA', faint, faint]);
  assert.deepEqual(still.result.artists, []);
  // A row read as two lines is also read again.
  const split = await recognize([panel(), panel()], ['AA', ['dj', 'REMO-CON'], 'dj REMO-CON', 'AA', ['dj', 'REMO-CON'], 'dj REMO-CON']);
  assert.deepEqual(split.result.artists, ['dj REMO-CON']);
});

test('a title row is never read a second time', async () => {
  const unclear = ['feat.', 'Aikapin'];
  const read = await recognize([panel(), panel()], [unclear, 'RoughSkreamZ', unclear, 'RoughSkreamZ']);
  assert.deepEqual(read.result, { titles: [], artists: ['RoughSkreamZ'] });
  assert.equal(read.calls, 4);
});
