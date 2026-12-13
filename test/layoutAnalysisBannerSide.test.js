import test from 'node:test';
import assert from 'node:assert/strict';
import { bannerSide } from '../src/features/layoutAnalysis/prepareAnalysis.js';

// A measured 2P field was reported as 1P, and passing that side hid the only
// badge on screen. Only a side the user picked may filter the badges.
test('only a side the user chose filters the difficulty badges', () => {
  assert.equal(bannerSide(null), null);
  assert.equal(bannerSide({ side: 'P1', source: 'browser-auto-multi' }), null);
  assert.equal(bannerSide({ side: 'P2', source: 'browser-manual' }), null);
  assert.equal(bannerSide({ side: 'P2', source: 'browser-manual', sideChosen: true }), 'P2');
  assert.equal(bannerSide({ side: 'P1', sideChosen: 'yes' }), null);
});
