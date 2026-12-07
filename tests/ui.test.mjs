import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate as tick } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { initialState } from '../docs/assets/storage.js';
import { products } from '../docs/assets/data.js';

// DOM integration tests, not browser rendering or native IndexedDB verification.
// Execute the published code, preserving real storage-module transaction handlers.
const html = await readFile(new URL('../docs/index.html', import.meta.url), 'utf8');
const source = (await Promise.all(['engine', 'data', 'storage', 'format', 'calendar', 'views', 'app'].map(async name => {
  const script = await readFile(new URL(`../docs/assets/${name}.js`, import.meta.url), 'utf8');
  return script.replace(/^import\s[\s\S]*?;\s*(?=\n|$)/gm, '').replace(/^export (?=(?:async )?(?:function|const|let|class))/gm, '');
}))).join('\n');

async function until(predicate, description) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await tick();
  }
  assert.fail(`Timed out waiting for ${description}`);
}

async function rawState(factory, ...write) {
  return new Promise((resolve, reject) => {
    const request = factory.open('needwise-v01');
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('state', write.length ? 'readwrite' : 'readonly');
      const store = tx.objectStore('state');
      const operation = write.length ? store.put(write[0], 'household') : store.get('household');
      tx.oncomplete = () => { db.close(); resolve(operation.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

async function mount(t, factory = new IDBFactory(), hash = '#dashboard') {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(html, { url: `https://needwise.test/${hash}`, runScripts: 'outside-only', virtualConsole });
  const { window } = dom;
  const document = window.document;
  Object.assign(window, { structuredClone, TextEncoder, Blob, indexedDB: factory });
  window.scrollTo = () => {};
  window.confirm = () => true;
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const blobs = new Map();
  const downloads = [];
  window.URL.createObjectURL = blob => {
    const url = `blob:https://needwise.test/${blobs.size}`;
    blobs.set(url, blob);
    return url;
  };
  window.URL.revokeObjectURL = url => blobs.delete(url);
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[download]');
    if (!anchor) return;
    event.preventDefault();
    downloads.push({ name: anchor.download, blob: blobs.get(anchor.href) });
  }, true);
  await window.eval(`(async () => {\n${source}\n})()`);
  t.after(() => { dom.window.close(); assert.deepEqual(errors, [], 'DOM execution errors'); });
  const get = selector => {
    const element = document.querySelector(selector);
    assert.ok(element, `Expected DOM element ${selector}`);
    return element;
  };
  const nav = page => get(`nav [data-page="${page}"]`).click();
  const fill = (name, value, form = '#inventoryForm') => { get(`${form} [name="${name}"]`).value = String(value); };
  const submit = (form = '#inventoryForm') => get(`${form} button[type="submit"]`).click();
  const settled = () => until(() => get('#content').getAttribute('aria-busy') === 'false', 'save transaction completion');
  const status = () => get('#status').textContent;
  return { window, document, factory, get, nav, fill, submit, settled, status, downloads };
}

test('inventory submission persists stock and usage after commit and survives a fresh page mount', async t => {
  const factory = new IDBFactory();
  const ui = await mount(t, factory, '#inventory');
  ui.get('[data-edit="toothpaste"]').click();
  assert.ok(ui.get('#inventoryDialog').open);
  assert.equal(ui.get('#inventoryForm [name="categoryId"]').value, 'toothpaste');
  assert.equal(ui.document.querySelector('#inventoryForm [name="id"]'), null);
  assert.match(ui.get('#inventoryUnits').textContent, /ml per day/);
  ui.fill('stock', 12);
  ui.fill('observation', 4);
  ui.submit();
  assert.match(ui.status(), /Saving/);
  await ui.settled();
  assert.match(ui.status(), /Inventory saved/);
  assert.equal(ui.get('#inventoryDialog').open, false);
  const saved = await rawState(factory);
  assert.equal(saved.categories[0].stock, 12);
  assert.deepEqual(saved.categories[0].history, [4]);
  const reloaded = await mount(t, factory, '#inventory');
  assert.match(reloaded.get('tbody tr').textContent, /12\s+ml/);
  assert.match(reloaded.get('tbody tr').textContent, /1 usage observations/);
});

test('an overview stock card opens the matching editor and saves a real update', async t => {
  const ui = await mount(t);
  ui.get('[data-edit="laundry"]').click();
  assert.equal(ui.window.location.hash, '#inventory');
  assert.equal(ui.get('#inventoryDialog').open, true);
  assert.equal(ui.get('#inventoryForm [name="categoryId"]').value, 'laundry');
  ui.fill('stock', 180);
  ui.submit();
  await ui.settled();
  assert.equal((await rawState(ui.factory)).categories.find(item => item.id === 'laundry').stock, 180);
  ui.nav('dashboard');
  assert.match(ui.get('.stock-card:nth-child(2)').textContent, /180/);
});

test('preference sliders preview their value and only change saved recommendations after submission', async t => {
  const ui = await mount(t, new IDBFactory(), '#settings');
  const slider = ui.get('#settingsForm [name="priceWeight"]');
  slider.value = '70';
  slider.dispatchEvent(new ui.window.Event('input', { bubbles: true }));
  assert.equal(ui.get('#priceWeightValue').textContent, '70');
  assert.equal(await rawState(ui.factory), undefined);
  ui.submit('#settingsForm');
  await ui.settled();
  assert.equal((await rawState(ui.factory)).prefs.priceWeight, 70);
});

test('inventory cancel and invalid negative values leave persisted state unchanged', async t => {
  const factory = new IDBFactory();
  await rawState(factory, initialState());
  const ui = await mount(t, factory, '#inventory');
  ui.get('[data-edit="toothpaste"]').click();
  ui.fill('stock', 7);
  ui.get('[data-close]').click();
  assert.equal(ui.get('#inventoryDialog').open, false);
  assert.equal((await rawState(factory)).categories[0].stock, 35);
  ui.get('[data-edit="toothpaste"]').click();
  ui.fill('stock', -1);
  ui.submit();
  assert.equal(ui.get('#inventoryForm [name="stock"]').validity.rangeUnderflow, true);
  assert.equal(ui.get('#inventoryDialog').open, true);
  assert.equal(ui.get('#content').getAttribute('aria-busy'), 'false');
  assert.equal((await rawState(factory)).categories[0].stock, 35);
});

test('lookup explanations re-evaluate after inventory, preference and reset changes', async t => {
  const ui = await mount(t);
  ui.nav('lookup');
  ui.fill('barcode', 'DEMO-01', '#lookupForm');
  ui.submit('#lookupForm');
  assert.match(ui.get('#lookupResult').textContent, /Potentially relevant/);
  ui.nav('inventory');
  ui.get('[data-edit="toothpaste"]').click();
  ui.fill('stock', 500);
  ui.submit();
  await ui.settled();
  ui.nav('lookup');
  assert.match(ui.get('#lookupResult').textContent, /already have enough/);
  ui.nav('settings');
  ui.fill('budget', '12.50', '#settingsForm');
  ui.get('#settingsForm [name="fragranceFree"]').checked = true;
  ui.submit('#settingsForm');
  await ui.settled();
  const saved = await rawState(ui.factory);
  assert.equal(saved.prefs.budget, 1250);
  assert.equal(saved.prefs.fragranceFree, true);
  ui.nav('lookup');
  assert.match(ui.get('#lookupResult').textContent, /Does not meet your fragrance-free/);
  ui.nav('settings');
  ui.get('#resetData').click();
  await ui.settled();
  ui.nav('lookup');
  assert.match(ui.get('#lookupResult').textContent, /Potentially relevant/);
  assert.equal(ui.get('#lookupForm [name="barcode"]').value, 'DEMO-01');
});

test('purchase cancellation does not change data; confirmation updates stock, budget and lookup', async t => {
  const factory = new IDBFactory();
  await rawState(factory, initialState());
  const ui = await mount(t, factory, '#shopping');
  const button = ui.get('[data-buy]');
  const product = products.find(product => product.id === button.dataset.buy);
  const count = Number(button.dataset.count);
  const before = await rawState(factory);
  ui.window.confirm = () => false;
  button.click();
  assert.deepEqual(await rawState(factory), before);
  ui.nav('lookup');
  ui.get(`[data-lookup="${product.id}"]`).click();
  assert.match(ui.get('#lookupResult').textContent, /Potentially relevant/);
  ui.nav('shopping');
  ui.window.confirm = () => true;
  ui.get(`[data-buy="${product.id}"]`).click();
  await ui.settled();
  const after = await rawState(factory);
  const previousCategory = before.categories.find(category => category.id === product.category);
  const changedCategory = after.categories.find(category => category.id === product.category);
  assert.equal(changedCategory.stock, previousCategory.stock + product.pack * count);
  assert.equal(after.prefs.budget, before.prefs.budget - product.price * count);
  ui.nav('lookup');
  assert.match(ui.get('#lookupResult').textContent, /already have enough/);
});

test('Saving remains visible until the IndexedDB transaction completes, not merely put success', async t => {
  const ui = await mount(t, new IDBFactory(), '#inventory');
  const originalPut = IDBObjectStore.prototype.put;
  let holding = true;
  let putSucceeded = false;
  IDBObjectStore.prototype.put = function (...args) {
    const request = originalPut.apply(this, args);
    if (this.name === 'state' && this.transaction.mode === 'readwrite') {
      request.addEventListener('success', () => {
        putSucceeded = true;
        const keepAlive = () => {
          if (!holding) return;
          this.get('household').addEventListener('success', keepAlive, { once: true });
        };
        keepAlive();
      }, { once: true });
    }
    return request;
  };
  t.after(() => { holding = false; IDBObjectStore.prototype.put = originalPut; });
  ui.get('[data-edit="toothpaste"]').click();
  ui.fill('stock', 12);
  ui.submit();
  await until(() => putSucceeded, 'put request success');
  assert.match(ui.status(), /Saving changes/);
  assert.doesNotMatch(ui.status(), /Inventory saved/);
  assert.equal(ui.get('#inventoryDialog').open, true);
  assert.equal(ui.get('#inventoryForm button[type="submit"]').disabled, true);
  assert.equal(ui.get('#inventoryForm [name="stock"]').disabled, true);
  assert.match(ui.get('tbody tr').textContent, /35\s+ml/);
  holding = false;
  await ui.settled();
  assert.match(ui.status(), /Inventory saved/);
  assert.match(ui.get('tbody tr').textContent, /12\s+ml/);
});

test('an aborted save retains form edits and previous committed data, and a retry can succeed', async t => {
  const factory = new IDBFactory();
  await rawState(factory, initialState());
  const ui = await mount(t, factory, '#inventory');
  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const request = originalPut.apply(this, args);
    if (this.name === 'state' && this.transaction.mode === 'readwrite') {
      request.addEventListener('success', () => this.transaction.abort(), { once: true });
    }
    return request;
  };
  t.after(() => { IDBObjectStore.prototype.put = originalPut; });
  ui.get('[data-edit="toothpaste"]').click();
  ui.fill('stock', 12);
  ui.submit();
  await ui.settled();
  assert.match(ui.status(), /Save failed/);
  assert.doesNotMatch(ui.status(), /Inventory saved/);
  assert.equal(ui.get('#inventoryDialog').open, true);
  assert.equal(ui.get('#inventoryForm [name="stock"]').value, '12');
  assert.equal(ui.get('#inventoryForm button[type="submit"]').disabled, false);
  assert.match(ui.get('#inventorySaveStatus').textContent, /Save failed/);
  assert.equal((await rawState(factory)).categories[0].stock, 35);
  IDBObjectStore.prototype.put = originalPut;
  ui.submit();
  await ui.settled();
  assert.match(ui.status(), /Inventory saved/);
  assert.equal((await rawState(factory)).categories[0].stock, 12);
});

test('invalid saved data stays untouched until an explicit confirmed reset', async t => {
  const factory = new IDBFactory();
  const invalid = { corrupt: 'preserve this record' };
  await rawState(factory, invalid);
  const ui = await mount(t, factory, '#inventory');
  assert.match(ui.status(), /could not be loaded.*review only/);
  assert.equal(ui.get('[data-edit="toothpaste"]').disabled, true);
  ui.nav('settings');
  assert.equal(ui.get('#settingsForm button[type="submit"]').disabled, true);
  ui.window.confirm = () => false;
  ui.get('#resetData').click();
  assert.deepEqual(await rawState(factory), invalid);
  ui.window.confirm = () => true;
  ui.get('#resetData').click();
  await ui.settled();
  assert.match(ui.status(), /Demo data reset/);
  assert.equal(ui.get('#settingsForm button[type="submit"]').disabled, false);
  assert.deepEqual(await rawState(factory), { ...initialState(), revision: 1 });
});

test('JSON and populated calendar exports work, while empty plans show feedback without a download', async t => {
  const ui = await mount(t, new IDBFactory(), '#settings');
  ui.get('#exportData').click();
  assert.equal(ui.downloads.length, 1);
  assert.equal(ui.downloads[0].name, 'needwise-data.json');
  assert.deepEqual(JSON.parse(await ui.downloads[0].blob.text()), initialState());
  ui.nav('shopping');
  ui.get('#calendarExport').click();
  assert.equal(ui.downloads.length, 2);
  assert.equal(ui.downloads[1].name, 'needwise-shopping-plan.ics');
  assert.match(await ui.downloads[1].blob.text(), /BEGIN:VEVENT/);
  assert.match(ui.status(), /Import the file into your calendar/);
  ui.nav('settings');
  ui.fill('budget', 0, '#settingsForm');
  ui.submit('#settingsForm');
  await ui.settled();
  ui.nav('shopping');
  assert.equal(ui.document.querySelectorAll('[data-buy]').length, 0);
  ui.get('#calendarExport').click();
  assert.equal(ui.downloads.length, 2);
  assert.match(ui.status(), /no planned purchases to export/);
});

test('hash navigation during a pending save preserves the form and its draft after an abort', async t => {
  const factory = new IDBFactory();
  await rawState(factory, initialState());
  const ui = await mount(t, factory, '#inventory');
  const originalPut = IDBObjectStore.prototype.put;
  let holding = true;
  let pendingTransaction;
  let putSucceeded = false;
  IDBObjectStore.prototype.put = function (...args) {
    const request = originalPut.apply(this, args);
    if (this.name === 'state' && this.transaction.mode === 'readwrite') {
      pendingTransaction = this.transaction;
      request.addEventListener('success', () => {
        putSucceeded = true;
        const keepAlive = () => {
          if (!holding) return;
          this.get('household').addEventListener('success', keepAlive, { once: true });
        };
        keepAlive();
      }, { once: true });
    }
    return request;
  };
  t.after(() => {
    holding = false;
    IDBObjectStore.prototype.put = originalPut;
    try { pendingTransaction?.abort(); } catch { /* Already completed or aborted. */ }
  });
  ui.get('[data-edit="toothpaste"]').click();
  const originalForm = ui.get('#inventoryForm');
  ui.fill('stock', 99);
  ui.submit();
  await until(() => putSucceeded, 'put request success while holding transaction');
  ui.window.location.hash = '#shopping';
  await until(() => ui.window.location.hash === '#inventory', 'pending route restored');
  assert.equal(ui.get('#inventoryForm'), originalForm, 'Do not render away the draft');
  assert.equal(ui.get('#inventoryDialog').open, true);
  assert.equal(ui.get('#inventoryForm [name="stock"]').value, '99');
  assert.match(ui.status(), /Saving changes/);
  holding = false;
  pendingTransaction.abort();
  await ui.settled();
  assert.match(ui.status(), /Save failed/);
  assert.equal(ui.get('#inventoryForm'), originalForm);
  assert.equal(ui.get('#inventoryForm [name="stock"]').value, '99');
  assert.equal((await rawState(factory)).categories[0].stock, 35);
  IDBObjectStore.prototype.put = originalPut;
  ui.submit();
  await ui.settled();
  assert.match(ui.status(), /Inventory saved/);
  assert.equal((await rawState(factory)).categories[0].stock, 99);
});
