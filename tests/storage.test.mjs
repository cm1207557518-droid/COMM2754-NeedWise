import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore, IDBDatabase } from 'fake-indexeddb';
import { initialState, load, save } from '../docs/assets/storage.js';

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

async function rawRecord(writeValue, write = false) {
  const connection = await new Promise((resolve, reject) => {
    const request = indexedDB.open('needwise-v01', 1);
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

test('existing V0.1 database, store and key are kept when saving and reloading', async t => {
  useDatabase(t);
  const previous = initialState();
  previous.categories[0].stock = 17;
  previous.events.push({ date: '07/12/2026', message: 'Existing activity' });
  await rawRecord(previous, true);
  assert.deepEqual(await load(), previous);
  previous.categories[0].stock = 12;
  await save(previous);
  assert.deepEqual(await rawRecord(), previous);
  assert.deepEqual(await load(), previous);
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
  const previous = initialState();
  await save(previous);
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
  assert.deepEqual(await rawRecord(), malformed);
});

test('synchronous put failure closes its connection and leaves the old state intact', async t => {
  useDatabase(t);
  const previous = initialState();
  await save(previous);
  const changed = initialState();
  changed.nonCloneable = () => undefined;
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
  const previous = initialState();
  await save(previous);
  const changed = initialState();
  changed.categories[0].history = [Number.NaN];
  await assert.rejects(save(changed), /invalid/);
  assert.deepEqual(await load(), previous);
});
