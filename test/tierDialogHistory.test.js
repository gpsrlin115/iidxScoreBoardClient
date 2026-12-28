import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { act, createElement, StrictMode } from 'react';
import { BrowserRouter, Link, useLocation } from 'react-router-dom';
import { createServer } from 'vite';

const tableUrl = '/tier-table?level=12#songs';
let vite, TierTable, TopBar, scope, tier, shareApi, dom, root;

function Viewer() {
  const { pathname, state } = useLocation();
  if (pathname === '/') {
    return createElement(Link, { to: tableUrl, state: { source: 'home' } }, 'Open table');
  }
  return createElement('main', { 'data-source': state?.source }, createElement(TopBar), createElement(TierTable));
}

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false } });
  ({ default: TierTable } = await vite.ssrLoadModule('/src/pages/TierTable.jsx'));
  ({ default: TopBar } = await vite.ssrLoadModule('/src/components/layout/TopBar.jsx'));
  ({ useScopeStore: scope } = await vite.ssrLoadModule('/src/store/scopeStore.js'));
  ({ default: tier } = await vite.ssrLoadModule('/src/store/tierStore.js'));
  ({ tierShareApi: shareApi } = await vite.ssrLoadModule('/src/api/tierShares.js'));
  const { tierApi } = await vite.ssrLoadModule('/src/api/tiers.js');
  const { scoresApi } = await vite.ssrLoadModule('/src/api/scores.js');
  tierApi.getTierData = async (level, playStyle) => {
    const title = `Song ${level} ${playStyle}`;
    return { A: [{ title }, { title }, { title, difficulty: 'ANOTHER' }] };
  };
  scoresApi.getScores = async () => ({ content: [] });
});

beforeEach(async () => {
  scope.setState({ level: 12, playStyle: 'SP' });
  tier.getState().reset();
  shareApi.getStatus = async () => ({ enabled: true, shareId: 'sample' });
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  dom.window.matchMedia = () => ({ matches: false });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    requestAnimationFrame: dom.window.requestAnimationFrame,
    cancelAnimationFrame: dom.window.cancelAnimationFrame,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(StrictMode, null,
    createElement(BrowserRouter, null, createElement(Viewer)))));
  await act(async () => document.querySelector('a').click());
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.HTMLElement;
  delete globalThis.requestAnimationFrame;
  delete globalThis.cancelAnimationFrame;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

after(async () => { await vite?.close(); });

const dialog = () => document.querySelector('[role="dialog"]');
const closeButton = () => dialog().querySelector('button[aria-label="상세 점수 닫기"]');
const back = () => window.history.back();
const escape = () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));

// Browser history traversal is asynchronous, including when triggered by the close button.
const traverse = (action) => act(async () => {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Expected a history traversal')), 15_000);
    window.addEventListener('popstate', () => {
      clearTimeout(timeout);
      resolve();
    }, { once: true });
    action();
  });
});

function assertTable() {
  assert.equal(window.location.href, new URL(tableUrl, 'http://localhost/').href);
  assert.equal(document.querySelector('main')?.dataset.source, 'home');
}

test('Back closes only the selected tile and Forward restores it without changing the URL', async () => {
  const tiles = document.querySelectorAll('button[aria-haspopup="dialog"]');
  const tile = tiles[1];
  const length = window.history.length;
  tile.focus();
  await act(async () => tile.click());
  assertTable();
  assert.equal(window.history.length, length + 1);
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
  assert.equal(tile.getAttribute('aria-controls'), dialog().id);
  assert.equal(document.activeElement, closeButton());
  assert.equal(document.body.style.overflow, 'hidden');

  await traverse(back);
  assertTable();
  assert.equal(dialog(), null);
  assert.equal(tile.getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, tile);
  assert.equal(document.body.style.overflow, '');

  await traverse(() => window.history.forward());
  assertTable();
  assert.equal(tile.getAttribute('aria-controls'), dialog().id);
  await traverse(back);
  await traverse(back);
  assert.equal(window.location.pathname, '/');
});

for (const [name, dismiss] of [
  ['close button', () => closeButton().click()],
  ['backdrop', () => dialog().parentElement.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))],
  ['Escape', escape],
]) {
  test(`${name} returns to the table and the next Back leaves it`, async () => {
    await act(async () => document.querySelector('button[aria-haspopup="dialog"]').click());
    assert.ok(dialog());
    await traverse(dismiss);
    assertTable();
    assert.equal(dialog(), null);
    await traverse(back);
    assert.equal(window.location.pathname, '/');
  });
}

test('repeated dismissal while Back is pending only requests one traversal', async (t) => {
  const go = t.mock.method(window.history, 'go');
  await act(async () => document.querySelector('button[aria-haspopup="dialog"]').click());
  await traverse(() => {
    closeButton().click();
    escape();
  });
  assert.equal(go.mock.callCount(), 1);
  assertTable();
  assert.equal(dialog(), null);
});

const clickButton = (text) => act(async () => {
  [...document.querySelectorAll('button')].find(button => button.textContent === text).click();
});

const leaveSongInForwardHistory = async () => {
  await act(async () => document.querySelectorAll('button[aria-haspopup="dialog"]')[1].click());
  await traverse(back);
  assert.equal(dialog(), null);
};

test('Forward restores the original level, play style and tile, then Back returns to the current list', async () => {
  await leaveSongInForwardHistory();
  await clickButton('☆11');
  await act(async () => scope.getState().setPlayStyle('DP'));
  assert.match(document.querySelector('h1').textContent, /☆11 DP/);
  await traverse(() => window.history.forward());
  assertTable();
  assert.match(document.querySelector('h1').textContent, /☆12 SP/);
  assert.match(dialog().textContent, /Song 12 SP/);
  const tile = document.querySelectorAll('button[aria-haspopup="dialog"]')[1];
  assert.equal(tile.getAttribute('aria-controls'), dialog().id);
  await traverse(back);
  assert.match(document.querySelector('h1').textContent, /☆11 DP/);
  await clickButton('☆12');
  await act(async () => scope.getState().setPlayStyle('SP'));
  assert.equal(dialog(), null);
  await traverse(back);
  assert.equal(window.location.pathname, '/');
});

test('Forward while another level is loading ignores its late response', async (t) => {
  await leaveSongInForwardHistory();
  const { tierApi } = await vite.ssrLoadModule('/src/api/tiers.js');
  let finish;
  t.mock.method(tierApi, 'getTierData', () => new Promise(resolve => { finish = resolve; }));
  await clickButton('☆11');
  assert.equal(tier.getState().isLoading, true);
  await traverse(() => window.history.forward());
  assert.match(dialog().textContent, /Song 12 SP/);
  await act(async () => finish({ A: [{ title: 'Late level 11' }] }));
  assert.match(dialog().textContent, /Song 12 SP/);
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
});

for (const label of ['공유 설정', '링크 복사']) {
  test(`Forward dismisses ${label} and restores just the song dialog`, async () => {
    await leaveSongInForwardHistory();
    await clickButton(label);
    assert.ok(dialog()?.textContent.includes(label === '공유 설정' ? label : '직접 복사'));
    await traverse(() => window.history.forward());
    assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
    assert.equal(document.activeElement, closeButton());
    await traverse(back);
    assert.equal(dialog(), null);
    assert.equal(document.activeElement, document.querySelectorAll('button[aria-haspopup="dialog"]')[1]);
  });
}

test('a late copy fallback cannot reopen over a restored song or after Back', async () => {
  await leaveSongInForwardHistory();
  let answer;
  shareApi.getStatus = () => new Promise(resolve => { answer = resolve; });
  await clickButton('링크 복사');
  await traverse(() => window.history.forward());
  await act(async () => answer({ enabled: true, shareId: 'sample' }));
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
  await traverse(back);
  assert.equal(dialog(), null);
  await clickButton('공유 설정');
  assert.match(dialog().textContent, /공유 설정/);
});
