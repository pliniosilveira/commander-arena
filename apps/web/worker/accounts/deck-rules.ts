/**
 * The deck sync rules, shared by the Worker (`decks.ts`) and the page (`src/account/sync.ts`), so both sides decide alike. Pure.
 *
 * A deck travels as a `SyncDeck`: the page's saved deck (`src/import/types.ts`, `SavedDeck`) without its picture links, which the
 * page fetches again, plus `updatedAt` and `deleted`. A deleted deck is a tombstone: same id, empty name and text, the time of the
 * deletion. The merge rule is "newest wins, per deck" (`isNewer`): each side keeps, for each id, the version with the latest
 * `updatedAt`; a tie goes to the deletion, then to the larger content, so every device ends on the same version whatever the order.
 */

export interface SyncDeck {
  /** `deck-...` for a saved deck, `precon:<precon id>` for an edited precon. */
  readonly id: string;
  readonly name: string;
  /** The decklist text. */
  readonly text: string;
  /** The precon this record edits; absent for a saved deck. */
  readonly preconId?: string;
  /** Milliseconds since the epoch: when the deck was saved, or deleted. */
  readonly updatedAt: number;
  readonly deleted: boolean;
}

/** The size limits of the sync API, checked by the Worker and respected by the page. */
export const DECK_LIMITS = {
  /** Characters of a deck id. */
  id: 120,
  /** Characters of a deck name. */
  name: 200,
  /** Characters of a decklist: a long list with set codes is about 8,000. */
  text: 32_768,
  /** Decks (not counting deleted ones) one account keeps. */
  liveDecks: 250,
  /** Records one account keeps, tombstones included. */
  records: 1000,
  /** Decks in one upload. */
  perRequest: 250,
  /** Bytes of one upload. */
  bodyBytes: 4 * 1024 * 1024,
} as const;

const ID = /^[A-Za-z0-9:_.-]+$/;

/** The earliest stamp accepted (2020-01-01), and how far past the server's clock a stamp may be. */
const EARLIEST = Date.UTC(2020, 0, 1);
const CLOCK_SLACK_MS = 24 * 60 * 60 * 1000;

export function isDeckId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= DECK_LIMITS.id &&
    ID.test(value)
  );
}

/** A time a device may send: not before the game existed, not far past the server's clock. */
export function isStamp(value: unknown, now: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= EARLIEST &&
    value <= now + CLOCK_SLACK_MS
  );
}

/** The deck `value` stands for, or why it is refused. `now` bounds the stamp: a device clock far ahead would win every merge. */
export function readSyncDeck(value: unknown, now: number): SyncDeck | { readonly refused: string } {
  if (typeof value !== 'object' || value === null) return { refused: 'a deck is not an object' };
  const deck = value as Record<string, unknown>;
  const { id, name, text, preconId, updatedAt, deleted } = deck;
  if (!isDeckId(id)) return { refused: 'a deck id is not valid' };
  if (typeof name !== 'string' || name.length > DECK_LIMITS.name)
    return { refused: `deck ${id}: the name is missing or too long` };
  if (typeof text !== 'string' || text.length > DECK_LIMITS.text)
    return { refused: `deck ${id}: the list is missing or too long` };
  if (typeof deleted !== 'boolean')
    return { refused: `deck ${id}: "deleted" is not true or false` };
  if (!isStamp(updatedAt, now))
    return { refused: `deck ${id}: the time is not valid (is this device's clock right?)` };
  if (preconId !== undefined) {
    if (typeof preconId !== 'string' || id !== `precon:${preconId}`)
      return { refused: `deck ${id}: the precon id does not match` };
  } else if (id.startsWith('precon:')) {
    return { refused: `deck ${id}: the precon id is missing` };
  }
  if (deleted && (name !== '' || text !== ''))
    return { refused: `deck ${id}: a deleted deck keeps no name or list` };
  return {
    id,
    name,
    text,
    ...(typeof preconId === 'string' ? { preconId } : {}),
    updatedAt,
    deleted,
  };
}

function contentKey(deck: SyncDeck): string {
  return `${deck.name}\u0000${deck.text}\u0000${deck.preconId ?? ''}`;
}

/** True when `a` replaces `b` (same id): a later stamp; on a tie the deletion, then the larger content. Equal versions: false. */
export function isNewer(a: SyncDeck, b: SyncDeck): boolean {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  if (a.deleted !== b.deleted) return a.deleted;
  return contentKey(a) > contentKey(b);
}

/** The newest version of each id among `decks`. */
export function newestById(decks: readonly SyncDeck[]): Map<string, SyncDeck> {
  const newest = new Map<string, SyncDeck>();
  for (const deck of decks) {
    const known = newest.get(deck.id);
    if (known === undefined || isNewer(deck, known)) newest.set(deck.id, deck);
  }
  return newest;
}

export interface SyncPlan {
  /** Local versions the server lacks or has older: to upload. */
  readonly upload: readonly SyncDeck[];
  /** Server versions this device lacks or has older: to write here (a deletion deletes). */
  readonly apply: readonly SyncDeck[];
}

/** What one device and the server must exchange so both hold the newest version of every deck. */
export function planSync(local: readonly SyncDeck[], remote: readonly SyncDeck[]): SyncPlan {
  const mine = newestById(local);
  const theirs = newestById(remote);
  const upload: SyncDeck[] = [];
  const apply: SyncDeck[] = [];
  for (const [id, deck] of mine) {
    const other = theirs.get(id);
    // A local tombstone of a deck the server never had needs no upload.
    if (other === undefined ? !deck.deleted : isNewer(deck, other)) upload.push(deck);
  }
  for (const [id, deck] of theirs) {
    const other = mine.get(id);
    if (other === undefined ? !deck.deleted : isNewer(deck, other)) apply.push(deck);
  }
  return { upload, apply };
}
