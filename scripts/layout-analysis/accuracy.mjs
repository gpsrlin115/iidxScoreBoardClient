// node scripts/layout-analysis/accuracy.mjs /private/manifest.json v1|v2 [before.json]
// Set LAYOUT_SEARCH_CP to Gradle diagnosticClasspath. A file row uses the real
// file path. 'simulated' replays a clip into captureStream, never a real share.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, resolve, join } from 'node:path';
import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { releaseCheck } from './accuracyGate.mjs';
import { openReader } from './accuracyBrowser.mjs';
import { compare, measure, validateCases, summarize } from './accuracyMetrics.mjs';
import { songSearchRequest } from '../../src/features/layoutAnalysis/songSearch.js';
import { candidateScreenOcr } from '../../src/features/layoutAnalysis/candidates.js';

const [manifest, version, prior] = process.argv.slice(2);
if (!manifest || !['v1','v2'].includes(version)) throw new Error('Expected manifest.json and v1 or v2');
const dir = dirname(realpathSync(manifest));
if ((dir + '/').startsWith(process.cwd() + '/')) throw new Error('Keep the corpus outside the checkout');
const output = join(dir, (process.env.REPORT_NAME || version).replace(/[^\w.-]/g, '') + '.json');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const cases = read(manifest);
// Manifests whose videos must stay in their own split, such as the development
// set while an evaluation manifest runs. Comma separated, relative to the manifest.
const others = (process.env.OTHER_MANIFESTS || '').split(',').filter(Boolean).flatMap(file => read(resolve(dir, file)));
if (process.env.SPLIT === 'evaluation' && !others.length && !cases.some(row => row.split === 'development')) {
  throw new Error('Set OTHER_MANIFESTS to the development manifests');
}
validateCases(cases, others);
const auto = false;
const grouped = version !== 'v1';
if (!process.env.LAYOUT_SEARCH_CP) throw new Error('Set LAYOUT_SEARCH_CP');
const java = spawn('java', ['-cp', process.env.LAYOUT_SEARCH_CP, 'com.iidx.scoreboard.LayoutSearchDiagnostic',
  join(dir, 'catalog.json'), ...grouped ? [] : ['--v1']], { stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: java.stdout })[Symbol.asyncIterator]();
const search = async request => {
  java.stdin.write(JSON.stringify(request) + '\n');
  for (;;) {
    const { value, done } = await lines.next();
    if (done) throw new Error('Diagnostic process stopped');
    if (value.startsWith('{')) return JSON.parse(value);
  }
};
const rows = [];
const live = cases.some(row => row.mode === 'youtube' && row.split === (process.env.SPLIT || 'development'));
const reader = await openReader(resolve(process.env.CLIENT_ROOT || '.'), dir, live);
try {
  for (const row of cases) {
    if (row.split !== (process.env.SPLIT || 'development')) continue;
    if (!['file', 'simulated', 'youtube'].includes(row.mode)) throw new Error('Unsupported capture source');
    const start = performance.now();
    const timing = { auto, grouped, requests: 0 };
    let value = {}, found, match;
    let stage = 'ocr';
    try {
      value = await reader.read(row, grouped);
      stage = 'search';
      const youtube = row.mode !== 'file' && !process.env.SCREEN_ONLY ? { title: row.videoTitle } : null;
      const request = grouped ? songSearchRequest({ youtube, ocr: value }) : {
        query: youtube?.title || value.titles?.[0] || '', videoTitle: youtube?.title,
        screenOcr: candidateScreenOcr(value),
      };
      const sent = performance.now();
      timing.requests++;
      found = await search(request);
      timing.searchMs = Math.round(performance.now() - sent);
    } catch (error) {
      timing.error = stage;
      if (process.env.FAIL_FAST) throw error;
    }
    timing.totalMs = Math.round(performance.now() - start);
    const record = measure(row, value, found, match, timing);
    rows.push(record);
    console.log(rows.length, row.mode, record.failed || 'ok', timing.totalMs);
  }
  if (!rows.length) throw new Error('No cases selected');
  const groups = [...new Set(rows.map(r => r.mode + '-' + (r.side || 'unknown')))];
  const summary = { all: summarize(rows), ...Object.fromEntries(groups.map(key =>
    [key, summarize(rows.filter(r => r.mode + '-' + (r.side || 'unknown') === key))])) };
  const regressions = prior ? compare(read(prior).rows, rows) : undefined;
  const release = releaseCheck(cases, rows, version, regressions);
  writeFileSync(output, JSON.stringify({ version, summary, regressions, release, rows }, null, 2), { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify(summary.all), regressions?.length, release);
  if (process.env.SPLIT === 'evaluation' && !release.ready) process.exitCode = 2;
} finally {
  java.stdin.end();
  java.kill();
  await reader.close();
}
