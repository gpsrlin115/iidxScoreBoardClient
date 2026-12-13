import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleBannerFrame } from '../src/features/layoutAnalysis/ocr.js';

// A 1280x720 share whose 960x540 game picture sits inside black bars.
const SHARE = { width: 1280, height: 720 };
const GAME = { x: 160, y: 90, width: 960, height: 540 };

// A canvas that renders the scene for whatever source rectangle was drawn
// into it, and records where each crop was taken from.
const crops = [];
const canvas = () => {
  const target = { width: 0, height: 0 };
  let source = null;
  target.getContext = () => ({
    drawImage: (frame, ...args) => {
      source = args.length === 8 ? { x: args[0], y: args[1], width: args[2], height: args[3] }
        : { x: 0, y: 0, ...SHARE };
      crops.push(source);
    },
    getImageData: (x, y, width, height) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          const sx = source.x + (column + 0.5) * source.width / width;
          const sy = source.y + (row + 0.5) * source.height / height;
          const inside = sx >= GAME.x && sx < GAME.x + GAME.width && sy >= GAME.y && sy < GAME.y + GAME.height;
          data.fill(inside ? 160 : 0, (row * width + column) * 4, (row * width + column) * 4 + 3);
          data[(row * width + column) * 4 + 3] = 255;
        }
      }
      return { width, height, data };
    },
  });
  return target;
};

const sample = (contentRect) => {
  globalThis.document = { createElement: canvas };
  crops.length = 0;
  try {
    const video = { videoWidth: SHARE.width, videoHeight: SHARE.height, srcObject: {} };
    const result = sampleBannerFrame({}, video, contentRect, { v2: true });
    return { result, crops: [...crops] };
  } finally {
    delete globalThis.document;
  }
};

test('a whole-tab share reads the banner from the same game crop as the accuracy runner', () => {
  // The runner passes no rectangle; the app passes the whole shared tab.
  const runner = sample(null);
  const app = sample({ x: 0, y: 0, ...SHARE });
  for (const { result } of [runner, app]) {
    assert.deepEqual(result.rect, GAME);
    assert.ok(result.measured);
  }
  const bannerCrop = ({ crops: list }) => list.at(-1);
  assert.deepEqual(bannerCrop(app), bannerCrop(runner));
  assert.deepEqual(bannerCrop(app), { x: 314, y: 90, width: 595, height: 108 });
});

test('bars are measured inside an automatic player rectangle, never outside it', () => {
  const player = { x: 80, y: 45, width: 1120, height: 630 };
  const { result } = sample(player);
  for (const name of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(result.rect[name] - GAME[name]) <= 2, name);
});

test('a rectangle the viewer drew is read as drawn', () => {
  const { result, crops: list } = sample({ x: 0, y: 0, ...SHARE, manual: true });
  assert.equal(result.measured, undefined);
  assert.deepEqual(list, [{ x: 205, y: 0, width: 794, height: 144 }]);
});
