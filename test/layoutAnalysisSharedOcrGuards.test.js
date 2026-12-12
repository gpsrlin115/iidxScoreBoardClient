import test from 'node:test';
import assert from 'node:assert/strict';
import { extractChartText } from '../src/features/layoutAnalysis/ocrText.js';

const line = (text, bbox, confidence = 85, wordConfidence = confidence) => ({
  text, bbox, confidence,
  words: text.split(' ').map((word) => ({ text: word, confidence: wordConfidence })),
});

// A title over the line pairing takes for its artist, then the difficulty.
const frame = (title, under) => ({
  width: 1000,
  height: 200,
  text: `EXTRA STAGE\n${title}\n${under.text}\nANOTHER`,
  lines: [
    line('EXTRA STAGE', { x0: 370, x1: 610, y0: 5, y1: 23 }),
    line(title, { x0: 370, x1: 560, y0: 42, y1: 69 }),
    under,
    line('ANOTHER', { x0: 410, x1: 515, y0: 120, y1: 134 }),
  ],
});

const shared = (frames) => extractChartText(frames.flatMap((item) => item.lines),
  frames.map((item) => item.text), { sharedFrames: frames });

const artistBox = { x0: 400, x1: 530, y0: 73, y1: 85 };

test('a line read faintly under the title is not sent as the artist', () => {
  // Its words passed, but the line as a whole read below 50.
  const faint = () => frame('HARD BRAIN', line('AJURIKA', artistBox, 45, 60));
  const read = shared([faint(), faint(), faint()]);
  assert.equal(read.titles[0], 'HARD BRAIN');
  assert.deepEqual(read.artists, []);
  const clear = () => frame('HARD BRAIN', line('AJURIKA', artistBox, 90));
  assert.deepEqual(shared([clear(), clear()]).artists, ['AJURIKA']);
});

test('a timer under the title is not sent as the artist', () => {
  // As read under STEEL NEEDLE, the same in two frames. Only "TIME" is a screen word.
  const timed = () => frame('STEEL NEEDLE', line('a (E200) TIME LMT 00:00)!', artistBox, 90));
  const read = shared([timed(), timed(), timed()]);
  assert.equal(read.titles[0], 'STEEL NEEDLE');
  assert.deepEqual(read.artists, []);
});

test('banner text with a decoration line before the difficulty sends no title', () => {
  // No line boxes, so only the banner text can give a title. A decoration line
  // between the artist and the difficulty would make the artist the title.
  const unboxed = (text) => ({ width: 1000, height: 200, lines: [], text });
  const shifted = unboxed('EXTRA STAGE\nDragon Mausoleum\nBEMANI Sound Team\nRN — — ーー 一\nLEGGENDARIA');
  assert.deepEqual(shared([shifted, shifted, shifted]).titles, []);
  const plain = unboxed('EXTRA STAGE\nHARD BRAIN\nAJURIKA\nANOTHER');
  assert.deepEqual(shared([plain, plain]).titles, ['HARD BRAIN']);
});
