import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, useLocation } from 'react-router-dom';
import { createServer } from 'vite';

const tableUrl = '/tier-table?level=12#songs';
const song = { title: 'Test Song', level: 12, playStyle: 'SP' };
const tiers = [{ tier: 'A', songs: [song, { ...song }, { ...song, difficulty: 'ANOTHER' }] }];
let vite, TierRows, dom, root;

function Viewer() {
  const { pathname, state } = useLocation();
  if (pathname === '/') {
    return createElement(Link, { to: tableUrl, state: { source: 'home' } }, 'Open table');
  }
  return createElement('main', { 'data-source': state?.source }, createElement(TierRows, { tiers }));
}

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false } });
  ({ default: TierRows } = await vite.ssrLoadModule('/src/components/tier-table/TierRows.jsx'));
});

beforeEach(async () => {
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
