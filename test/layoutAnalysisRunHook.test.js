import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { act, createElement, useEffect, useState } from 'react';
import { createServer } from 'vite';

let dom, vite, root, createRoot, useLayoutRun, api, hook, view;

const notes = (counts) => ({
  schemaVersion: 'observed-notes-v1', fps: 60, durationMs: 30000,
  geometry: { x: 0, y: 0, width: 290, height: 400, judgementY: 390, visibleTopY: 10, visibleBottomY: 380, side: 'P1' },
  laneEventCounts: counts, events: [],
});

// The analysis worker answers the file request with prepared notes.
class FakeWorker {
  static notes = null;
  postMessage(message) {
    if (message.type === 'init') queueMicrotask(() => this.onmessage({ data: { type: 'result', observedNotes: FakeWorker.notes } }));
  }
  terminate() {}
}

const media = {
  mode: 'file', mediaReady: true, needsPlayerWindow: false,
  activeVideo: () => ({ videoWidth: 1280, videoHeight: 720, duration: 60, currentTime: 0 }),
  geometry: { source: 'browser-manual', side: 'P1', x: 0, y: 0, width: 290, height: 400,
    judgementY: 390, visibleTopY: 10, visibleBottomY: 380 },
  fileRef: { current: { name: 'clip.mp4' } },
  sessionGuard: () => () => true,
  stopTab: () => {},
};

before(async () => {
  dom = new JSDOM('<body></body>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.Worker = FakeWorker;
  dom.window.VideoDecoder = class {};
  ({ createRoot } = await import('react-dom/client'));
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } });
  ({ useLayoutRun } = await vite.ssrLoadModule('/src/features/layoutAnalysis/useLayoutRun.js'));
  ({ layoutAnalysisApi: api } = await vite.ssrLoadModule('/src/api/layoutAnalysis.js'));
});

beforeEach(async () => {
  if (root) await act(async () => root.unmount());
  const container = document.createElement('div');
  document.body.replaceChildren(container);
  root = createRoot(container);
});

after(async () => {
  if (root) await act(async () => root.unmount());
  await vite?.close();
  dom?.window.close();
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.HTMLElement;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  delete globalThis.Worker;
});

const Harness = ({ initialSelection }) => {
  const [status, setStatus] = useState('');
  const [, setProgress] = useState(0);
  const [, setCandidates] = useState([]);
  const [selected, setSelected] = useState(initialSelection);
  const [, setOcr] = useState(null);
  const run = useLayoutRun({ setStatus, setProgress, setCandidates, setSelected, setOcr });
  useEffect(() => {
    hook = run;
    view = { status, selected };
  });
  return null;
};
const render = (initialSelection = null) => act(async () => root.render(createElement(Harness, { initialSelection })));

test('a refused capture keeps its notes for the measurements and the diagnostics file', async () => {
  await render({ textageChartKey: 'r5:SP:ANOTHER' });
  FakeWorker.notes = notes([0, 0, 0, 0, 0, 0, 0, 0]);
  let calls = 0;
  api.match = async () => { calls += 1; return { status: 'MATCHED' }; };
  await act(async () => hook.analyze(media, { chart: { textageChartKey: 'r5:SP:ANOTHER' } }));
  assert.equal(hook.result.status, 'NOT_SENT');
  assert.equal(hook.keptNotes, FakeWorker.notes);
  assert.match(view.status, /레인/);
  assert.equal(calls, 0);
  assert.equal(hook.running, false);
});

test('a suggested re-match keeps the earlier choice when the answer names no chart', async () => {
  const earlier = { textageChartKey: 'r5:SP:ANOTHER', title: 'R5', chartType: 'ANOTHER', level: 11 };
  await render(earlier);
  await act(async () => hook.setKeptNotes(notes([5, 5, 5, 5, 5, 5, 5, 5])));
  let sent;
  api.match = async (input) => { sent = input; return { status: 'MISMATCH' }; };
  await act(async () => hook.analyze(media, { chart: { textageChartKey: 'r5:SP:HYPER' }, reuse: true, suggested: true }));
  assert.equal(sent.textageChartKey, 'r5:SP:HYPER');
  assert.equal(sent.inputSource, 'LOCAL_FILE');
  assert.equal(view.selected, earlier);
  assert.equal(hook.result.status, 'MISMATCH');
});

test('a re-match that names its chart selects that chart', async () => {
  await render({ textageChartKey: 'r5:SP:ANOTHER' });
  await act(async () => hook.setKeptNotes(notes([5, 5, 5, 5, 5, 5, 5, 5])));
  api.match = async () => ({ status: 'MATCHED',
    chart: { textageChartKey: 'r5:SP:HYPER', title: 'R5', artist: 'tiger YAMATO', chartType: 'HYPER', level: 10 } });
  await act(async () => hook.analyze(media, { chart: { textageChartKey: 'r5:SP:HYPER' }, reuse: true, suggested: true }));
  assert.equal(view.selected.textageChartKey, 'r5:SP:HYPER');
  assert.equal(view.selected.chartType, 'HYPER');
});
