import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoteRadarMockServer } from '../scripts/note-radar-mock.mjs';
import { responseIssue } from '../src/features/noteRadar/growth/model.js';

const file = (name = '1234-5678_sp_score.csv') => new File(['synthetic-scores-only'], name, { type: 'text/csv' });
function fields(count = 0) {
  const data = new FormData();
  data.append('current', file());
  for (let i = 1; i <= count; i++) data.append('previous', file('1234-5678_sp_score (' + i + ').csv'));
  return data;
}

async function localMock(t, scenario = 'normal') {
  const server = createNoteRadarMockServer({ scenario });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  const user = await fetch(base + '/api/users/me');
  const cookie = user.headers.get('set-cookie')?.split(';')[0] ?? '';
  const headers = { Cookie: cookie, 'X-XSRF-TOKEN': cookie.slice(cookie.indexOf('=') + 1) };
  const post = (body, auth = true) => fetch(base + '/api/note-radar/growth', { method: 'POST', body, headers: auth ? headers : {} });
  const read = async (path) => (await fetch(base + path)).json();
  return { post, read };
}

test('authenticated mock accepts multipart only, compares previous files, and keeps no names or CSV contents', async (t) => {
  const { post, read } = await localMock(t);
  assert.equal((await post(fields(), false)).status, 403);
  const summary = await read('/api/note-radar/me');
  for (const count of [0, 1, 5]) {
    const res = await post(fields(count));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-note-radar-mock'), '1');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = await res.json();
    assert.equal(responseIssue(data, summary), null);
    assert.deepEqual(data.sections.map((section) => section.type), ['SMALL', 'REPLAY', 'NEW']);
    assert.equal(data.sections[1].charts.length, count ? 1 : 0);
    assert.equal(data.sections[2].charts[0].currentExScore, 0);
    assert.equal(data.sections[2].charts[0].estimateIssue, null);
    assert.equal(data.sections[2].charts[1].estimateIssue, 'NO_TIER');
    for (const chart of data.sections.flatMap((section) => section.charts)) {
      assert.ok(chart.predictedExScore === null || chart.predictedExScore >= chart.currentExScore);
    }
  }
  const state = await read('/__mock/state');
  assert.doesNotMatch(JSON.stringify(state), /synthetic-scores-only|sp_score/);
  assert.deepEqual(await read('/api/note-radar/me'), summary);
});

test('malformed fields, count and player mismatches cannot return sample results', async (t) => {
  const { post } = await localMock(t);
  const extra = fields();
  extra.append('unrelated', file());
  const twice = fields();
  twice.append('current', file());
  for (const body of [new FormData(), fields(6), extra, twice, '{}']) {
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'GROWTH_INVALID_CSV');
  }
  const wrong = fields();
  wrong.append('previous', file('9999-9999_sp_score.csv'));
  assert.equal((await (await post(wrong)).json()).code, 'GROWTH_WRONG_PLAYER');
});

test('mock honours signed out, official import, disabled, busy and partial states', async (t) => {
  for (const [scenario, code] of [['signed-out', 'SITE_LOGIN_REQUIRED'], ['disabled', 'NOTE_RADAR_DISABLED'],
    ['no-import', 'GROWTH_OFFICIAL_REQUIRED'], ['recommendations-failed', 'GROWTH_BUSY']]) {
    const { post } = await localMock(t, scenario);
    assert.equal((await (await post(fields())).json()).code, code);
  }
  const { post } = await localMock(t, 'partial');
  assert.deepEqual((await (await post(fields())).json()).skippedCategories, ['NOTES']);
});
