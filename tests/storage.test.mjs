import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore, IDBDatabase } from 'fake-indexeddb';
import { initialState, load, save, StorageConflictError } from '../docs/assets/storage.js';

function useDatabase(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(), configurable: true, writable: true,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else delete globalThis.indexedDB;
  });
}

async function rawRecord(writeValue, write = false, version) {
  const connection = await new Promise((resolve, reject) => {
    const request = version === undefined
      ? indexedDB.open('needwise-v01')
      : indexedDB.open('needwise-v01', version);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise((resolve, reject) => {
    const tx = connection.transaction('state', write ? 'readwrite' : 'readonly');
    const store = tx.objectStore('state');
    const request = write ? store.put(writeValue, 'household') : store.get('household');
    tx.oncomplete = () => { connection.close(); resolve(request.result); };
    tx.onabort = () => { connection.close(); reject(tx.error); };
    tx.onerror = () => { connection.close(); reject(tx.error); };
  });
}

test('first visit returns demo state without persisting it over an existing record', async t => {
  useDatabase(t);
  assert.deepEqual(await load(), initialState());
  assert.equal(await rawRecord(), undefined);
});

test('version 1 data migrates without changing its store, key or saved records', async t => {
  useDatabase(t);
  const previous = initialState();
  delete previous.revision;
  previous.categories[0].stock = 17;
  previous.events.push({ date: '07/12/2026', message: 'Existing activity' });
  await rawRecord(previous, true, 1);
  const loaded = await load();
  assert.deepEqual(loaded, { ...previous, revision: 0 });
  // Loading adds the revision in memory, without rewriting the old record.
  assert.deepEqual(await rawRecord(), previous);
  loaded.categories[0].stock = 12;
  const saved = await save(loaded);
  assert.equal(saved.revision, 1);
  assert.deepEqual(await rawRecord(), saved);
  assert.deepEqual(await load(), saved);
});

test('old version 1 pages cannot reopen the database and bypass revision checks', async t => {
  useDatabase(t);
  const saved = await save(initialState());
  const oldPage = structuredClone(saved);
  oldPage.categories[0].stock = 999;
  await assert.rejects(rawRecord(oldPage, true, 1), error => error.name === 'VersionError');
  assert.deepEqual(await rawRecord(), saved);
});

test('a stale tab cannot replace newer stock, preferences or activity', async t => {
  useDatabase(t);
  const firstTab = await load();
  const staleTab = await load();
  firstTab.categories[0].stock = 15;
  firstTab.events.unshift({ date: '07/12/2026', message: 'Stock updated in the first tab' });
  const saved = await save(firstTab);
  staleTab.prefs.budget = 1100;

  await assert.rejects(save(staleTab), error => {
    assert.ok(error instanceof StorageConflictError);
    assert.deepEqual(error.latestState, saved);
    return true;
  });
  assert.deepEqual(await rawRecord(), saved);
});

test('two simultaneous saves from the same revision produce one winner and one conflict', async t => {
  useDatabase(t);
  const firstTab = await load();
  const secondTab = await load();
  firstTab.categories[0].stock = 13;
  secondTab.prefs.budget = 1700;
  const results = await Promise.allSettled([save(firstTab), save(secondTab)]);
  const successes = results.filter(result => result.status === 'fulfilled');
  const conflicts = results.filter(result => result.status === 'rejected');

  assert.equal(successes.length, 1);
  assert.equal(conflicts.length, 1);
  assert.equal(successes[0].value.revision, 1);
  assert.ok(conflicts[0].reason instanceof StorageConflictError);
  assert.deepEqual(conflicts[0].reason.latestState, successes[0].value);
  assert.deepEqual(await rawRecord(), successes[0].value);
});

test('saving an edited copy with the latest revision succeeds without changing the input object', async t => {
  useDatabase(t);
  const original = initialState();
  const firstSave = await save(original);
  assert.equal(original.revision, 0);
  const edited = structuredClone(firstSave);
  edited.prefs.budget = 1500;
  const secondSave = await save(edited);
  assert.equal(edited.revision, 1);
  assert.equal(secondSave.revision, 2);
  assert.equal(secondSave.prefs.budget, 1500);
  assert.deepEqual(await rawRecord(), secondSave);
});

test('resetting demo data checks the latest revision and advances it', async t => {
  useDatabase(t);
  const saved = await save(initialState());
  const changed = structuredClone(saved);
  changed.categories[0].stock = 80;
  const latest = await save(changed);

  await assert.rejects(save(initialState(), saved.revision), StorageConflictError);
  assert.deepEqual(await rawRecord(), latest);

  const reset = await save(initialState(), latest.revision);
  assert.deepEqual(reset, { ...initialState(), revision: 3 });
  await assert.rejects(save(saved), StorageConflictError);
  assert.deepEqual(await rawRecord(), reset);
});

test('save is not reported complete when only the put request has succeeded', async t => {
  useDatabase(t);
  const originalPut = IDBObjectStore.prototype.put;
  let resolved = false;
  let observedRequestSuccess = false;
  t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    const request = originalPut.apply(this, args);
    request.addEventListener('success', () => {
      observedRequestSuccess = true;
      assert.equal(resolved, false);
    });
    return request;
  });
  await save(initialState()).then(() => { resolved = true; });
  assert.equal(observedRequestSuccess, true);
  assert.equal(resolved, true);
});

test('put success followed by transaction abort rejects and preserves the previous state', async t => {
  useDatabase(t);
  const previous = await save(initialState());
  const originalPut = IDBObjectStore.prototype.put;
  const putMock = t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    const request = originalPut.apply(this, args);
    request.addEventListener('success', () => this.transaction.abort(), { once: true });
    return request;
  });
  const changed = structuredClone(previous);
  changed.categories[0].stock = 999;
  await assert.rejects(save(changed), /cancelled|abort/i);
  putMock.mock.restore();
  assert.deepEqual(await load(), previous);
});

test('a read request success followed by abort must not resolve load as successful', async t => {
  useDatabase(t);
  await save(initialState());
  const originalGet = IDBObjectStore.prototype.get;
  t.mock.method(IDBObjectStore.prototype, 'get', function (...args) {
    const request = originalGet.apply(this, args);
    request.addEventListener('success', () => this.transaction.abort(), { once: true });
    return request;
  });
  const originalClose = IDBDatabase.prototype.close;
  let closed = 0;
  t.mock.method(IDBDatabase.prototype, 'close', function (...args) {
    closed++;
    return originalClose.apply(this, args);
  });
  await assert.rejects(load(), /cancelled|abort/i);
  assert.equal(closed, 1);
});

test('malformed existing data is rejected without deleting or replacing it', async t => {
  useDatabase(t);
  const malformed = { categories: null, prefs: { budget: 3000 }, events: [] };
  await rawRecord(malformed, true);
  await assert.rejects(load(), /invalid.*not been changed/i);
  await assert.rejects(save(initialState()), /invalid.*not been changed/i);
  assert.deepEqual(await rawRecord(), malformed);
});

test('only an explicit reset may replace invalid data', async t => {
  useDatabase(t);
  const malformed = { categories: null, prefs: { budget: 3000 }, events: [], revision: 6 };
  await rawRecord(malformed, true);
  const reset = await save(initialState(), 0, { replaceInvalidData: true });
  assert.equal(reset.revision, 7);
  assert.deepEqual(await rawRecord(), reset);
});

test('the invalid-data reset option cannot overwrite valid changes from another tab', async t => {
  useDatabase(t);
  const latest = await save(initialState());
  await assert.rejects(
    save(initialState(), 0, { replaceInvalidData: true }),
    StorageConflictError,
  );
  assert.deepEqual(await rawRecord(), latest);
});

test('synchronous put failure closes its connection and leaves the old state intact', async t => {
  useDatabase(t);
  const previous = await save(initialState());
  const changed = structuredClone(previous);
  t.mock.method(IDBObjectStore.prototype, 'put', () => {
    throw new DOMException('The value could not be cloned.', 'DataCloneError');
  });
  const originalClose = IDBDatabase.prototype.close;
  let closed = 0;
  t.mock.method(IDBDatabase.prototype, 'close', function (...args) {
    closed++;
    return originalClose.apply(this, args);
  });
  await assert.rejects(save(changed), error => error.name === 'DataCloneError');
  assert.equal(closed, 1);
  assert.deepEqual(await load(), previous);
});

test('blocked open rejects promptly and closes a connection that opens later', async t => {
  useDatabase(t);
  const request = {};
  let closed = 0;
  indexedDB = { open: () => request };
  const pending = load();
  request.onblocked();
  await assert.rejects(pending, /blocked.*another NeedWise tab/i);
  request.result = { close: () => { closed++; } };
  request.onsuccess();
  assert.equal(closed, 1);
});

test('invalid save values reject before replacing valid saved data', async t => {
  useDatabase(t);
  const previous = await save(initialState());
  const changed = structuredClone(previous);
  changed.categories[0].history = [Number.NaN];
  await assert.rejects(save(changed), /invalid/);
  assert.deepEqual(await load(), previous);
});

test('genuine v0.1.3 records migrate only in memory and new shape saves without losing old activity', async t => {
  useDatabase(t);
  const previous = initialState();
  delete previous.customProducts;
  delete previous.ledger;
  delete previous.tasks;
  for (const category of previous.categories) {
    delete category.stockDate;
    delete category.safetyStock;
    delete category.observations;
  }
  previous.events.push({ date: '07/12/2026', message: 'Old activity preserved' });
  await rawRecord(previous, true, 2);
  const migrated = await load();
  assert.deepEqual(migrated.customProducts, []);
  assert.deepEqual(migrated.ledger, []);
  assert.deepEqual(migrated.tasks, []);
  assert.equal(migrated.categories[0].stock, previous.categories[0].stock);
  assert.match(migrated.categories[0].stockDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(await rawRecord(), previous);
  const saved = await save(migrated);
  assert.deepEqual(saved.events, previous.events);
  await assert.rejects(rawRecord(previous, true, 2), error => error.name === 'VersionError');
});

test('empty and user-created inventories persist, while invalid new records leave data unchanged', async t => {
  useDatabase(t);
  const empty = initialState();
  empty.categories = [];
  const saved = await save(empty);
  assert.deepEqual((await load()).categories, []);
  const malformed = structuredClone(saved);
  malformed.tasks.push({ id: 'bad', categoryId: 'x', productId: 'x', count: -1, date: '2026-12-10', status: 'planned', manual: true, updatedAt: '2026-12-07T00:00:00Z' });
  await assert.rejects(save(malformed), /invalid/);
  assert.deepEqual(await load(), saved);
});
