import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseCheck } from '../scripts/layout-analysis/accuracyGate.mjs';
import { compare, measure, summarize, validateCases } from '../scripts/layout-analysis/accuracyMetrics.mjs';

test('independent labels, repeated samples, tied charts and split leakage', () => {
  const row = { id: 'a', mode: 'file', split: 'development', file: 'a.mp4',
    answer: { songKey: 'a', title: 'AA', difficulty: 'NORMAL', level: 8 } };
  assert.throws(() => validateCases([row, { ...row, id: 'b', split: 'evaluation' }]));
  assert.throws(() => validateCases([{ ...row, answer: { layout: '1234567' } }]));
  const one = measure(row, { titles: ['AA'] }, { songs: [{ songKey: 'a', recommendedTextageChartKey: null }] }, null, {});
  const two = measure(row, {}, {}, null, {});
  assert.equal(one.metrics.chart1, false);
  assert.equal(one.metrics.layout1, null);
  assert.equal(summarize([one, two]).videos, 1);
  assert.deepEqual(compare([one], [two]).map(r => r.metric), ['title', 'song1', 'song3']);
});

test('development clips, repeat points, missing negatives and simulated sharing cannot qualify for release', () => {
  const cases = ['youtube', 'file'].flatMap(mode => ['P1', 'P2'].flatMap(side =>
    ['NORMAL', 'HYPER', 'ANOTHER', 'LEGGENDARIA'].map(difficulty => ({
      id: side + difficulty, split: 'evaluation', mode,
      answer: { songKey: 'abc', title: 'ABC', side, difficulty, layout: '1234567', independent: true },
    }))));
  cases.push({ id: 'none', mode: 'file', split: 'evaluation', answer: { noSong: true } });
  const rows = cases.map(c => measure(c, { titles: ['ABC'], difficulties: [c.answer.difficulty] },
    c.answer.songKey ? { songs: [{ songKey: 'abc', recommendedTextageChartKey: 'abc:SP:' + c.answer.difficulty }] }
      : {}, null, {}));
  const gate = (rs, version = 'v2') => releaseCheck(cases, rs, version, []);
  assert.equal(gate(rows).ready, true);
  assert.equal(gate(rows.slice(0, -1)).ready, false);
  assert.equal(gate(rows.map(r => ({ ...r, mode: r.mode === 'youtube' ? 'simulated' : r.mode }))).ready, false);
  assert.equal(gate(rows.map(r => ({ ...r, split: 'development' }))).ready, false);
  assert.equal(gate(rows, 'v3').independentLayoutVideos, 8);
  assert.equal(gate(rows, 'v3').ready, false);
  assert.equal(releaseCheck(cases, rows, 'v2', [{ metric: 'chart1' }]).ready, false);
});
