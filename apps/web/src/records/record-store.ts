/**
 * Where the finished games of the player's decks are kept (issue 1222): in this browser, and, when signed in, in the account too
 * (`src/account/sync.ts` moves them). Each game is written once. A game is `sent` once the server is known to have it.
 */
import type { GamesPage, GamesUpload } from '../../worker/accounts/deck-game-rules';
import { listId } from '../../worker/accounts/deck-game-rules';
import type { Kv } from '../import/stores';
import { type DeckGame, type DeckList, type DeckRecord, recordOf } from './deck-record';
import type { DeckRecordsView } from './types';

export interface KeptGame {
  readonly game: DeckGame;
  readonly sent: boolean;
}

export interface RecordStores {
  readonly games: Kv<KeptGame>;
  readonly lists: Kv<DeckList>;
  /** `cursor`: the last game this browser got from the account. */
  readonly state: Kv<number>;
}

const CURSOR = 'cursor';

export class DeckRecords implements DeckRecordsView {
  private readonly changed = new Set<() => void>();
  private readonly local = new Set<() => void>();

  constructor(private readonly stores: RecordStores) {}

  /** Keeps a finished game; one kept already stays as it is. */
  async add({ game, list }: { game: DeckGame; list: DeckList }): Promise<void> {
    if ((await this.stores.games.get(game.id)) !== undefined) return;
    await this.stores.lists.put(listId(list.deckId, list.key), list);
    await this.stores.games.put(game.id, { game, sent: false });
    this.tell(this.changed);
    this.tell(this.local);
  }

  /** The record of every deck that has one, by deck id. */
  async all(): Promise<ReadonlyMap<string, DeckRecord>> {
    const byDeck = new Map<string, DeckGame[]>();
    for (const { game } of await this.stores.games.values()) {
      byDeck.set(game.deckId, [...(byDeck.get(game.deckId) ?? []), game]);
    }
    const lists = await this.stores.lists.values();
    const records = new Map<string, DeckRecord>();
    for (const [deckId, games] of byDeck) {
      const own = new Map(lists.filter((l) => l.deckId === deckId).map((l) => [l.key, l.cards]));
      const record = recordOf(games, own);
      if (record !== null) records.set(deckId, record);
    }
    return records;
  }

  /** The deck is deleted, here or on another device: its record goes with it. */
  async forget(deckIds: ReadonlySet<string>): Promise<void> {
    if (deckIds.size === 0) return;
    for (const { game } of await this.stores.games.values()) {
      if (deckIds.has(game.deckId)) await this.stores.games.delete(game.id);
    }
    for (const list of await this.stores.lists.values()) {
      if (deckIds.has(list.deckId)) await this.stores.lists.delete(listId(list.deckId, list.key));
    }
    this.tell(this.changed);
  }

  /** Called when any record changed, also by the sync. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void {
    this.changed.add(listener);
    return () => this.changed.delete(listener);
  }

  /** Called when a game was recorded here. Returns the unsubscribe. */
  onLocalChange(listener: () => void): () => void {
    this.local.add(listener);
    return () => this.local.delete(listener);
  }

  /** The games the account does not have yet, oldest first, with their lists. */
  async unsent(): Promise<GamesUpload> {
    const games = (await this.stores.games.values())
      .filter((kept) => !kept.sent)
      .map((kept) => kept.game)
      .sort((a, b) => a.playedAt - b.playedAt);
    return { games, lists: await this.stores.lists.values() };
  }

  async cursor(): Promise<number> {
    return (await this.stores.state.get(CURSOR)) ?? 0;
  }

  /** Writes a page of the account's games. The cursor last: cut short, the page is asked for again. */
  async apply(page: GamesPage): Promise<void> {
    for (const list of page.lists) await this.stores.lists.put(listId(list.deckId, list.key), list);
    for (const game of page.games) await this.stores.games.put(game.id, { game, sent: true });
    await this.stores.state.put(CURSOR, page.cursor);
    if (page.games.length > 0) this.tell(this.changed);
  }

  /** Signed out: the games stay here, and whatever account signs in next is sent all of them and asked for all of its own. */
  async leaveAccount(): Promise<void> {
    if ((await this.cursor()) === 0) return;
    for (const kept of await this.stores.games.values()) {
      if (kept.sent) await this.stores.games.put(kept.game.id, { ...kept, sent: false });
    }
    await this.stores.state.delete(CURSOR);
  }

  private tell(listeners: ReadonlySet<() => void>): void {
    for (const listener of [...listeners]) listener();
  }
}
