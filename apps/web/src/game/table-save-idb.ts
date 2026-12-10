/**
 * The IndexedDB backend of a multiplayer table's saved game (`table-save.ts`, issue 753 step 4). The game Worker writes it and the
 * page reads it (both can open IndexedDB). A database of its own, `commander-arena-table` version 1: the store `save` holds the
 * table (`table`), the options (`options`) and the progress (`progress`), and the store `entries` the journal, one entry per
 * record in order (auto-increment keys). Entries and progress are written in one transaction, so a save is never half written.
 *
 * Like the game history (`history-idb.ts`) it fails soft: without IndexedDB (a private window, blocked site data) nothing is saved
 * and nothing throws; the game simply cannot be resumed.
 */
import type { NewGameOptions } from './protocol';
import {
  type JournalEntry,
  type SaveProgress,
  TABLE_SAVE_FORMAT,
  type TableMeta,
  type TableSaveStore,
} from './table-save';

export const TABLE_DATABASE_NAME = 'commander-arena-table';
const VERSION = 1;
const SAVE = 'save';
const ENTRIES = 'entries';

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
      const request = factory.open(TABLE_DATABASE_NAME, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SAVE)) db.createObjectStore(SAVE);
        if (!db.objectStoreNames.contains(ENTRIES)) {
          db.createObjectStore(ENTRIES, { autoIncrement: true });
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

/** The IndexedDB factory of the page or the Worker, or null when there is none or access is blocked. */
function defaultFactory(): IDBFactory | null {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

export function createIdbTableSave(factory: IDBFactory | null = defaultFactory()): TableSaveStore {
  let opened: Promise<IDBDatabase | null> | null = null;

  /** Runs one transaction over both stores; any failure gives `fallback`. */
  async function run<T>(
    mode: IDBTransactionMode,
    action: (save: IDBObjectStore, entries: IDBObjectStore) => Promise<T>,
    fallback: T,
  ): Promise<T> {
    try {
      opened ??= connect(factory);
      const db = await opened;
      if (db === null) return fallback;
      const transaction = db.transaction([SAVE, ENTRIES], mode);
      const done = finished(transaction);
      done.catch(() => undefined);
      const result = await action(transaction.objectStore(SAVE), transaction.objectStore(ENTRIES));
      await done;
      return result;
    } catch {
      return fallback;
    }
  }

  return {
    begin: (table, options) =>
      run(
        'readwrite',
        async (save, entries) => {
          await Promise.all([settle(save.clear()), settle(entries.clear())]);
          const progress: SaveProgress = { lastSeq: {}, revision: 0, turn: 0 };
          await Promise.all([
            settle(save.put({ format: TABLE_SAVE_FORMAT, table }, 'table')),
            settle(save.put(options, 'options')),
            settle(save.put(progress, 'progress')),
          ]);
        },
        undefined,
      ),
    append: (more, progress) =>
      run(
        'readwrite',
        async (save, entries) => {
          // Only while a game is saved: after `clear`, a late write of the game that ended adds nothing.
          if ((await settle(save.get('table'))) === undefined) return;
          await Promise.all([
            ...more.map((entry) => settle(entries.add(entry))),
            settle(save.put(progress, 'progress')),
          ]);
        },
        undefined,
      ),
    loadTable: () =>
      run(
        'readonly',
        async (save) => {
          const stored = (await settle(save.get('table'))) as
            | { readonly format: unknown; readonly table: TableMeta }
            | undefined;
          return stored?.format === TABLE_SAVE_FORMAT ? stored.table : null;
        },
        null,
      ),
    load: () =>
      run(
        'readonly',
        async (save, entries) => {
          const [stored, options, progress, list] = await Promise.all([
            settle(save.get('table')) as Promise<
              { readonly format: unknown; readonly table: TableMeta } | undefined
            >,
            settle(save.get('options')) as Promise<NewGameOptions | undefined>,
            settle(save.get('progress')) as Promise<SaveProgress | undefined>,
            settle(entries.getAll()) as Promise<JournalEntry[]>,
          ]);
          if (stored?.format !== TABLE_SAVE_FORMAT || options === undefined) return null;
          return {
            format: TABLE_SAVE_FORMAT,
            table: stored.table,
            options,
            entries: list,
            progress: progress ?? { lastSeq: {}, revision: 0, turn: 0 },
          };
        },
        null,
      ),
    clear: () =>
      run(
        'readwrite',
        async (save, entries) => {
          await Promise.all([settle(save.clear()), settle(entries.clear())]);
        },
        undefined,
      ),
  };
}
