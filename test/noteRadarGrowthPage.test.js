import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { act, createElement as h } from 'react';
import { createServer } from 'vite';
import { CHARTS, IMPORTED_AT, summaryData } from '../scripts/note-radar-mock-data.mjs';
import { growthData } from '../scripts/note-radar-mock-growth.mjs';

const state = { scenario: 'normal', importedAt: IMPORTED_AT, goals: [] };
const current = new File(['test'], '1234-5678_sp_score.csv');
const previous = new File(['test old'], '1234-5678_sp_score (1).csv');
const previous2 = new File(['test oldest'], '1234-5678_sp_score (2).csv');
const session = { owner: 900001, summary: summaryData(state), revision: 0 };
let dom, vite, root, router, Page, Context, api, client, setLanguage, calculate;
let calls, reply, reloads;

before(async () => {
  dom = new JSDOM('<body><main></main></body>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import('react-dom/client');
  router = await import('react-router-dom');
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } });
  ({ default: Page } = await vite.ssrLoadModule('/src/pages/NoteRadarGrowth.jsx'));
  ({ NoteRadarContext: Context } = await vite.ssrLoadModule('/src/features/noteRadar/context.js'));
  ({ growthApi: api } = await vite.ssrLoadModule('/src/features/noteRadar/growth/api.js'));
  ({ default: client } = await vite.ssrLoadModule('/src/api/client.js'));
  ({ setLanguage } = await vite.ssrLoadModule('/src/i18n/index.js'));
  calculate = api.calculate;
  root = createRoot(document.querySelector('main'));
});

beforeEach(async () => {
  await act(async () => { root.render(null); await setLanguage('ko'); });
  window.localStorage.clear();
  calls = [];
  reloads = 0;
  reply = (files) => growthData(state, files.length > 0);
  api.calculate = async (file, files, signal) => {
    calls.push({ file, files, signal });
    return reply(files);
  };
});

after(async () => {
  if (root) await act(async () => root.unmount());
  await vite?.close();
  dom?.window.close();
  for (const key of ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
});

async function render(changes = {}) {
  const { MemoryRouter, Routes, Route } = router;
  const value = { ...session, ...changes, reload: () => { reloads++; } };
  await act(async () => root.render(h(MemoryRouter, { initialEntries: ['/note-radar/growth'] },
    h(Context.Provider, { value }, h(Routes, null,
      h(Route, { path: '/note-radar/growth', element: h(Page) }),
      h(Route, { path: '/note-radar', element: h('span', null, 'overview') }))))));
}

const find = (selector) => document.querySelector(selector);
const text = () => document.body.textContent;
const button = (prefix) => [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith(prefix));
const click = (prefix) => act(async () => button(prefix).click());
const change = (element) => act(async () => element.dispatchEvent(new window.Event('change', { bubbles: true })));
async function choose(name, ...files) {
  const input = find('#growth-' + name);
  // jsdom's required-file check cannot see the synthetic list below.
  input.form.noValidate = true;
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  await change(input);
}
async function submit(files = []) {
  await choose('current', current);
  if (files.length) await choose('previous', ...files);
  await act(async () => find('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
}
async function select(label, value) {
  const input = find('select[aria-label="' + label + '"]');
  input.value = value;
  await change(input);
}

test('guarded page never accepts files without the active official import', async () => {
  await render({ loading: true });
  assert.equal(find('form'), null);
  await render({ error: 'offline' });
  assert.equal(find('form'), null);
  await render({ summary: { ...session.summary, catalog: { available: false } } });
  assert.match(text(), /채보 정보를 불러오지/);
  assert.equal(find('form'), null);
  for (const changes of [{ owner: null }, { summary: { ...session.summary, importedAt: null } },
    { summary: { ...session.summary, playStyle: 'DP' } }, { summary: { ...session.summary, release: '33' } }]) {
    await act(async () => root.render(null));
    await render(changes);
    assert.equal(text(), 'overview');
  }
  assert.deepEqual(calls, []);
});

test('requires a manual calculation, shows the three estimates and filters by attribute, level and record', async () => {
  await render();
  assert.equal(button('추천받기').disabled, true);
  assert.match(text(), /기존 점수와 공식 노트레이더는 바뀌지/);
  assert.match(text(), /상위 10곡에 해당 점수/);
  await choose('current', current);
  await choose('previous', previous, previous2);
  const scrolled = [];
  window.HTMLElement.prototype.scrollIntoView = function (settings) { scrolled.push({ id: this.id, settings }); };
  assert.equal(calls.length, 0);
  await click('추천받기');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].files, [previous, previous2]);
  assert.equal(calls[0].file, current);
  assert.equal(find('form').hidden, true);
  assert.equal(find('ol li h3').textContent, CHARTS[0].title);
  assert.equal(document.activeElement.id, 'growth-title');
  assert.deepEqual(scrolled, [{ id: 'growth-title', settings: { block: 'start', behavior: 'instant' } }]);
  assert.ok(button('파일 다시 선택'));
  assert.equal(find('details').open, false);
  assert.match(find('details summary').textContent, /상승 가능성과 기대 상승폭을 계산하는 방법/);
  assert.match(text(), /현재 EX 3210점 → 3211점 · 1점 올리면 스크래치 \+0.01/);
  assert.doesNotMatch(text(), /목표 EX 3211/);
  assert.match(text(), /45.0%/);
  await select('노트레이더 속성', 'CHORD');
  assert.equal(find('ol li h3').textContent, CHARTS[1].title);
  assert.match(text(), /34.0%/);
  await select('레벨', '12');
  assert.equal(find('ol li').value, 2);
  await click('조건 초기화');
  await click('전작 기록 재현');
  assert.match(text(), /3410점에 110점 못 미쳐도/);
  assert.match(text(), /전체 예상 결과 중 36.0%/);
  assert.match(text(), /기대 상승폭 중 \+0.24/);
  await click('신규 도전');
  assert.match(text(), /공개 SP 서열표에서 이 채보의 등급을 확인할 수 없어/);
  assert.doesNotMatch(text(), /자료 부족/);
  assert.match(find('details').textContent, /여러 속성이 오르면 상승폭을 합쳐 평균합니다. 목표 EX를 넘는 경우도 포함/);
  await select('34 EX 기록', 'absent');
  assert.equal(find('ol li h3').textContent, CHARTS[2].title);
  assert.match(text(), /EX 2475점부터 순간 밀도 상승/);
  assert.equal(calls.length, 1);
  assert.equal(window.localStorage.length, 0);
});

test('each unavailable estimate has one safe, localized explanation while zero is a valid estimate', async () => {
  await render();
  reply = () => {
    const data = growthData(state, false);
    const [zero, sample] = data.sections[2].charts;
    zero.chance = zero.expectedIncrease = 0;
    const issues = ['NO_TIER', 'TOO_FEW_SONGS', 'NO_COMPARISONS', 'PRIVATE_UNKNOWN', undefined];
    data.sections[2].charts = [zero, ...issues.map((estimateIssue, i) => ({ ...sample, chartId: 100 + i, estimateIssue }))];
    return data;
  };
  await submit();
  await click('신규 도전');
  assert.deepEqual([...document.querySelectorAll('li dd')].map((dd) => dd.textContent), ['0%', '0.00']);
  await select('노트레이더 속성', 'CHARGE');
  assert.equal(find('ol dl'), null);
  for (const [language, patterns] of [
    ['ko', [/공개 SP 서열표/, /다른 곡이 10곡 이상/, /비교할 다른 곡이 없어/, /^이 채보의 상승 가능성/]],
    ['ja', [/公開SP難易度表/, /他に10曲以上/, /比較できる曲が他にない/, /^この譜面の上がる可能性/]],
    ['en', [/public SP difficulty table/, /at least 10 other songs/, /no other songs in 34/, /gain for this chart/]],
  ]) {
    await act(async () => { await setLanguage(language); });
    const reasons = [...document.querySelectorAll('ol li > div > p')].map((p) => p.textContent);
    assert.equal(reasons.length, 5);
    patterns.forEach((pattern, i) => assert.match(reasons[i], pattern));
    assert.equal(reasons[3], reasons[4]);
    assert.doesNotMatch(text(), /PRIVATE_UNKNOWN|radarGrowth\.|자료 부족|データ不足|Insufficient data/);
  }
});

test('absent history explains replay and new challenges in each language without uploading again', async () => {
  await render();
  await submit();
  await click('전작 기록 재현');
  assert.match(text(), /33 SP 점수 파일을 추가한 뒤/);
  assert.equal(find('ol'), null);
  await click('신규 도전');
  assert.match(text(), /33 파일이 없으면 전작에 이미 달성한 목표도/);
  assert.doesNotMatch(text(), /처음 도전|더 필요|radarGrowth\./);
  for (const [language, label] of [['en', /Without a file from 33/], ['ja', /33 のファイルがない場合/]]) {
    await act(async () => { assert.equal(await setLanguage(language), true); });
    assert.match(text(), label);
    assert.doesNotMatch(text(), /radarGrowth\.|{{/);
  }
  assert.equal(calls.length, 1);
});

test('changed and reset files clear displayed results immediately without another request', async () => {
  await render();
  await submit([previous]);
  await click('파일 다시 선택');
  assert.equal(document.activeElement.id, 'growth-current');
  assert.equal(find('form').hidden, false);
  await click('파일 선택 닫기');
  assert.equal(document.activeElement.id, 'growth-title');
  await click('파일 다시 선택');
  await choose('previous', previous2);
  assert.equal(find('ol'), null);
  assert.equal(calls.length, 1);
  await click('추천받기');
  await click('파일 다시 선택');
  await choose('current', new File(['bad'], '9999-9999_sp_score.csv'));
  assert.equal(find('ol'), null);
  assert.match(find('[role=alert]').textContent, /IIDX ID/);
  assert.equal(button('추천받기').disabled, true);
  await click('파일과 결과 지우기');
  assert.equal(find('[role=alert]'), null);
  assert.equal(button('추천받기').disabled, true);
  assert.equal(calls.length, 2);
});

test('cancelled and replaced requests cannot win a race with a new calculation', async () => {
  await render();
  const delayed = [];
  reply = () => new Promise((resolve) => delayed.push(resolve));
  await submit();
  await click('계산 취소');
  assert.ok(calls[0].signal.aborted);
  await submit();
  await choose('previous', previous);
  assert.ok(calls[1].signal.aborted);
  await click('추천받기');
  await act(async () => delayed[2](growthData(state, true)));
  await act(async () => delayed[1](growthData(state, false)));
  await act(async () => delayed[0](growthData(state, false)));
  await click('전작 기록 재현');
  assert.equal(find('ol li h3').textContent, CHARTS[3].title);
});

test('account, linked ID, import date, and score revision all invalidate files and pending results', async () => {
  for (const changes of [{ owner: 900002 }, { summary: { ...session.summary, iidxId: '1111-2222' } },
    { summary: { ...session.summary, importedAt: '2026-12-01T10:00:00Z' } }, { revision: 1 }]) {
    await render();
    let resolveRequest;
    reply = () => new Promise((resolve) => { resolveRequest = resolve; });
    await submit();
    await render(changes);
    assert.ok(calls.at(-1).signal.aborted);
    await act(async () => resolveRequest(growthData(state, false)));
    assert.equal(find('ol'), null);
    assert.equal(button('추천받기').disabled, true);
    assert.equal(find('#growth-current').files.length, 0);
  }
});

test('stale and failed responses return a translated message without exposing server input', async () => {
  await render();
  reply = () => ({ ...growthData(state, false), importedAt: '2026-12-01T10:00:00Z' });
  await submit();
  assert.match(find('[role=alert]').textContent, /공식 노트레이더가 바뀌었습니다/);
  assert.equal(find('ol'), null);
  await click('공식 기록 다시 확인');
  assert.equal(reloads, 1);
  reply = () => Promise.reject({ response: { data: { code: 'GROWTH_WRONG_RELEASE', message: 'secret filename' } } });
  await submit();
  assert.match(find('[role=alert]').textContent, /각각 맞는 칸/);
  assert.doesNotMatch(text(), /secret filename/);
});

test('the authenticated client sends one current field, repeated previous files and the abort signal', async () => {
  const old = client.defaults.adapter;
  const signal = new AbortController().signal;
  document.cookie = 'XSRF-TOKEN=synthetic-test-token';
  let sent;
  client.defaults.adapter = async (config) => {
    sent = config;
    return { status: 200, config, headers: { 'x-note-radar-mock': '1' }, data: { ok: true } };
  };
  try {
    assert.deepEqual(await calculate(current, [previous, previous2], signal), { ok: true });
    assert.equal(sent.url, '/note-radar/growth');
    assert.equal(sent.method, 'post');
    assert.equal(sent.signal, signal);
    assert.equal(sent.withCredentials, true);
    assert.equal(sent.headers.get('X-XSRF-TOKEN'), 'synthetic-test-token');
    assert.ok(sent.data instanceof FormData);
    assert.deepEqual([...sent.data.keys()], ['current', 'previous', 'previous']);
    assert.deepEqual(sent.data.getAll('previous').map((f) => f.name), [previous.name, previous2.name]);
  } finally {
    client.defaults.adapter = old;
  }
});
