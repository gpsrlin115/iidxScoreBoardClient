import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { measure } from '../scripts/layout-analysis/accuracyMetrics.mjs';

let vite, CandidateList;

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'error' });
  ({ default: CandidateList } = await vite.ssrLoadModule('/src/components/layout-analysis/CandidateList.jsx'));
});

after(async () => { await vite?.close(); });

const chart = (songKey, chartType, level) => ({ songKey, chartType, level, textageChartKey: songKey + ':SP:' + chartType });
// The server shows editions with one title and artist as one song and keeps each edition's charts.
const merged = { songKey: 'celeb', title: 'celebrate', artist: 'JJ COMPANY', version: '1', evidence: [],
  recommendedTextageChartKey: null,
  charts: [chart('celeb', 'ANOTHER', 8), chart('celeb4', 'ANOTHER', 8), chart('celeb4', 'NORMAL', 3)] };
const render = song => renderToStaticMarkup(createElement(CandidateList, { candidates: [song], selected: null, onSelect() {} }));

test('a song card names the edition of each chart only when it holds several', () => {
  const html = render(merged);
  assert.equal(html.match(/<section/g).length, 1);
  assert.equal(html.match(/<label/g).length, 3);
  assert.match(html, /celeb4/);
  assert.doesNotMatch(render({ ...merged, songKey: 'r5', title: 'R5', charts: [chart('r5', 'ANOTHER', 11)] }), /r5/);
});

test('an edition inside a song card counts as that song', () => {
  const row = { id: 'x', mode: 'file', split: 'development', answer: { songKey: 'celeb4', difficulty: 'NORMAL' } };
  const result = measure(row, {}, { songs: [merged] }, null, {});
  assert.equal(result.metrics.song1, true);
  assert.equal(result.metrics.song3, true);
  assert.equal(measure({ ...row, answer: { songKey: 'r5' } }, {}, { songs: [merged] }, null, {}).metrics.song3, false);
});
