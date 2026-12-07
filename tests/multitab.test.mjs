import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate as tick } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { IDBFactory } from 'fake-indexeddb';
import { initialState } from '../docs/assets/storage.js';

// Two independent page runtimes share one database, just as two browser tabs do.
// These tests check DOM behaviour and stored records, not native browser rendering.
const html = await readFile(new URL('../docs/index.html', import.meta.url), 'utf8');
const moduleNames = ['engine', 'data', 'storage', 'format', 'calendar', 'views', 'app'];
const scripts = await Promise.all(moduleNames.map(async name => {
  const script = await readFile(new URL(`../docs/assets/${name}.js`, import.meta.url), 'utf8');
  return script
    .replace(/^import\s[\s\S]*?;\s*(?=\n|$)/gm, '')
    .replace(/^export (?=(?:async )?(?:function|const|let|class))/gm, '');
}));
const source = scripts.join('\n');

async function until(predicate, description) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await tick();
  }
  assert.fail(`Timed out waiting for ${description}`);
}

async function savedState(factory, ...write) {
  return new Promise((resolve, reject) => {
    // Do not pin the database version: old records must survive the v2 upgrade.
    const request = factory.open('needwise-v01');
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction('state', write.length ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('state');
      const operation = write.length ? store.put(write[0], 'household') : store.get('household');
      transaction.oncomplete = () => { database.close(); resolve(operation.result); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
  });
}

async function mountPage(t, factory, page) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(html, {
    url: `https://needwise.test/#${page}`,
    runScripts: 'outside-only',
    virtualConsole,
  });
  const { window } = dom;
  const { document } = window;
  Object.assign(window, {
    structuredClone,
    TextEncoder,
    Blob,
    indexedDB: factory,
    // A missing notification must not allow a stale save to overwrite data.
    BroadcastChannel: undefined,
  });
  window.scrollTo = () => {};
  window.confirm = () => true;
  window.matchMedia = query => ({ matches: false, media: query });
  window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  await window.eval(`(async () => {\n${source}\n})()`);
  t.after(() => {
    dom.window.close();
    assert.deepEqual(errors, [], 'Page execution errors');
  });

  const get = selector => {
    const element = document.querySelector(selector);
    assert.ok(element, `Expected page element ${selector}`);
    return element;
  };
  const fill = (selector, value) => {
    const input = get(selector);
    input.value = String(value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const submit = form => get(`${form} button[type="submit"]`).click();
  const settled = () => until(
    () => get('#content').getAttribute('aria-busy') === 'false',
    'page save completion',
  );
  const status = () => get('#status').textContent;
  const focus = () => window.dispatchEvent(new window.Event('focus'));
  const editStock = stock => {
    get('[data-edit="toothpaste"]').click();
    fill('#inventoryForm [name="stock"]', stock);
  };
  return { window, document, get, fill, submit, settled, status, focus, editStock };
}

test('a stale preferences save keeps the other tab inventory and preserves its own draft', async t => {
  const factory = new IDBFactory();
  const startingState = initialState();
  await savedState(factory, startingState);
  const inventoryPage = await mountPage(t, factory, 'inventory');
  const preferencesPage = await mountPage(t, factory, 'settings');

  preferencesPage.fill('#settingsForm [name="budget"]', '12.50');
  inventoryPage.editStock(12);
  inventoryPage.submit('#inventoryForm');
  await inventoryPage.settled();
  assert.match(inventoryPage.status(), /Inventory saved/i);

  // This page has not received a broadcast or focus event. The save must still
  // detect that its original data is older than the committed database record.
  preferencesPage.submit('#settingsForm');
  await preferencesPage.settled();
  assert.match(preferencesPage.status(), /another (?:NeedWise )?tab/i);
  assert.equal(preferencesPage.get('#settingsForm [name="budget"]').value, '12.50');
  assert.equal(preferencesPage.get('#settingsForm button[type="submit"]').disabled, true);
  const afterConflict = await savedState(factory);
  assert.equal(afterConflict.categories[0].stock, 12);
  assert.equal(afterConflict.prefs.budget, startingState.prefs.budget);
  assert.equal(afterConflict.events.length, 1);
  assert.equal(afterConflict.revision, 1);

  preferencesPage.window.confirm = () => false;
  preferencesPage.get('[data-reload-latest]').click();
  await tick();
  assert.equal(preferencesPage.get('#settingsForm [name="budget"]').value, '12.50');
  assert.deepEqual(await savedState(factory), afterConflict);

  preferencesPage.window.confirm = () => true;
  preferencesPage.get('[data-reload-latest]').click();
  await until(
    () => Number(preferencesPage.get('#settingsForm [name="budget"]').value) === startingState.prefs.budget / 100,
    'latest preferences to load after confirmation',
  );
  assert.equal(preferencesPage.get('#settingsForm button[type="submit"]').disabled, false);
  preferencesPage.fill('#settingsForm [name="budget"]', '18.50');
  preferencesPage.submit('#settingsForm');
  await preferencesPage.settled();
  const afterRetry = await savedState(factory);
  assert.equal(afterRetry.categories[0].stock, 12);
  assert.equal(afterRetry.prefs.budget, 1850);
  assert.equal(afterRetry.events.length, 1);
  assert.equal(afterRetry.revision, 2);
});

test('two pages saving the same revision commit only one change', async t => {
  const factory = new IDBFactory();
  await savedState(factory, initialState());
  const firstPage = await mountPage(t, factory, 'inventory');
  const secondPage = await mountPage(t, factory, 'inventory');
  firstPage.editStock(23);
  secondPage.editStock(47);

  firstPage.submit('#inventoryForm');
  secondPage.submit('#inventoryForm');
  await Promise.all([firstPage.settled(), secondPage.settled()]);

  const saved = await savedState(factory);
  assert.ok([23, 47].includes(saved.categories[0].stock));
  assert.equal(saved.events.length, 1, 'Only the successful edit adds activity');
  assert.equal(saved.revision, 1, 'Exactly one write is committed');
  const pages = [firstPage, secondPage];
  assert.equal(pages.filter(page => /Inventory saved/i.test(page.status())).length, 1);
  const losingPage = pages.find(page => /another (?:NeedWise )?tab/i.test(page.status()));
  assert.ok(losingPage, 'The other page explains the conflict');
  assert.equal(losingPage.get('#inventoryDialog').open, true);
  assert.equal(losingPage.get('#inventoryForm button[type="submit"]').disabled, true);
  const losingValue = saved.categories[0].stock === 23 ? '47' : '23';
  assert.equal(losingPage.get('#inventoryForm [name="stock"]').value, losingValue);
});

test('an idle page loads the latest inventory when it regains focus', async t => {
  const factory = new IDBFactory();
  await savedState(factory, initialState());
  const editingPage = await mountPage(t, factory, 'inventory');
  const idlePage = await mountPage(t, factory, 'inventory');
  editingPage.editStock(8);
  editingPage.submit('#inventoryForm');
  await editingPage.settled();

  idlePage.focus();
  await until(
    () => /8\s+ml/.test(idlePage.get('tbody tr').textContent),
    'the idle page inventory to refresh',
  );
  assert.equal(idlePage.get('#inventoryDialog').open, false);
  idlePage.get('[data-edit="toothpaste"]').click();
  assert.equal(idlePage.get('#inventoryForm [name="stock"]').value, '8');
  assert.equal(idlePage.get('#inventoryForm button[type="submit"]').disabled, false);
});

test('refreshing a page with an open editor keeps its draft and blocks a stale save', async t => {
  const factory = new IDBFactory();
  await savedState(factory, initialState());
  const firstPage = await mountPage(t, factory, 'inventory');
  const draftPage = await mountPage(t, factory, 'inventory');
  draftPage.editStock(99);
  const originalForm = draftPage.get('#inventoryForm');

  firstPage.editStock(12);
  firstPage.submit('#inventoryForm');
  await firstPage.settled();
  draftPage.focus();
  await until(
    () => /another (?:NeedWise )?tab/i.test(draftPage.status()),
    'a visible update warning for the open editor',
  );

  assert.equal(draftPage.get('#inventoryForm'), originalForm, 'The editor is not replaced');
  assert.equal(draftPage.get('#inventoryDialog').open, true);
  assert.equal(draftPage.get('#inventoryForm [name="stock"]').value, '99');
  assert.equal(draftPage.get('#inventoryForm button[type="submit"]').disabled, true);
  assert.ok(draftPage.get('#inventorySaveStatus [data-reload-latest]'));
  draftPage.submit('#inventoryForm');
  const saved = await savedState(factory);
  assert.equal(saved.categories[0].stock, 12);
  assert.equal(saved.revision, 1);
});
