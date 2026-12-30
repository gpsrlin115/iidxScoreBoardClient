import { sourceOf } from './accuracyMetrics.mjs';

// Never turn a development result or a simulated stream into release evidence.
// Retain all repeat measurements for diagnostics. In each input group a sample
// is one chart of one video: its first predeclared point counts and later points
// of that chart are repeats. Another song or difficulty in the same video is a
// separate sample. Accuracy and difficulty coverage use the same samples. A
// false confirmation on any repeat is a veto even when the primary sample passed.
export function releaseCheck(cases, rows, version, regressions) {
  const reasons = new Set();
  const evaluation = cases.filter(row => row.split === 'evaluation');
  const known = rows.filter(row => row.split === 'evaluation' && ['file','youtube'].includes(row.mode));
  const veto = condition => reasons.add(condition);
  if (!evaluation.length || !known.length) return { ready: false, reasons: ['no-independent-evaluation'] };
  const identity = sourceOf;
  const key = row => JSON.stringify([row.id, row.mode, row.at || 0]);
  const chart = row => JSON.stringify([identity(row), row.answer.songKey, row.answer.difficulty]);
  const labels = new Map(evaluation.map(row => [key(row), row]));
  const records = new Map(known.map(row => [key(row), row]));
  if (!regressions) veto('missing-baseline');
  if (regressions?.length) veto('regression');
  if (!known.some(r => labels.get(key(r))?.answer?.noSong && !r.timing.error)) veto('missing-negative-control');
  if (known.some(r => r.metrics.wrongConfirmation || r.metrics.falseSuggestion)) veto('false-positive');
  if (known.some(r => r.timing.error)) veto('failed-measurement');
  const sources = new Map(), combinations = new Set();
  for (const mode of ['file','youtube']) {
    for (const side of ['P1','P2']) {
      const sample = new Map();
      for (const row of evaluation) {
        if (row.mode !== mode || row.answer?.side !== side || !row.answer?.songKey) continue;
        const record = records.get(key(row));
        if (!record) { veto('missing-measurement'); continue; }
        const id = identity(row);
        if (!sample.has(chart(row))) sample.set(chart(row), { row, record });
        if (row.answer.independent && row.answer.layout && !sources.has(id)) sources.set(id, { row, record });
      }
      const values = [...sample.values()];
      for (const { row } of values) combinations.add(side + ':' + row.answer.difficulty);
      const group = mode + '-' + side;
      if (!values.length) { veto('missing-' + group); continue; }
      for (const [name, minimum] of Object.entries({ difficulty: 0.95, song3: 0.95, chart1: 0.9 })) {
        if (values.filter(({ record }) => record.metrics[name] === true).length < minimum * values.length) {
          veto(group + '-' + name);
        }
      }
    }
  }
  for (const side of ['P1','P2']) {
    for (const name of ['NORMAL','HYPER','ANOTHER','LEGGENDARIA']) {
      if (!combinations.has(side + ':' + name)) veto('missing-' + side + '-' + name);
    }
  }
  if (version === 'v3') {
    const independent = [...sources.values()];
    if (independent.length < 30) veto('fewer-than-30-videos');
    for (const machine of ['LM','LEGACY']) {
      if (independent.filter(({ row }) => row.machine === machine).length < 15) veto('missing-' + machine);
    }
    const charts = new Set(independent.map(({ row }) => row.answer.songKey + ':' + row.answer.difficulty));
    if (charts.size < 10) veto('fewer-than-10-charts');
    const decidable = independent.filter(({ row }) => row.answer.identifiable !== false);
    if (!decidable.length || decidable.some(({ record }) => record.metrics.layout3 !== true)) veto('layout-top3');
    if (decidable.filter(({ record }) => record.metrics.layout1).length < 0.95 * decidable.length) veto('layout-top1');
    if (!decidable.some(({ record }) => record.metrics.autoCorrect)) veto('no-confirmation');
    const tags = new Set(independent.flatMap(({ row }) => row.tags || []));
    for (const tag of ['overlay','720p','1080p','30fps','60fps','scratch','cn','low-density-intro','wrong-chart',
      'truncated-intro','heavy-crop','heavy-compression','occlusion','random','mirror','regular','speed-change']) {
      if (!tags.has(tag)) veto('missing-' + tag);
    }
  }
  return { ready: reasons.size === 0, reasons: [...reasons], independentLayoutVideos: sources.size };
}
