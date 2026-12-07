import type { Category, Preferences } from './engine.js';
import { defaultPrefs } from './engine.js';
import { seedCategories } from './data.js';

export type State = {
  categories: Category[];
  prefs: Preferences;
  events: { date: string; message: string }[];
  // Old saved records do not have a revision, so they start at zero.
  revision?: number;
};

export const initialState = (): State => ({
  categories: structuredClone(seedCategories),
  prefs: { ...defaultPrefs },
  events: [],
  revision: 0,
});

const DATABASE = 'needwise-v01';
const DATABASE_VERSION = 2;
const STORE = 'state';
const KEY = 'household';

export class StorageConflictError extends Error {
  latestState: State;

  constructor(latestState: State) {
    super(
      'Another NeedWise tab saved changes first. Review the latest data before saving again.',
    );
    this.name = 'StorageConflictError';
    this.latestState = latestState;
  }
}

type SaveOptions = {
  replaceInvalidData?: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const nonNegativeNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

// Validate without repairing or overwriting an existing user's records.
function assertState(value: unknown): asserts value is State {
  const invalid = () => {
    throw new Error(
      'Saved NeedWise data is invalid. The stored data has not been changed.',
    );
  };
  if (
    !isRecord(value) ||
    !Array.isArray(value.categories) ||
    !isRecord(value.prefs) ||
    !Array.isArray(value.events)
  )
    return invalid();
  if (
    value.revision !== undefined &&
    (!Number.isSafeInteger(value.revision) || Number(value.revision) < 0)
  )
    return invalid();

  const ids = new Set<string>();
  for (const category of value.categories) {
    if (
      !isRecord(category) ||
      typeof category.id !== 'string' ||
      typeof category.name !== 'string' ||
      typeof category.unit !== 'string' ||
      !nonNegativeNumber(category.stock) ||
      !nonNegativeNumber(category.daily) ||
      !nonNegativeNumber(category.priority) ||
      !Array.isArray(category.history) ||
      !category.history.every(nonNegativeNumber) ||
      ids.has(category.id)
    )
      return invalid();
    ids.add(category.id);
  }
  // V0.1's catalogue requires these fixed categories; missing ones break lookup.
  if (seedCategories.some((category) => !ids.has(category.id)))
    return invalid();

  const prefs = value.prefs;
  for (const field of [
    'budget',
    'horizon',
    'lead',
    'priceWeight',
    'needWeight',
    'preferenceWeight',
  ]) {
    if (!nonNegativeNumber(prefs[field])) return invalid();
  }
  if (prefs.horizon === 0 || typeof prefs.fragranceFree !== 'boolean')
    return invalid();
  if (
    !value.events.every(
      (event) =>
        isRecord(event) &&
        typeof event.date === 'string' &&
        typeof event.message === 'string',
    )
  )
    return invalid();
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Version 2 keeps the same store and record. Older pages cannot open it
    // with version 1 and accidentally bypass the revision check below.
    const request = indexedDB.open(DATABASE, DATABASE_VERSION);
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
      reject(
        new Error(
          'Browser storage is blocked by another NeedWise tab. Close that tab and reload.',
        ),
      );
    };
    request.onerror = () => {
      settled = true;
      reject(
        request.error ?? new Error('Browser storage could not be opened.'),
      );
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

async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest,
  completedValue: (result: unknown) => T,
): Promise<T> {
  const connection = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction | undefined;
    let request: IDBRequest | undefined;
    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      connection.close();
      reject(
        error instanceof Error
          ? error
          : new Error('Browser storage transaction failed.'),
      );
    };
    try {
      tx = connection.transaction(STORE, mode);
      tx.onabort = () =>
        fail(
          tx?.error ?? new Error('Browser storage transaction was cancelled.'),
        );
      tx.onerror = () =>
        fail(
          tx?.error ??
            request?.error ??
            new Error('Browser storage transaction failed.'),
        );
      tx.oncomplete = () => {
        if (settled) return;
        try {
          const value = completedValue(request?.result);
          settled = true;
          connection.close();
          resolve(value);
        } catch (error) {
          fail(error);
        }
      };
      request = operation(tx.objectStore(STORE));
      request.onerror = () =>
        fail(request?.error ?? new Error('Browser storage request failed.'));
    } catch (error) {
      // transaction(), get(), or put() can throw synchronously too.
      try {
        tx?.abort();
      } catch {
        /* The transaction may already have ended. */
      }
      fail(error);
    }
  });
}

export function load(): Promise<State> {
  return transaction(
    'readonly',
    (store) => store.get(KEY),
    (value) => {
      if (value === undefined) return initialState();
      assertState(value);
      return { ...value, revision: value.revision ?? 0 };
    },
  );
}

export async function save(
  state: State,
  expectedRevision = state.revision ?? 0,
  options: SaveOptions = {},
): Promise<State> {
  assertState(state);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new Error(
      'The saved data revision is invalid. Reload NeedWise before trying again.',
    );
  }

  const nextState = structuredClone(state);
  const connection = await openDatabase();

  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    let failure: Error | undefined;
    let writeFinished = false;

    try {
      tx = connection.transaction(STORE, 'readwrite');
    } catch (error) {
      connection.close();
      reject(error);
      return;
    }

    function abort(error: unknown): void {
      failure =
        error instanceof Error
          ? error
          : new Error('Browser storage transaction failed.');
      try {
        tx.abort();
      } catch {
        // An injected storage failure may have already aborted the transaction.
      }
    }

    tx.onabort = () => {
      connection.close();
      reject(
        failure ??
          tx.error ??
          new Error('Browser storage transaction was cancelled.'),
      );
    };
    tx.onerror = () => {
      failure ??= tx.error ?? new Error('Browser storage transaction failed.');
    };
    tx.oncomplete = () => {
      connection.close();
      if (!writeFinished) {
        reject(failure ?? new Error('Browser storage did not finish saving.'));
        return;
      }
      // A successful put request is insufficient: its transaction can still abort.
      resolve(nextState);
    };

    try {
      const store = tx.objectStore(STORE);
      const read = store.get(KEY);

      read.onerror = () => {
        failure = read.error ?? new Error('Browser storage could not be read.');
      };
      read.onsuccess = () => {
        try {
          const storedValue: unknown = read.result;
          let currentState = initialState();
          let invalidData = false;

          if (storedValue !== undefined) {
            try {
              assertState(storedValue);
              currentState = {
                ...storedValue,
                revision: storedValue.revision ?? 0,
              };
            } catch (error) {
              if (!options.replaceInvalidData) throw error;
              invalidData = true;
            }
          }

          if (!invalidData && currentState.revision !== expectedRevision) {
            throw new StorageConflictError(currentState);
          }

          let currentRevision = currentState.revision ?? 0;
          if (
            invalidData &&
            isRecord(storedValue) &&
            Number.isSafeInteger(storedValue.revision) &&
            Number(storedValue.revision) >= 0
          ) {
            currentRevision = Number(storedValue.revision);
          }
          nextState.revision = Math.max(currentRevision, expectedRevision) + 1;
          if (!Number.isSafeInteger(nextState.revision)) {
            throw new Error(
              'The saved data revision is too large. The stored data has not been changed.',
            );
          }

          // The read and write share one transaction. Another tab must wait
          // until this transaction finishes before checking its own revision.
          const write = store.put(nextState, KEY);
          write.onerror = () => {
            failure =
              write.error ?? new Error('Browser storage could not be saved.');
          };
          write.onsuccess = () => {
            writeFinished = true;
          };
        } catch (error) {
          abort(error);
        }
      };
    } catch (error) {
      abort(error);
    }
  });
}
