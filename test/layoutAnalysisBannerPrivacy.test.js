import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeVideoBanner } from '../src/features/layoutAnalysis/ocrVideo.js';

// A crop with a bright strip over a dark panel and two centred light rows,
// which findBannerRows takes for a title and an artist row. No difficulty badge.
const WIDTH = 320, HEIGHT = 100;
const TITLE_TOP = 20, ARTIST_TOP = 32;
const panelImage = (rows) => {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  const fill = (top, bottom, left, right, value) => {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) data.fill(value, (y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3);
    }
  };
  fill(0, HEIGHT, 0, WIDTH, 20);
  if (rows) {
    fill(0, 10, 0, WIDTH, 200);
    fill(TITLE_TOP, TITLE_TOP + 8, 120, 200, 230);
    fill(ARTIST_TOP, ARTIST_TOP + 6, 130, 190, 230);
  }
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width: WIDTH, height: HEIGHT, data };
};

// A fake canvas. A crop records which row it copied, so the fake recogniser can
// answer per row the way Tesseract would for that frame.
const frame = (image, reads) => {
  const canvas = {
    width: WIDTH, height: HEIGHT, reads,
    getContext: () => ({ getImageData: () => image }),
    ownerDocument: {
      createElement: () => {
        const crop = { reads, row: null };
        crop.getContext = () => ({
          fillRect() {}, putImageData() {},
          drawImage: (source, left, top) => { crop.row = top < (TITLE_TOP + ARTIST_TOP) / 2 ? 'title' : 'artist'; },
          getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        });
        return crop;
      },
    },
  };
  return { canvas };
};

const worker = {
  recognize: async (target) => {
    if (target.row) return { data: { ...target.reads[target.row] } };
    return { data: { text: '', blocks: [] } };
  },
};

test('badge-less rows seen in one frame only never send partial text', async () => {
  // A broadcast overlay in one of five frames, read with almost no confidence.
  const overlay = { title: { text: 'streamerName', confidence: 1 }, artist: { text: 'Discord tester001', confidence: 1 } };
  const blank = panelImage(false);
  const frames = [frame(panelImage(true), overlay), ...Array.from({ length: 4 }, () => frame(blank, overlay))];
  const value = await recognizeVideoBanner(worker, frames, null);
  assert.deepEqual(value.evidence.titles, []);
  assert.deepEqual(value.evidence.artists, []);
  assert.deepEqual(value.evidence.fragments, []);
  assert.deepEqual(value.evidence.bannerLines, []);
});

test('badge-less rows at one position in several frames may send readable partial text only', async () => {
  const image = panelImage(true);
  const damaged = { title: { text: 'BE F 0 | (Long English Subtitle)', confidence: 62 },
    artist: { text: 'Some Composer', confidence: 64 } };
  const value = await recognizeVideoBanner(worker, Array.from({ length: 5 }, () => frame(image, damaged)), null);
  assert.ok(value.evidence.fragments.includes('Long English Subtitle'), JSON.stringify(value.evidence));
  assert.ok(value.evidence.bannerLines.includes('Some Composer'));

  const faint = { title: { text: 'BE F 0 | (Long English Subtitle)', confidence: 12 },
    artist: { text: 'Some Composer', confidence: 9 } };
  const weak = await recognizeVideoBanner(worker, Array.from({ length: 5 }, () => frame(image, faint)), null);
  assert.deepEqual(weak.evidence.fragments, []);
  assert.deepEqual(weak.evidence.bannerLines, []);
});
