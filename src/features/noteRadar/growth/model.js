import { CATEGORIES } from '../model.js';

const TYPES = ['SMALL', 'REPLAY', 'NEW'];
const count = (x) => Number.isSafeInteger(x) && x >= 0;
const positive = (x) => count(x) && x > 0;
const chance = (x) => x === null || (Number.isFinite(x) && x >= 0 && x <= 1);
const gain = (x) => x === null || (Number.isFinite(x) && x >= 0);

export function hasGrowthSummary(summary) {
  return summary?.release === '34' && summary.playStyle === 'SP' && /^\d{4}-?\d{4}$/.test(summary.iidxId) &&
    typeof summary.importedAt === 'string' && Number.isFinite(Date.parse(summary.importedAt));
}

function validAttribute(row, chart) {
  return CATEGORIES.includes(row?.category) && positive(row.rank)
    && positive(row.firstExScore) && row.firstExScore > chart.currentExScore
    && positive(row.targetExScore) && row.firstExScore <= row.targetExScore
    && row.targetExScore <= chart.maxExScore && Number.isFinite(row.increase) && row.increase > 0
    && chance(row.chance) && gain(row.expectedIncrease);
}

function validChart(chart) {
  return positive(chart?.chartId) && typeof chart.title === 'string' && Boolean(chart.title.trim())
    && ['BEGINNER', 'NORMAL', 'HYPER', 'ANOTHER', 'LEGGENDARIA'].includes(chart.chartType)
    && positive(chart.level) && chart.level <= 12 && positive(chart.maxExScore)
    && count(chart.currentExScore) && chart.currentExScore <= chart.maxExScore
    && (chart.previousExScore === null || count(chart.previousExScore))
    && (chart.predictedExScore === null || (count(chart.predictedExScore) && chart.predictedExScore <= chart.maxExScore))
    && chance(chart.chance) && gain(chart.expectedIncrease)
    && chance(chart.belowPreviousChance) && gain(chart.belowPreviousIncrease)
    && Array.isArray(chart.attributes) && chart.attributes.length > 0
    && chart.attributes.every((row) => validAttribute(row, chart))
    && new Set(chart.attributes.map((row) => row.category)).size === chart.attributes.length;
}

// Refuse a response for any different official import, even in the same game release.
export function responseIssue(data, summary) {
  if (!data || !hasGrowthSummary(summary) || data.gameRelease !== summary.release ||
      data.importedAt !== summary.importedAt) return 'outdated';
  if (!count(data.matchedCharts) || !count(data.scoredCharts) || !count(data.previousCharts)
      || !count(data.sampleCount) || data.estimated !== true || !Array.isArray(data.skippedCategories)
      || !data.skippedCategories.every((category) => CATEGORIES.includes(category))
      || !Array.isArray(data.sections) || data.sections.length !== TYPES.length
      || new Set(data.sections.map((section) => section?.type)).size !== TYPES.length) return 'invalidResponse';
  for (const section of data.sections) {
    if (!TYPES.includes(section?.type) || !Array.isArray(section.charts) || !section.charts.every(validChart)
        || new Set(section.charts.map((chart) => chart.chartId)).size !== section.charts.length) return 'invalidResponse';
  }
  return null;
}

const GROWTH_ERRORS = new Set([
  'GROWTH_DISABLED', 'GROWTH_RELEASE_UNSUPPORTED', 'GROWTH_OFFICIAL_REQUIRED', 'GROWTH_CATALOG_UNAVAILABLE',
  'GROWTH_INVALID_CSV', 'GROWTH_WRONG_PLAYER', 'GROWTH_WRONG_RELEASE', 'GROWTH_NO_MATCHES', 'GROWTH_BUSY',
]);

// Do not render server text, CSV contents or file names in error notifications.
export function requestIssue(error) {
  const code = error?.response?.data?.code ?? error?.appError?.code;
  const status = error?.response?.status ?? error?.appError?.status;
  if (GROWTH_ERRORS.has(code)) return code;
  if (status === 413) return 'totalSize';
  if (status === 401 || status === 403) return 'signIn';
  if (status === 404 || code === 'NOTE_RADAR_DISABLED') return 'GROWTH_DISABLED';
  return 'requestFailed';
}

function canonicalTitle(title) {
  return title.normalize('NFKC').toLowerCase().replace(/\s/g, '');
}

// Filters retain the original overall rank, or the server's attribute rank when one is selected.
export function matchingCharts(charts, { category = '', search = '', level = '', record = '' }) {
  const title = canonicalTitle(search);
  const result = [];
  charts.forEach((chart, index) => {
    if (level && chart.level !== Number(level)) return;
    if (record && (record === 'present') !== (chart.currentExScore > 0)) return;
    if (title && !canonicalTitle(chart.title).includes(title)) return;
    const attr = category && chart.attributes.find((a) => a.category === category);
    if (category && !attr) return;
    const attributes = attr ? [attr] : [...chart.attributes].sort((a, b) => a.firstExScore - b.firstExScore);
    result.push({ chart, attributes, stats: attr || chart, rank: attr ? attr.rank : index + 1 });
  });
  return category ? result.sort((a, b) => a.rank - b.rank) : result;
}

export function percent(value, t) {
  if (value == null) return t('radarGrowth.unknown');
  if (value > 0 && value < 0.001) return t('radarGrowth.lowChance');
  if (value === 0) return '0%';
  return (100 * value).toFixed(1) + '%';
}

export function increase(value, t) {
  if (value == null) return t('radarGrowth.unknown');
  if (value === 0) return '0.00';
  if (value < 0.01) return t('radarGrowth.lowGain');
  return '+' + value.toFixed(2);
}
