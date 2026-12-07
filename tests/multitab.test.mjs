import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { IDBFactory } from 'fake-indexeddb';
import { initialState } from '../docs/assets/storage.js';

import { mount, rawState as savedState, until } from './dom-helper.mjs';

async function mountPage(t, factory, page) {
  const ui = await mount(t, factory, '#'+page);
  return { ...ui, fill: ui.change, editStock: stock => {
    ui.get('[data-edit="toothpaste"]').click();
    ui.fill('stock', stock);
  } };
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

for (const formType of ['stock record', 'shopping task', 'local product', 'routine scenario']) {
  test(`a stale ${formType} form cannot replace another tab's saved inventory`, async t => {
    const factory = new IDBFactory();
    await savedState(factory, initialState());
    const editor = await mount(t, factory, '#inventory');
    const route = { 'stock record': 'inventory', 'shopping task': 'shopping', 'local product': 'lookup', 'routine scenario': 'settings' }[formType];
    const draft = await mount(t, factory, '#' + route);
    let form;
    let field;
    let expected;
    if (formType === 'stock record') {
      draft.get('[data-record="toothpaste"]').click();
      form = '#recordForm'; field = 'quantity'; expected = '2';
      draft.fill(field, expected, form);
    } else if (formType === 'shopping task') {
      draft.get('[data-edit-task]').click();
      form = '#taskForm'; field = 'count'; expected = '1';
      draft.fill(field, expected, form);
    } else if (formType === 'local product') {
      form = '#productForm'; field = 'productName'; expected = 'Draft product';
      for (const [name, value] of Object.entries({ barcode: 'stale-product', productName: expected, category: 'toothpaste', pack: 100, price: '1.20', source: 'My receipt' })) draft.fill(name, value, form);
    } else {
      form = '#adjustmentForm'; field = 'label'; expected = 'Draft visitors';
      draft.fill(field, expected, form);
      draft.fill('multiplier', '1.5', form);
    }
    const originalForm = draft.get(form);
    editor.get('[data-edit="toothpaste"]').click();
    editor.fill('stock', 8);
    editor.submit();
    await editor.settled();
    const committed = await savedState(factory);
    draft.submit(form);
    await draft.settled();
    assert.match(draft.status(), /another (?:NeedWise )?tab/i);
    assert.equal(draft.get(form), originalForm, 'Keep the draft form visible');
    assert.equal(draft.get(`${form} [name="${field}"]`).value, expected);
    assert.equal(draft.get(`${form} button[type="submit"]`).disabled, true);
    assert.deepEqual(await savedState(factory), committed);
  });
}
