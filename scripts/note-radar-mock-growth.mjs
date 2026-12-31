import { CHARTS, summaryData } from './note-radar-mock-data.mjs';
import { fileIssue } from '../src/features/noteRadar/growth/files.js';

const attribute = (category, rank, firstExScore, targetExScore, increase, chance, expectedIncrease) =>
  ({ category, rank, firstExScore, targetExScore, increase, chance, expectedIncrease });

function chart(index, currentExScore, predictedExScore, attributes, overrides) {
  const { chartId, title, chartType, level, noteCount } = CHARTS[index];
  const { chance, expectedIncrease } = attributes[0];
  return { chartId, title, chartType, level, maxExScore: noteCount * 2, currentExScore, predictedExScore,
    previousExScore: null, chance, expectedIncrease, belowPreviousChance: null, belowPreviousIncrease: null,
    estimateIssue: null, attributes, ...overrides };
}

// Only the presence of previous files changes the synthetic recommendations.
export function growthData(state, hasPrevious) {
  const { release, importedAt } = summaryData(state);
  const skippedCategories = ['partial', 'blocked'].includes(state.scenario) ? ['NOTES'] : [];
  const small = [
    chart(0, 3210, 3212, [attribute('CHORD', 2, 3215, 3215, 0.04, 0.34, 0.02),
      attribute('SCRATCH', 1, 3211, 3211, 0.01, 0.45, 0.08)], { chance: 0.45, expectedIncrease: 0.1 }),
    chart(1, 2200, 2204, [attribute('CHORD', 1, 2207, 2207, 0.03, 0.42, 0.07)]),
  ];
  const replay = hasPrevious ? [
    chart(3, 3240, 3390, [attribute('SOFLAN', 1, 3300, 3410, 1.54, 0.83, 1.19)],
      { previousExScore: 3410, belowPreviousChance: 0.36, belowPreviousIncrease: 0.24 }),
  ] : [];
  const fresh = [
    chart(2, 0, 2500, [attribute('PEAK', 1, 2475, 2500, 0.21, 0.58, 0.16)]),
    chart(4, 1500, null, [attribute('CHARGE', 1, 1600, 1610, 0.03, null, null)], { estimateIssue: 'NO_TIER' }),
  ];
  const sections = [{ type: 'SMALL', charts: small }, { type: 'REPLAY', charts: replay }, { type: 'NEW', charts: fresh }];
  if (state.scenario === 'empty') sections.forEach((section) => { section.charts = []; });
  return { gameRelease: release, importedAt, matchedCharts: 3900, scoredCharts: 420,
    previousCharts: hasPrevious ? 295 : 0, sampleCount: 315, estimated: true, skippedCategories, sections };
}

const failure = (code, status = 400) => ({ status, data: { code } });
export async function growthReply(body, contentType, state) {
  const summary = summaryData(state);
  if (!summary.importedAt) return failure('GROWTH_OFFICIAL_REQUIRED', 409);
  if (state.scenario === 'recommendations-failed') return failure('GROWTH_BUSY', 503);
  if (!contentType?.startsWith('multipart/form-data')) return failure('GROWTH_INVALID_CSV');
  let form;
  try {
    form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
  } catch {
    return failure('GROWTH_INVALID_CSV');
  }
  const current = form.getAll('current');
  const previous = form.getAll('previous');
  if (current.length !== 1 || [...form.keys()].some((name) => !['current', 'previous'].includes(name))) {
    return failure('GROWTH_INVALID_CSV');
  }
  const issue = fileIssue(current[0], previous, summary.iidxId);
  if (issue) return failure(issue === 'GROWTH_WRONG_PLAYER' ? issue : 'GROWTH_INVALID_CSV');
  return { status: 200, data: growthData(state, previous.length > 0) };
}
