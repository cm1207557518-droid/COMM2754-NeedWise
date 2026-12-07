import { defaultPrefs } from './engine.js';
import { seedCategories } from './data.js';
export const initialState = () => ({
    categories: structuredClone(seedCategories),
    prefs: { ...defaultPrefs },
    events: [],
});
const DATABASE = 'needwise-v01';
const STORE = 'state';
const KEY = 'household';
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const nonNegativeNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
// Validate without repairing or overwriting an existing user's records.
function assertState(value) {
    const invalid = () => {
        throw new Error('Saved NeedWise data is invalid. The stored data has not been changed.');
    };
    if (!isRecord(value) || !Array.isArray(value.categories) ||
        !isRecord(value.prefs) || !Array.isArray(value.events))
        return invalid();
    const ids = new Set();
    for (const category of value.categories) {
        if (!isRecord(category) || typeof category.id !== 'string' ||
            typeof category.name !== 'string' || typeof category.unit !== 'string' ||
            !nonNegativeNumber(category.stock) || !nonNegativeNumber(category.daily) ||
            !nonNegativeNumber(category.priority) || !Array.isArray(category.history) ||
            !category.history.every(nonNegativeNumber) || ids.has(category.id))
            return invalid();
        ids.add(category.id);
    }
    // V0.1's catalogue requires these fixed categories; missing ones break lookup.
    if (seedCategories.some(category => !ids.has(category.id)))
        return invalid();
    const prefs = value.prefs;
    for (const field of ['budget', 'horizon', 'lead', 'priceWeight', 'needWeight', 'preferenceWeight']) {
        if (!nonNegativeNumber(prefs[field]))
            return invalid();
    }
    if (prefs.horizon === 0 || typeof prefs.fragranceFree !== 'boolean')
        return invalid();
    if (!value.events.every(event => isRecord(event) &&
        typeof event.date === 'string' && typeof event.message === 'string'))
        return invalid();
}
function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        let settled = false;
        request.onupgradeneeded = () => {
            // A previously blocked request may resume after its caller has failed.
            if (settled) {
                request.transaction?.abort();
                return;
            }
            if (!request.result.objectStoreNames.contains(STORE)) {
                request.result.createObjectStore(STORE);
            }
        };
        request.onblocked = () => {
            settled = true;
            reject(new Error('Browser storage is blocked by another NeedWise tab. Close that tab and reload.'));
        };
        request.onerror = () => {
            settled = true;
            reject(request.error ?? new Error('Browser storage could not be opened.'));
        };
        request.onsuccess = () => {
            const connection = request.result;
            if (settled) {
                connection.close();
                return;
            }
            settled = true;
            connection.onversionchange = () => connection.close();
            resolve(connection);
        };
    });
}
async function transaction(mode, operation, completedValue) {
    const connection = await openDatabase();
    return new Promise((resolve, reject) => {
        let tx;
        let request;
        let settled = false;
        const fail = (error) => {
            if (settled)
                return;
            settled = true;
            connection.close();
            reject(error instanceof Error ? error : new Error('Browser storage transaction failed.'));
        };
        try {
            tx = connection.transaction(STORE, mode);
            tx.onabort = () => fail(tx?.error ?? new Error('Browser storage transaction was cancelled.'));
            tx.onerror = () => fail(tx?.error ?? request?.error ?? new Error('Browser storage transaction failed.'));
            tx.oncomplete = () => {
                if (settled)
                    return;
                try {
                    const value = completedValue(request?.result);
                    settled = true;
                    connection.close();
                    resolve(value);
                }
                catch (error) {
                    fail(error);
                }
            };
            request = operation(tx.objectStore(STORE));
            request.onerror = () => fail(request?.error ?? new Error('Browser storage request failed.'));
        }
        catch (error) {
            // transaction(), get(), or put() can throw synchronously too.
            try {
                tx?.abort();
            }
            catch { /* The transaction may already have ended. */ }
            fail(error);
        }
    });
}
export function load() {
    return transaction('readonly', store => store.get(KEY), value => {
        if (value === undefined)
            return initialState();
        assertState(value);
        return value;
    });
}
export async function save(state) {
    assertState(state);
    // A successful put request is insufficient: its transaction can still abort.
    await transaction('readwrite', store => store.put(state, KEY), () => undefined);
}
