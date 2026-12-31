import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVideoTitle, songSearchRequest } from '../src/features/layoutAnalysis/songSearch.js';
import { releaseCheck } from '../scripts/layout-analysis/accuracyGate.mjs';
import { compare, measure, summarize, validateCases } from '../scripts/layout-analysis/accuracyMetrics.mjs';

test('standalone SP markers and result text are distinct from real song names', () => {
  for (const [tag, expected] of Object.entries({ SPN: 'NORMAL', SPH: 'HYPER', SPA: 'ANOTHER', SPL: 'LEGGENDARIA' })) {
    assert.deepEqual(parseVideoTitle('IIDX 33 5.1.1. [' + tag + '] EX-Hard Clear'),
      { videoTitle: '5.1.1.', videoDifficulty: expected });
  }
  assert.deepEqual(parseVideoTitle('SPACE SPA'), { videoTitle: 'SPACE', videoDifficulty: 'ANOTHER' });
  assert.deepEqual(parseVideoTitle('SPACE SPLASH'), { videoTitle: 'SPACE SPLASH' });
  assert.deepEqual(parseVideoTitle('HARD BRAIN (spa)'), { videoTitle: 'HARD BRAIN', videoDifficulty: 'ANOTHER' });
  assert.deepEqual(parseVideoTitle('冥 SPA / AA SPH'), {});
  assert.deepEqual(parseVideoTitle(), {});
  assert.deepEqual(parseVideoTitle('SPA'), {});
  assert.deepEqual(parseVideoTitle('花冠ＳＰＡ'), { videoTitle: '花冠SPA' });
});

test('bounded evidence, metadata and explicit choice remain independent', () => {
  const request = songSearchRequest({ query: ' V ', difficulty: 'NORMAL', youtube: { title: 'AA SPH' },
    ocr: { raw: ['private'], difficultyEvidence: 'COLOR', difficultyConflict: true, evidence: { raw: ['private'],
      titles: ['AA', 'AA'], artists: ['A'.repeat(300)], fragments: ['longer'], level: 13,
      bannerLines: Array.from({ length: 20 }, (_, i) => String(i)), difficulties: ['HYPER', 'UNKNOWN'] } } });
  assert.deepEqual(request.screenOcr.titles, ['AA']);
  assert.equal(request.screenOcr.difficultyEvidence, 'COLOR');
  assert.equal(request.query, 'V');
  assert.equal(request.videoDifficulty, 'HYPER');
  assert.equal(request.difficulty, 'NORMAL');
  assert.equal(request.difficultyConflict, true);
  assert.equal(request.screenOcr.artists[0].length, 255);
  assert.equal(request.screenOcr.bannerLines.length, 12);
  assert.equal(request.screenOcr.level, null);
  assert.deepEqual(request.screenOcr.difficulties, ['HYPER']);
});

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

test('keep bracketed song names while separating player and cabinet information', () => {
  assert.deepEqual(parseVideoTitle('【IIDX】PIT A PAT (SPN 2P正規)'), { videoTitle: 'PIT A PAT', videoDifficulty: 'NORMAL' });
  assert.deepEqual(parseVideoTitle('【SPN 2P 正規】曲名【beatmania IIDX 30 RESIDENT】'), { videoTitle: '曲名', videoDifficulty: 'NORMAL' });
  assert.deepEqual(parseVideoTitle('【beatmania IIDX】[E] / artist(SPA)2P正規FC'), { videoTitle: '[E]', videoDifficulty: 'ANOTHER' });
  assert.deepEqual(parseVideoTitle('【beatmania IIDX 33】Astra Blaze (SPN☆06)【1P・正規譜面】'),
    { videoTitle: 'Astra Blaze', videoDifficulty: 'NORMAL' });
});

test('each chart in a video is one sample, and every sampled chart is scored', () => {
  // One video per group with a point for each difficulty. Only the NORMAL point was right.
  const cases = ['youtube', 'file'].flatMap(mode => ['P1', 'P2'].flatMap(side =>
    ['NORMAL', 'HYPER', 'ANOTHER', 'LEGGENDARIA'].map((difficulty, index) => ({
      id: 'clip' + side, split: 'evaluation', mode, at: 10 * (index + 1),
      answer: { songKey: 'abc', title: 'ABC', side, difficulty },
    }))));
  cases.push({ id: 'none', mode: 'file', split: 'evaluation', answer: { noSong: true } });
  const rows = cases.map(c => {
    const right = c.answer.difficulty === 'NORMAL';
    return measure(c, { titles: ['ABC'], difficulties: ['NORMAL'] }, c.answer.songKey
      ? { songs: [{ songKey: 'abc', recommendedTextageChartKey: right ? 'abc:SP:NORMAL' : null }] } : {}, null, {});
  });
  const result = releaseCheck(cases, rows, 'v2', []);
  assert.equal(result.ready, false);
  for (const group of ['file-P1', 'file-P2', 'youtube-P1', 'youtube-P2']) {
    assert.ok(result.reasons.includes(group + '-difficulty'), group);
    assert.ok(result.reasons.includes(group + '-chart1'), group);
  }

  // A later point of the same chart is a repeat: the first, predeclared point is the sample.
  const repeat = cases.map(c => c.answer.songKey ? { ...c, answer: { ...c.answer, difficulty: 'NORMAL' } } : c);
  const repeated = repeat.map((c, index) => measure(c, { titles: ['ABC'], difficulties: ['NORMAL'] }, c.answer.songKey
    ? { songs: [{ songKey: 'abc', recommendedTextageChartKey: index % 4 ? null : 'abc:SP:NORMAL' }] } : {}, null, {}));
  const counted = releaseCheck(repeat, repeated, 'v2', []);
  assert.ok(!counted.reasons.some(reason => /-(?:difficulty|chart1|song3)$/.test(reason)), counted.reasons.join());
  assert.ok(counted.reasons.includes('missing-P1-HYPER'));
});

test('one upload cannot sit in both splits under another name or manifest', () => {
  const dev = { id: 'dev', mode: 'youtube', split: 'development', videoId: 'abcdefghijk' };
  for (const other of [{ videoId: 'abcdefghijk' }, { url: 'https://www.youtube.com/watch?v=abcdefghijk&t=30' },
    { url: 'https://youtu.be/abcdefghijk' }, { mode: 'file', file: 'videos/abcdefghijk.mp4' }]) {
    const row = { id: 'eval', mode: 'youtube', split: 'evaluation', ...other };
    assert.throws(() => validateCases([dev, row]), /overlaps/, JSON.stringify(other));
    assert.throws(() => validateCases([row], [dev]), /overlaps/, JSON.stringify(other));
  }
  // Another manifest is only checked for overlap, not for repeated points of its own.
  assert.doesNotThrow(() => validateCases([{ ...dev, id: 'eval', split: 'evaluation', videoId: 'bbbbbbbbbbb' }],
    [dev, { ...dev }]));
});
