/**
 * The IndexedDB backend of the game history (`game-history.ts`). Browser only. A database of its own, `commander-arena-games`
 * version 1, with one object store `games` (auto-increment keys, so the lowest key is the oldest game), apart from the import
 * feature's `commander-arena` database so that neither has to change the other's version.
 *
 * Like the import stores (`import/idb.ts`) it fails soft: when IndexedDB is missing or blocked (a private window, blocked site data,
 * a quota error) it keeps the games of this session in memory and nothing throws into the page.
 */
import { createMemoryHistoryBackend, type HistoryBackend, type StoredGame } from './game-history';

export const HISTORY_DATABASE_NAME = 'commander-arena-games';
const VERSION = 1;
const STORE = 'games';

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB aborted'));
  });
}

function connect(factory: IDBFactory | null): Promise<IDBDatabase | null> {
  if (factory === null) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = factory.open(HISTORY_DATABASE_NAME, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { autoIncrement: true });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** The page's IndexedDB factory, or null when the browser has none or blocks access to it. */
function pageFactory(): IDBFactory | null {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

export function createIdbHistoryBackend(
  factory: IDBFactory | null = pageFactory(),
): HistoryBackend {
  const memory = createMemoryHistoryBackend();
  let opened: Promise<IDBDatabase | null> | null = null;
  let usable = true;

  /** Runs one transaction, or the memory fallback once IndexedDB has failed. */
  async function run<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => Promise<T>,
    fallback: () => Promise<T>,
  ): Promise<T> {
    if (!usable) return fallback();
    try {
      opened ??= connect(factory);
      const db = await opened;
      if (db === null) {
        usable = false;
        return fallback();
      }
      const transaction = db.transaction(STORE, mode);
      const done = finished(transaction);
      done.catch(() => undefined);
      const result = await action(transaction.objectStore(STORE));
      if (mode === 'readwrite') await done;
      return result;
    } catch {
      usable = false;
      return fallback();
    }
  }

  return {
    add: (bytes) =>
      run(
        'readwrite',
        async (store) => {
          await settle(store.add(bytes));
        },
        () => memory.add(bytes),
      ),
    all: () =>
      run(
        'readonly',
        async (store) => {
          const [keys, values] = await Promise.all([
            settle(store.getAllKeys()),
            settle(store.getAll()),
          ]);
          const games: StoredGame[] = [];
          for (const [i, key] of keys.entries()) {
            const value: unknown = values[i];
            if (typeof key === 'number' && value instanceof Uint8Array)
              games.push({ id: key, bytes: value });
          }
          return games;
        },
        () => memory.all(),
      ),
    delete: (ids) =>
      run(
        'readwrite',
        async (store) => {
          await Promise.all(ids.map((id) => settle(store.delete(id))));
        },
        () => memory.delete(ids),
      ),
    clear: () =>
      run(
        'readwrite',
        async (store) => {
          await settle(store.clear());
        },
        () => memory.clear(),
      ),
  };
}
