import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IMPORTED_AT, IIDX_ID, summaryData } from '../scripts/note-radar-mock-data.mjs';
import { growthData } from '../scripts/note-radar-mock-growth.mjs';
import { createNoteRadarStore } from '../src/features/noteRadar/resourceStore.js';
import { fileIssue } from '../src/features/noteRadar/growth/files.js';
import { hasGrowthSummary, increase, matchingCharts, percent, requestIssue, responseIssue } from '../src/features/noteRadar/growth/model.js';

const state = { scenario: 'normal', importedAt: IMPORTED_AT, goals: [] };
const summary = summaryData(state);
const file = (size = 100, name = '1234-5678_sp_score.csv') => ({ size, name });
const fixture = () => growthData(state, true);
const source = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the growth link, lazy page, route and deploy build all require explicit activation', () => {
  const flags = source('src/config/features.js');
  const app = source('src/App.jsx');
  const layout = source('src/pages/NoteRadarLayout.jsx');
  assert.match(flags, /ENABLE_NOTE_RADAR_GROWTH = ENABLE_NOTE_RADAR && import.meta.env.VITE_ENABLE_NOTE_RADAR_GROWTH === '1'/);
  assert.match(app, /NoteRadarGrowth = ENABLE_NOTE_RADAR_GROWTH \? lazy/);
  assert.match(app, /ENABLE_NOTE_RADAR_GROWTH && <Route path="growth"/);
  assert.match(layout, /ENABLE_NOTE_RADAR_GROWTH && !loading && !error && hasGrowthSummary\(summary\)/);
  assert.match(source('.env.example'), /^VITE_ENABLE_NOTE_RADAR_GROWTH=0$/m);
  assert.match(source('.github/workflows/deploy-frontend.yml'), /VITE_ENABLE_NOTE_RADAR_GROWTH: \$\{\{ vars\.VITE_ENABLE_NOTE_RADAR_GROWTH \|\| '0' \}\}/);
});

test('only a linked official 34 SP import allows recommendations', () => {
  assert.equal(hasGrowthSummary(summary), true);
  for (const changes of [{ release: '33' }, { playStyle: 'DP' }, { iidxId: null }, { importedAt: null }, { importedAt: 'bad' }]) {
    assert.equal(hasGrowthSummary({ ...summary, ...changes }), false);
  }
  assert.equal(hasGrowthSummary(undefined), false);
});

test('current and previous file choices have independent count, player and size limits', () => {
  const mb = 1024 * 1024;
  assert.equal(fileIssue(null, [file()], IIDX_ID), 'currentRequired');
  assert.equal(fileIssue(file(1), [], IIDX_ID), null);
  assert.equal(fileIssue(file(2 * mb), [file(mb, '1234-5678_sp_score (7).csv')], '12345678'), null);
  assert.equal(fileIssue(file(), Array(5).fill(file()), IIDX_ID), null);
  assert.equal(fileIssue(file(), Array(6).fill(file()), IIDX_ID), 'tooManyFiles');
  assert.equal(fileIssue(file(), [file(0)], IIDX_ID), 'fileSize');
  assert.equal(fileIssue(file(2 * mb + 1), [], IIDX_ID), 'fileSize');
  assert.equal(fileIssue(file(2 * mb), Array(3).fill(file(2 * mb)), IIDX_ID), null);
  assert.equal(fileIssue(file(2 * mb), [...Array(3).fill(file(2 * mb)), file(1)], IIDX_ID), 'totalSize');
  for (const name of ['1234-5678_dp_score.csv', '1234-5678_sp_score.csv.exe', 'renamed.csv', '1234-5678_sp_score ().csv']) {
    assert.equal(fileIssue(file(1, name), [], IIDX_ID), 'fileName');
  }
  assert.equal(fileIssue(file(), [file(1, '1111-2222_sp_score.csv')], IIDX_ID), 'GROWTH_WRONG_PLAYER');
});

test('reject stale imports, malformed scores, unknown attributes and broken sections', () => {
  assert.equal(responseIssue(fixture(), summary), null);
  assert.equal(responseIssue({ ...fixture(), gameRelease: '33' }, summary), 'outdated');
  assert.equal(responseIssue({ ...fixture(), importedAt: '2026-01-01T00:00:00Z' }, summary), 'outdated');
  for (const patch of [
    (data) => data.sections.pop(),
    (data) => { data.sections[2].type = 'SMALL'; },
    (data, chart) => { chart.chance = 1.1; },
    (data, chart) => { chart.attributes[0].category = 'OTHER'; },
    (data, chart) => { chart.attributes[0].firstExScore = chart.currentExScore; },
    (data, chart) => { chart.attributes[0].targetExScore = chart.maxExScore + 1; },
    (data, chart) => { chart.expectedIncrease = -1; },
  ]) {
    const result = fixture();
    patch(result, result.sections[0].charts[0]);
    assert.equal(responseIssue(result, summary), 'invalidResponse');
  }
});

test('overall order, attribute ranks, unplayed records and title filters are independent', () => {
  const { sections } = fixture();
  const small = sections[0].charts;
  const fresh = sections[2].charts;
  const snapshot = structuredClone(small);
  assert.deepEqual(matchingCharts(small, {}).map((r) => r.chart.chartId), [910001, 910002]);
  assert.equal(matchingCharts(small, {})[0].attributes[0].category, 'SCRATCH');
  const chords = matchingCharts(small, { category: 'CHORD' });
  assert.deepEqual(chords.map((r) => r.chart.chartId), [910002, 910001]);
  assert.equal(chords[1].stats.chance, 0.34);
  assert.equal(chords[1].attributes.length, 1);
  assert.equal(matchingCharts(small, { category: 'CHORD', level: '12' })[0].rank, 2);
  assert.equal(matchingCharts(small, { search: 'Ｃhorddrive' })[0].rank, 2);
  assert.equal(matchingCharts(fresh, { record: 'absent' })[0].chart.currentExScore, 0);
  assert.equal(matchingCharts(fresh, { record: 'present' })[0].chart.currentExScore, 1500);
  assert.deepEqual(small, snapshot);
});

test('missing estimates stay distinct from zero and small positive values', () => {
  const t = (key) => key;
  assert.equal(percent(null, t), 'radarGrowth.unknown');
  assert.equal(percent(0, t), '0%');
  assert.equal(percent(0.0002, t), 'radarGrowth.lowChance');
  assert.equal(percent(0.546, t), '54.6%');
  assert.equal(increase(null, t), 'radarGrowth.unknown');
  assert.equal(increase(0, t), '0.00');
  assert.equal(increase(0.009, t), 'radarGrowth.lowGain');
  assert.equal(increase(1.235, t), '+1.24');
});

test('request failures use known error keys and never repeat server messages', () => {
  const message = 'private synthetic filename';
  for (const type of ['DISABLED', 'RELEASE_UNSUPPORTED', 'OFFICIAL_REQUIRED', 'CATALOG_UNAVAILABLE',
    'INVALID_CSV', 'WRONG_PLAYER', 'WRONG_RELEASE', 'NO_MATCHES', 'BUSY']) {
    const code = 'GROWTH_' + type;
    assert.equal(requestIssue({ response: { data: { code, message } } }), code);
  }
  assert.equal(requestIssue({ response: { data: { code: 'OTHER', message } } }), 'requestFailed');
  assert.equal(requestIssue({ response: { status: 401 } }), 'signIn');
  assert.equal(requestIssue({ response: { status: 413 } }), 'totalSize');
  assert.equal(requestIssue({ response: { status: 404 } }), 'GROWTH_DISABLED');
});

test('a direct growth visit defers goals and all six previews until leaving the calculator', async () => {
  const calls = [];
  const store = createNoteRadarStore({
    getSummary: async () => { calls.push('summary'); return summary; },
    getGoals: async () => { calls.push('goals'); return []; },
    getRecommendations: async (category) => { calls.push(category); return {}; },
  }, 'alice');
  store.setSummaryOnly(true);
  await store.reload();
  await store.refreshScores();
  assert.deepEqual(calls, ['summary']);
  store.setSummaryOnly(false);
  assert.equal(calls.length, 8);
  assert.deepEqual(new Set(calls), new Set(['summary', 'goals', ...summary.categories.map((r) => r.category)]));
  store.setSummaryOnly(true);
  store.setSummaryOnly(false);
  assert.equal(calls.length, 8);
});

test('leaving the calculator during a pending import still fetches the other panels once', async () => {
  let finish;
  const calls = [];
  const store = createNoteRadarStore({
    getSummary: () => new Promise((resolve) => { finish = resolve; }),
    getGoals: async () => { calls.push('goals'); return []; },
    getRecommendations: async (category) => { calls.push(category); return {}; },
  }, 'alice');
  store.setSummaryOnly(true);
  const loading = store.reload();
  store.setSummaryOnly(false);
  finish(summary);
  await loading;
  assert.equal(calls.length, 7);
  assert.equal(new Set(calls).size, 7);
  assert.equal(store.getSnapshot().goalsLoading, false);
});
