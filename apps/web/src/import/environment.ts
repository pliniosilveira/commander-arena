/**
 * Wires the import feature for the browser: the Scryfall client with its IndexedDB cache, the
 * support cache, the import service and the deck store. This is the page, not the
 * engine, so real `fetch`, `Date.now` and `setTimeout` are the defaults here; tests inject their
 * own.
 */
import {
  type CardSearch,
  cachedSupport,
  createCardSearch,
  createRequestQueue,
  createScryfallClient,
  DEFAULT_OVERRIDES,
  PARSER_VERSION,
  type ScryfallClient,
  type ScryfallFetch,
  type StoredCard,
  type SupportReport,
} from '@commander-arena/cards';
import {
  DeletionLog,
  type LogStorage,
  pageStorage,
  SyncedDeckStore,
} from '../account/synced-decks';
import { createDeckRecords } from '../records/idb';
import type { DeckRecords } from '../records/record-store';
import { AppDatabase, defaultFactory, IdbCardCache, IdbDeckStore, IdbSupportCache } from './idb';
import { createImportService } from './service';
import type { ImportEnvironment, ImportService } from './types';

export interface ImportEnvironmentOptions {
  readonly fetch?: ScryfallFetch;
  /** Milliseconds since the epoch. Default `Date.now`. */
  readonly now?: () => number;
  /** Default `setTimeout`. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** The IndexedDB factory; `null` forces the in-memory fallback. Default the page's. */
  readonly idb?: IDBFactory | null;
  /** Where the deletion log of the deck sync lives; `null` keeps it in memory. Default the page's localStorage. */
  readonly storage?: LogStorage | null;
}

/** The environment of the page: also makes import services that read cards from another source. */
export interface BrowserImportEnvironment extends ImportEnvironment {
  /** The Scryfall client of the page (with its IndexedDB card cache): the library of decks reads from it (D-215). */
  readonly client: ScryfallClient;
  /** The deck store with what the account sync needs (`src/account/synced-decks.ts`). */
  readonly decks: SyncedDeckStore;
  /** The finished games of the player's decks (`src/records/`). */
  readonly records: DeckRecords;
  /**
   * An import service like `service`, with the same support cache, overrides (the engine's
   * fixtures) and parser version, resolving names through `client`. The precons use it with a
   * client that answers from their snapshot (D-137).
   */
  serviceFor(client: ScryfallClient): ImportService;
  /** The deck builder's card search (issue 1174), on the same request queue as `client`, so Scryfall's spacing holds for both. */
  readonly search: CardSearch;
  /** A card's support status, from the same cache as the import. */
  support(card: StoredCard): Promise<SupportReport>;
}

export function createImportEnvironment(
  options: ImportEnvironmentOptions = {},
): BrowserImportEnvironment {
  const now = options.now ?? (() => Date.now());
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  // Late-bound so a replaced global fetch (tests, extensions) is the one used.
  const fetchFn: ScryfallFetch =
    options.fetch ?? ((url, init) => globalThis.fetch.bind(globalThis)(url, init));
  const database = new AppDatabase(options.idb === undefined ? defaultFactory() : options.idb);

  const queue = createRequestQueue({ fetch: fetchFn, now, sleep });
  const cardCache = new IdbCardCache(database, now);
  const client = createScryfallClient({ fetch: fetchFn, now, sleep, cache: cardCache, queue });
  const search = createCardSearch({ fetch: fetchFn, now, sleep, cache: cardCache, queue });
  const supportCache = new IdbSupportCache(database);
  const serviceFor = (source: ScryfallClient): ImportService =>
    createImportService({
      client: source,
      supportCache,
      overrides: DEFAULT_OVERRIDES,
    });
  const service = serviceFor(client);
  const records = createDeckRecords(options.idb === undefined ? defaultFactory() : options.idb);
  const decks = new SyncedDeckStore(
    new IdbDeckStore(database, now),
    new DeletionLog(options.storage === undefined ? pageStorage() : options.storage),
    now,
    (ids) => records.forget(ids),
  );

  return {
    service,
    client,
    serviceFor,
    decks,
    records,
    search,
    support: (card) => cachedSupport(supportCache, card, PARSER_VERSION, DEFAULT_OVERRIDES),
  };
}
