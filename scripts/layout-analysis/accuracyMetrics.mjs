const norm = value => value?.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || '';
const found = (items, truth) => truth ? (items || []).some(item => norm(item) === norm(truth)) : null;
const hit = (actual, expected) => expected == null ? null : actual === expected;
const ranks = (items, truth, prefix) => ({
  [prefix + '1']: hit(items[0], truth),
  [prefix + '3']: truth == null ? null : items.slice(0, 3).includes(truth),
});

export function measure(row, ocr, search, match, timing) {
  const { id, mode, at = 0, split, answer = {} } = row;
  const { title, artist, difficulty, level, songKey, layout, side, noSong } = answer;
  const key = difficulty && songKey ? songKey + ':SP:' + difficulty : null;
  const flat = search?.candidates || [];
  const groups = search?.songs;
  // A song card can hold several editions of one song; any of them names the song.
  const editions = groups?.map(song => new Set([song.songKey, ...(song.charts || []).map(c => c.songKey)]))
    ?? [...new Set(flat.map(c => c.songKey))].map(key => new Set([key]));
  const songKeys = editions.map(keys => (songKey && keys.has(songKey) ? songKey : [...keys][0]));
  // A tied recommendation is a miss. Listing all four difficulty buttons is not a Top-3 hit.
  const charts = groups?.map(song => song.recommendedTextageChartKey) ?? flat.map(c => c.textageChartKey);
  const layouts = match?.candidates?.map(c => c.playedLaneSources) || [];
  const automatic = match?.status === 'MATCHED' && !match.reason && match.reference?.verified === true;
  const scoreLayout = layout && answer.independent && answer.identifiable !== false && timing.auto;
  const complete = scoreLayout && key && side;
  const confirmed = automatic && layouts[0] === layout && match.chart?.textageChartKey === key && match.side === side;
  const o = ocr.evidence || ocr;
  const metrics = {
    title: found(o.titles, title), artist: found(o.artists, artist),
    colorDifficulty: hit(ocr.colorDifficulty, difficulty), textDifficulty: hit(ocr.textDifficulty, difficulty),
    difficulty: hit(o.difficulties?.[0], difficulty), level: hit(o.level ?? o.levels?.best?.level, level),
    ...ranks(songKeys, songKey, 'song'), ...ranks(charts, key, 'chart'),
    ...ranks(layouts, scoreLayout ? layout : null, 'layout'),
    falseSuggestion: noSong ? songKeys.length > 0 : null,
    autoCorrect: complete ? !!confirmed : null, held: timing.auto ? !automatic : null,
    wrongConfirmation: noSong || complete || answer.identifiable === false ? automatic && !confirmed : null,
  };
  if (!timing.grouped) metrics.colorDifficulty = metrics.textDifficulty = null;
  const failed = timing.error || ocr.failure || (metrics.song3 === false ? (metrics.title ? 'catalog' : 'recognition')
    : metrics.chart1 === false ? 'difficulty-ranking' : metrics.falseSuggestion ? 'negative'
      : timing.auto && !automatic ? match?.reason || 'hold' : metrics.autoCorrect === false ? 'match' : null);
  return { id, mode, at, split, side, skin: row.skin, machine: row.machine, fps: row.fps,
    width: ocr.width, height: ocr.height, captureFps: ocr.captureFps, liveAt: ocr.liveAt, failed, metrics, timing: { ...timing,
      heapBytes: ocr.heapBytes, ocrMs: ocr.ocrMs, browserMs: ocr.browserMs } };
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

// One upload can be listed as a live row, under a new name or as its downloaded <id>.mp4.
export function youtubeId(row) {
  const found = [row.videoId];
  try {
    const url = new URL(row.url);
    found.push(url.searchParams.get('v'), url.pathname.split('/').pop());
  } catch { /* no address */ }
  if (typeof row.file === 'string') found.push(row.file.split('/').pop().replace(/\.[^.]+$/, ''));
  return found.find(id => typeof id === 'string' && YOUTUBE_ID.test(id)) ?? null;
}

/** The video a measurement point was taken from. */
export const sourceOf = row => row.sourceId || youtubeId(row) || row.id;

/**
 * `others` are rows of other manifests, such as the development set while an
 * evaluation manifest runs. They are checked for split overlap only.
 */
export function validateCases(cases, others = []) {
  const ids = new Map();
  const seen = new Set();
  for (const row of [...cases, ...others]) {
    if (!row.id || !['development', 'evaluation'].includes(row.split)) throw new Error('Missing split or id');
  }
  for (const row of cases) {
    const key = JSON.stringify([row.id, row.mode, row.at || 0]);
    if (seen.has(key)) throw new Error('Duplicate measurement');
    seen.add(key);
    if (row.answer?.layout && (!row.answer.independent || !/^[1-7]{7}$/.test(row.answer.layout)
        || new Set(row.answer.layout).size !== 7)) throw new Error('Invalid or non-independent layout label');
  }
  for (const row of [...cases, ...others]) {
    const youtube = youtubeId(row);
    for (const identity of [row.id, row.sourceId, row.file, youtube && 'youtube:' + youtube].filter(Boolean)) {
      if (ids.has(identity) && ids.get(identity) !== row.split) throw new Error('Video overlaps evaluation split');
      ids.set(identity, row.split);
    }
  }
}

export function summarize(rows) {
  const summary = { points: rows.length, videos: new Set(rows.map(r => r.id)).size };
  for (const key of Object.keys(rows[0]?.metrics || {})) {
    const values = rows.map(r => r.metrics[key]).filter(v => v != null);
    if (values.length) summary[key] = [values.filter(Boolean).length, values.length];
  }
  for (const name of ['ocrMs', 'browserMs', 'searchMs', 'totalMs', 'heapBytes', 'requests']) {
    const values = rows.map(r => r.timing[name]).filter(Number.isFinite).sort((a, b) => a - b);
    if (values.length) summary[name] = { median: values[Math.floor(values.length / 2)],
      p95: values[Math.ceil(values.length * 0.95) - 1] };
  }
  return summary;
}

export function compare(before, after) {
  const key = r => JSON.stringify([r.id, r.mode, r.at, r.split]);
  const index = new Map(before.map(r => [key(r), r]));
  if (before.length !== after.length || after.some(r => !index.has(key(r)))) throw new Error('Mismatched samples');
  return after.flatMap(r => ['title', 'artist', 'difficulty', 'level', 'song1', 'song3', 'chart1', 'chart3',
    'layout1', 'layout3', 'autoCorrect'].filter(m => index.get(key(r)).metrics[m] && !r.metrics[m])
    .map(metric => ({ id: r.id, mode: r.mode, at: r.at, metric })));
}
