/** What the page shows of a deck's record (issue 1222). Imports nothing of the page, so the import feature's types can name it. */
import type { RecordedLoss } from '../../worker/accounts/deck-game-rules';

export interface CardChange {
  readonly name: string;
  readonly count: number;
}

export interface Tallied {
  readonly games: number;
  readonly wins: number;
  readonly draws: number;
  /** The mean turn the games ended in, to one decimal. */
  readonly averageTurn: number;
  /** The most common way of losing, and how many of the losses it was; null without a loss. */
  readonly commonLoss: {
    readonly reason: RecordedLoss;
    readonly times: number;
    readonly losses: number;
  } | null;
}

export interface DeckVersion extends Tallied {
  /** 1 for the first list the deck was played with. */
  readonly number: number;
  readonly firstPlayed: number;
  readonly lastPlayed: number;
  /** The cards changed since the version before; empty for the first. */
  readonly added: readonly CardChange[];
  readonly removed: readonly CardChange[];
}

export interface DeckRecord extends Tallied {
  /** Newest first. */
  readonly versions: readonly DeckVersion[];
}

/** The records as the deck screens read them (`DeckRecords`). */
export interface DeckRecordsView {
  /** The record of every deck that has one, by deck id. */
  all(): Promise<ReadonlyMap<string, DeckRecord>>;
  /** Called when any record changed, also by the account sync. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}
