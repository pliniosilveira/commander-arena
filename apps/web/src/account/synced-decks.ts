/**
 * The deck store of the page with what the account sync needs (`sync.ts`), around the IndexedDB store (`src/import/stores.ts`):
 *
 * - a deletion log in localStorage, so a deck deleted here is deleted on the other devices too (a tombstone, `deck-rules.ts`);
 * - a signal when the player changes a deck (the sync uploads soon after) and one when the sync changed decks here (the deck lists
 *   read the store again).
 *
 * Signed out, it behaves exactly as the store inside it; the log only grows by one small entry per deleted deck.
 */
import type { PrintingArtMap } from '@commander-arena/cards';
import { dropsRecord } from '../../worker/accounts/deck-game-rules';
import { isNewer, newestById, type SyncDeck } from '../../worker/accounts/deck-rules';
import type { KvDeckStore } from '../import/stores';
import type { DeckStoreApi, DeckToSave, SavedDeck } from '../import/types';

/** The storage the log uses: the page's localStorage, or a test's own. */
export interface LogStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const LOG_KEY = 'commander-arena.deck-deletions';

/** Deletions older than the newest this many are forgotten. */
const LOG_SIZE = 500;

/** When each deck was deleted here, by id. Fails soft: with no storage it lasts for this visit. */
export class DeletionLog {
  private memory: Map<string, number> | null = null;

  constructor(private readonly storage: LogStorage | null) {}

  entries(): ReadonlyMap<string, number> {
    if (this.memory !== null) return this.memory;
    const read = new Map<string, number>();
    try {
      const parsed: unknown = JSON.parse(this.storage?.getItem(LOG_KEY) ?? '{}');
      if (typeof parsed === 'object' && parsed !== null) {
        for (const [id, at] of Object.entries(parsed)) if (typeof at === 'number') read.set(id, at);
      }
    } catch {
      // A broken entry is an empty log.
    }
    this.memory = read;
    return read;
  }

  add(id: string, at: number): void {
    const next = new Map(this.entries());
    next.set(id, at);
    this.save(next);
  }

  forget(id: string): void {
    if (!this.entries().has(id)) return;
    const next = new Map(this.entries());
    next.delete(id);
    this.save(next);
  }

  private save(entries: Map<string, number>): void {
    const kept = [...entries].sort((a, b) => b[1] - a[1]).slice(0, LOG_SIZE);
    this.memory = new Map(kept);
    try {
      this.storage?.setItem(LOG_KEY, JSON.stringify(Object.fromEntries(kept)));
    } catch {
      // Blocked or full storage: the log holds for this visit.
    }
  }
}

/** The page's localStorage, or null where there is none or it is blocked. */
export function pageStorage(): LogStorage | null {
  try {
    return (globalThis as { localStorage?: LogStorage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** The time of a saved record, in milliseconds; 0 when it cannot be read. */
function timeOf(record: SavedDeck): number {
  const at = Date.parse(record.savedAt);
  return Number.isFinite(at) ? at : 0;
}

const PRECON_PREFIX = 'precon:';

export class SyncedDeckStore implements DeckStoreApi {
  private readonly changed = new Set<() => void>();
  private readonly local = new Set<() => void>();

  constructor(
    private readonly inner: KvDeckStore,
    private readonly deletions: DeletionLog,
    private readonly now: () => number,
    /** Told which decks were deleted, here or on another device: their records go too (`src/records/`). */
    private readonly onDeleted: (ids: ReadonlySet<string>) => Promise<void> = async () => undefined,
  ) {}

  list(): Promise<readonly SavedDeck[]> {
    return this.inner.list();
  }

  overrides(): Promise<readonly SavedDeck[]> {
    return this.inner.overrides();
  }

  async save(deck: DeckToSave): Promise<SavedDeck> {
    return this.wrote(await this.inner.save(deck));
  }

  async saveOverride(preconId: string, name: string, text: string): Promise<SavedDeck> {
    return this.wrote(await this.inner.saveOverride(preconId, name, text));
  }

  async remove(id: string): Promise<void> {
    await this.inner.remove(id);
    await this.onDeleted(new Set([id]));
    this.deleted(id);
  }

  async removeOverride(preconId: string): Promise<void> {
    await this.inner.removeOverride(preconId);
    this.deleted(`${PRECON_PREFIX}${preconId}`);
  }

  /** Picture links are not synced: each device fetches its own. */
  addPrintingArt(id: string, art: PrintingArtMap): Promise<void> {
    return this.inner.addPrintingArt(id, art);
  }

  /** Called when the sync changed decks here: the lists read the store again. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void {
    this.changed.add(listener);
    return () => this.changed.delete(listener);
  }

  /** Called when the player saved or deleted a deck here. Returns the unsubscribe. */
  onLocalChange(listener: () => void): () => void {
    this.local.add(listener);
    return () => this.local.delete(listener);
  }

  /** This device's decks as the sync sees them: every record, and a tombstone per logged deletion. */
  async syncDecks(): Promise<SyncDeck[]> {
    const records: SyncDeck[] = (await this.inner.all()).map((record) => ({
      id: record.id,
      name: record.name,
      text: record.text,
      ...(record.preconId === undefined ? {} : { preconId: record.preconId }),
      updatedAt: timeOf(record),
      deleted: false,
    }));
    for (const [id, at] of this.deletions.entries()) {
      records.push({ id, name: '', text: '', updatedAt: at, deleted: true });
    }
    return records;
  }

  /**
   * Writes what the server holds newer than this device: a deck is written, a tombstone deletes. Each is checked again against the
   * store as it is now, so a deck the player saved while the sync was out is not overwritten by an older one.
   */
  async apply(decks: readonly SyncDeck[]): Promise<void> {
    if (decks.length === 0) return;
    const current = newestById(await this.syncDecks());
    let wrote = false;
    const gone = new Set<string>();
    for (const deck of decks) {
      const mine = current.get(deck.id);
      if (mine === undefined ? deck.deleted : !isNewer(deck, mine)) continue;
      wrote = true;
      if (deck.deleted) {
        await this.inner.remove(deck.id);
        if (dropsRecord(deck)) gone.add(deck.id);
        this.deletions.add(deck.id, deck.updatedAt);
      } else {
        await this.inner.putSynced({
          id: deck.id,
          name: deck.name,
          text: deck.text,
          savedAt: new Date(deck.updatedAt).toISOString(),
          ...(deck.preconId === undefined ? {} : { preconId: deck.preconId }),
        });
        this.deletions.forget(deck.id);
      }
    }
    await this.onDeleted(gone);
    if (wrote) for (const listener of [...this.changed]) listener();
  }

  private wrote(record: SavedDeck): SavedDeck {
    this.deletions.forget(record.id);
    for (const listener of [...this.local]) listener();
    return record;
  }

  private deleted(id: string): void {
    this.deletions.add(id, this.now());
    for (const listener of [...this.local]) listener();
  }
}
