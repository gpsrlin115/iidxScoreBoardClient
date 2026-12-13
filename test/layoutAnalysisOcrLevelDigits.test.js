import test from 'node:test';
import assert from 'node:assert/strict';
import { pairedLevelStrokes } from '../src/features/layoutAnalysis/ocrLevelDigits.js';
import { readLabels } from '../src/features/layoutAnalysis/ocrLabels.js';

function plate({ marker = true, bars = [58, 77], wide = false } = {}) {
  const width = 100, height = 25;
  const data = new Uint8ClampedArray(width * height * 4).fill(156);
  const paint = (left, top, w, h) => {
    for (let y = top; y < top + h; y++) {
      for (let x = left; x < left + w; x++) data.set([234, 238, 244, 255], (y * width + x) * 4);
    }
  };
  if (marker) {
    paint(15, 3, 3, 12);
    paint(15, 13, 13, 2);
    paint(29, 9, 16, 3);
  }
  for (const left of bars) paint(left, 3, 3, 12);
  if (wide) paint(77, 3, 12, 3);
  return { width, height, data };
}

test('only paired thin strokes after a bright level marker can recover ambiguous ones', () => {
  assert.equal(pairedLevelStrokes(plate()), 'II');
  for (const params of [{ marker: false }, { bars: [58] }, { bars: [58, 63] }, { bars: [58, 71, 82] }, { wide: true }]) {
    assert.equal(pairedLevelStrokes(plate(params)), null);
  }
});

test('a truncated label cannot turn a pair into level one or overrule another complete level', async () => {
  const canvas = {
    getContext: () => ({ getImageData: () => plate() }),
    ownerDocument: { createElement: () => ({ getContext: () => ({
      fillRect() {}, drawImage() {}, getImageData: () => ({ data: [] }), putImageData() {},
    }) }) },
  };
  const frames = Array.from({ length: 3 }, () => ({
    canvas, badge: { left: 0, top: 0, width: 170, height: 24 }, lines: [],
  }));
  for (const [reading, expected] of [['LVL', 11], ['', 11], ['Lv.I2', 12]]) {
    const worker = { recognize: async (_, params) => ({ data: {
      text: params.tessedit_char_whitelist.startsWith('L') ? reading : 'HYPER',
    } }) };
    const labels = await readLabels(worker, frames, { color: 'HYPER' });
    assert.deepEqual(labels.levels.best, { level: expected, frames: 3 });
  }
});
