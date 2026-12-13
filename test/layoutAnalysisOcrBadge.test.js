import test from 'node:test';
import assert from 'node:assert/strict';
import { findDifficultyBadges, locateDifficulty } from '../src/features/layoutAnalysis/ocrBadge.js';
import { readLabels, levelTokens, voteLevels } from '../src/features/layoutAnalysis/ocrLabels.js';

const colors = { NORMAL: [20, 61, 147], HYPER: [132, 88, 4], ANOTHER: [128, 2, 3], LEGGENDARIA: [96, 12, 132] };
const white = [240, 240, 240];

const frame = (plates, width = 1200, noise = false) => {
  const height = Math.round(width / 5.5);
  const data = new Uint8ClampedArray(width * height * 4);
  const paint = (x, y, rgb) => {
    const offset = (y * width + x) * 4;
    const change = noise ? (x * 17 + y * 31) % 25 - 12 : 0;
    data.set(rgb.map(value => value + change), offset);
    data[offset + 3] = 255;
  };
  for (const { side, color, level = true, glyphs = true, shift = 0, glare = false, occluded = false } of plates) {
    const w = Math.round(width * 0.154), h = Math.round(height * 0.12);
    const left = Math.round(width * ((side === 'P1' ? 0.41 : 0.72) + shift) - w / 2);
    const top = Math.round(height * 0.51);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (occluded && x > w / 2) continue;
        if (x < h * 0.25 - Math.min(y, h - y) || w - x < h * 0.25 - Math.min(y, h - y)) continue;
        const text = glyphs && y > h * 0.26 && y < h * 0.76 && x > w * 0.22 && x < w * 0.78 && x % 6 < 2;
        const reflection = glare && x > w * 0.12 && x < w * 0.26 && y > h * 0.2 && y < h * 0.7;
        paint(left + x, top + y, text || reflection ? white : colors[color]);
      }
    }
    if (level) for (let y = Math.round(h * 1.2); y < h * 1.76; y++) {
      for (let x = Math.round(w * 0.3); x < w * 0.7; x += 4) paint(left + x, top + y, white);
    }
  }
  return { data, width, height };
};

test('all badge hues follow both player slots through rescaling, drift, noise and glare', () => {
  for (const width of [400, 800, 1200]) for (const side of ['P1', 'P2']) {
    for (const color of Object.keys(colors)) {
      const found = findDifficultyBadges(frame([{ side, color, shift: 0.025, glare: true }], width, true));
      assert.equal(found.length, 1);
      assert.equal(found[0].difficulty, color);
      assert.equal(found[0].side, side);
    }
  }
});

test('no vote for a blank screen, coloured light, half badge or missing level label', () => {
  assert.deepEqual(findDifficultyBadges(frame([])), []);
  for (const mode of [{ glyphs: false }, { level: false }, { occluded: true }]) {
    assert.deepEqual(findDifficultyBadges(frame([{ side: 'P1', color: 'HYPER', ...mode }])), []);
  }
});

const p1 = { side: 'P1', color: 'ANOTHER' };
const p2 = { side: 'P2', color: 'HYPER' };
const both = findDifficultyBadges(frame([p1, p2]));
const left = both.find(item => item.side === 'P1');
const right = both.find(item => item.side === 'P2');

test('three distinct supporting frames are required and playfield side selects the active slot', () => {
  const five = [both, [], both, [], both];
  assert.equal(locateDifficulty(five, '1P').color, 'ANOTHER');
  assert.equal(locateDifficulty(five, 'P2').color, 'HYPER');
  assert.equal(locateDifficulty(five, null).ambiguous, true);
  // With the side unknown, a badge in both slots leaves the active player unknown,
  // whichever was seen more often: the other one may be hidden or compressed away.
  assert.deepEqual(locateDifficulty([[left], [left], [left], [right], []], null),
    { boxes: [], color: null, ambiguous: true });
  const mostlyRight = [[left, right], [left, right], [right], [right], [right]];
  assert.deepEqual(locateDifficulty(mostlyRight, null), { boxes: [], color: null, ambiguous: true });
  assert.equal(locateDifficulty(mostlyRight, '2P').color, 'HYPER');
  assert.equal(locateDifficulty([[left], [left], [left], [], []], null).color, 'ANOTHER');
  assert.equal(locateDifficulty([[left], [left], [left], [], []], '2P').ambiguous, true);
  assert.equal(locateDifficulty([[left, left, left], [left], [], [], []], '1P').color, null);
  const moved = { ...left, left: left.left + left.width };
  assert.equal(locateDifficulty([[left], [left], [moved], [], []], 'P1').color, null);
  const yellow = { ...left, difficulty: 'HYPER' };
  assert.equal(locateDifficulty([[left], [yellow], [yellow], [left], [yellow]], 'P1').color, 'HYPER');
});

test('level substitutions stay inside a level marker and one frame cannot cast two votes', () => {
  assert.equal(voteLevels(['Lv.II', 'Lv. I I', 'Lv.12'].map(levelTokens)).best.level, 11);
  assert.deepEqual(voteLevels(['Lv.I2', 'Lv.12', 'Lv.12 Lv.12'].map(levelTokens)).best, { level: 12, frames: 3 });
  assert.equal(voteLevels(['Lv.12 Lv.12', 'I2', 'Lv.11 Lv.12'].map(levelTokens)).best, null);
  assert.equal(voteLevels(['Lv.13', 'Lv.0', 'R5'].map(levelTokens)).best, null);
});

const mockCanvas = { ownerDocument: { createElement: () => ({ getContext: () => ({
  fillRect() {}, drawImage() {}, getImageData: () => ({ data: [] }), putImageData() {},
}) }) } };
const recognizeLabels = (initial, retry = []) => {
  const answers = [...initial, ...retry];
  const worker = { recognize: async (canvas, params) => ({ data: {
    text: params.tessedit_char_whitelist.startsWith('L') ? 'Lv.I2' : answers.shift(),
  } }) };
  const active = Array.from({ length: 3 }, () => ({ canvas: mockCanvas, badge: left, lines: [] }));
  return readLabels(worker, active, { color: 'ANOTHER' });
};

test('colour can stand alone, conflicts are re-read and unresolved ones are withheld', async () => {
  const color = await recognizeLabels(['', '', '']);
  assert.deepEqual(color.difficulties, ['ANOTHER']);
  assert.equal(color.colorDifficulty, 'ANOTHER');
  assert.equal(color.textDifficulty, null);
  assert.equal(color.difficultyEvidence, 'COLOR');
  const both = await recognizeLabels(['ANOTHER', 'ANOTHER', '']);
  assert.deepEqual(both.difficulties, ['ANOTHER']);
  assert.equal(both.colorDifficulty, 'ANOTHER');
  assert.equal(both.textDifficulty, 'ANOTHER');
  assert.equal(both.difficultyEvidence, 'COLORED_TEXT');
  const recovered = await recognizeLabels(['HYPER', 'HYPER', ''], ['ANOTHER', 'ANOTHER', '']);
  assert.equal(recovered.difficultyConflict, false);
  assert.equal(recovered.textDifficulty, 'ANOTHER');
  assert.equal(recovered.difficultyEvidence, 'COLORED_TEXT');
  assert.deepEqual(recovered.difficulties, ['ANOTHER']);
  const conflict = await recognizeLabels(['HYPER', 'HYPER', ''], ['HYPER', '', 'HYPER']);
  assert.equal(conflict.difficultyConflict, true);
  assert.equal(conflict.colorDifficulty, 'ANOTHER');
  assert.equal(conflict.textDifficulty, 'HYPER');
  assert.equal(conflict.difficultyEvidence, null);
  assert.deepEqual(conflict.difficulties, []);
  assert.equal(conflict.levels.best.level, 12);
});

test('a skin with no located colour still allows repeated text but not a single hit', async () => {
  const textOnly = texts => readLabels(null, texts.map(text => ({ text })), { color: null });
  const text = await textOnly(['HYPER', '', 'HYPER']);
  assert.deepEqual(text.difficulties, ['HYPER']);
  assert.equal(text.colorDifficulty, null);
  assert.equal(text.textDifficulty, 'HYPER');
  assert.equal(text.difficultyEvidence, 'TEXT');
  const weak = await textOnly(['HYPER', '', '']);
  assert.deepEqual(weak.difficulties, []);
  assert.equal(weak.textDifficulty, null);
  assert.equal(weak.difficultyEvidence, null);
  assert.equal((await textOnly(['NORMAL', 'HYPER', 'NORMAL'])).difficultyConflict, true);
});

test('a score graph can shift the 2P badge left of centre without mirroring the glyphs', () => {
  const image = frame([{ side: 'P2', color: 'NORMAL', shift: -0.38 }]);
  const { data, width } = image;
  for (const top of [42, 77]) {
    for (let y = top; y < top + 9; y++) for (let x = 122; x < 224; x += 2) {
      data.set(white, (y * width + x) * 4);
    }
  }
  const boxes = findDifficultyBadges(image);
  assert.equal(boxes[0].side, 'P2');
  assert.equal(locateDifficulty([boxes, boxes, boxes], 'P2').color, 'NORMAL');
  assert.ok(locateDifficulty([boxes, boxes, boxes], 'P1').ambiguous);
});
