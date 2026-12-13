import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVideoTitle, songSearchRequest } from '../src/features/layoutAnalysis/songSearch.js';
import { buildAutoPayload } from '../src/features/layoutAnalysis/payload.js';
import { releaseCheck } from '../scripts/layout-analysis/accuracyGate.mjs';
import { checkedAutoResult, readableArea, sameField, repeatedLaneProblem } from '../src/features/layoutAnalysis/analysisQuality.js';
import { fuseBands } from '../src/features/layoutAnalysis/bandFusion.js';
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
  const body = buildAutoPayload({ inputSource: 'LOCAL_FILE', search: { ...request, raw: 'private', screenOcr: { ...request.screenOcr, raw: 'private' } }, chartId: 5, observedNotes: {
    geometry: { raw: 'private' }, schemaVersion: 'observed-notes-v1', durationMs: 1000, fps: 60,
    events: [{ timeMs: 5, lane: 0, image: 'private' }], capture: { raw: 'private' },
  } });
  assert.ok(!JSON.stringify(body).includes('private'));
  assert.equal(body.chartId, undefined);
  assert.deepEqual(body.observedNotes.laneEventCounts, [1,0,0,0,0,0,0,0]);
});

test('R5-like narrow crop and duplicate onset sequences are rejected, ordinary chords pass', () => {
  const geometry = { x: 25, width: 290, visibleTopY: 150, visibleBottomY: 445, judgementY: 460, side: 'P1' };
  assert.ok(readableArea(geometry, 1280, 720));
  assert.ok(!readableArea({ ...geometry, visibleTopY: 430 }, 1280, 720));
  assert.ok(sameField(geometry, { ...geometry, judgementY: 464, visibleTopY: 165 }));
  assert.ok(!sameField(geometry, { ...geometry, x: 250 }));
  assert.ok(!sameField(geometry, { ...geometry, side: 'P2' }));
  const events = Array.from({ length: 24 }, (_, i) => [0,1,2].map(lane => ({ timeMs: 67 * i, lane }))).flat();
  assert.ok(repeatedLaneProblem({ events }));
  assert.equal(repeatedLaneProblem({ events: events.filter(e => e.lane !== 1 || e.timeMs < 650) }), null);
});

test('cross-height consensus follows a speed change, recovers missing taps and rejects flashes', () => {
  const truth = Array.from({ length: 40 }, (_, i) => ({ lane: i % 8, timeMs: 100 + i * 150, kind: 'tap' }));
  const counts = (events) => Array.from({ length: 8 }, (_, lane) => events.filter(e => e.lane === lane).length);
  const bands = [0,1,2,3,4].map(i => {
    const events = truth.filter((_, n) => i !== 0 || n % 7 !== 0).map(e => ({
      ...e, timeMs: e.timeMs + i * (e.timeMs < 3000 ? 40 : 25),
    }));
    events.push({ timeMs: 1050, lane: 7, kind: 'tap' });
    return { bandY: 100 + i * 20, fps: 60, events, laneEventCounts: counts(events), durationMs: 6000 };
  });
  const segments = [{ startMs: 0, endMs: 3000 }, { startMs: 3000, endMs: 6000 }];
  const merged = fuseBands(bands, bands[0], segments);
  assert.equal(merged.fusedWindows, 2);
  assert.deepEqual(merged.events.map(({ timeMs, lane }) => [timeMs, lane]), truth.map(({ timeMs, lane }) => [timeMs, lane]));
  assert.equal(fuseBands(bands.slice(0, 2), bands[0], segments), bands[0]);
  assert.equal(fuseBands([bands[0], bands[0], bands[0]], bands[0], segments), bands[0]);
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

test('automatic results require verified references, consistent segments and measured side', () => {
  const geometry = { side: 'P2' };
  const result = {
    status: 'MATCHED', side: 'P2', reference: { verified: true }, chart: { textageChartKey: 'aa:SP:NORMAL' },
    diagnostics: { comparisonComplete: true, segmentAgreement: true }, candidates: [{ playedLaneSources: '3214567' }],
  };
  assert.equal(checkedAutoResult(result, geometry), result);
  assert.equal(checkedAutoResult(result, { side: 'P1' }).reason, 'SIDE_CONFLICT');
  assert.equal(checkedAutoResult({ ...result, reference: {} }, geometry).reason, 'REFERENCE_UNVERIFIED');
  assert.deepEqual(checkedAutoResult({ ...result, diagnostics: {} }, geometry).candidates, []);
  const tie = { ...result, status: 'AMBIGUOUS', reason: 'LAYOUT_AMBIGUOUS' };
  assert.equal(checkedAutoResult(tie, geometry), tie);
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
