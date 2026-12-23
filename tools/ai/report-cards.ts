// The card data of a report's decks. An issue carries its decks by card name (`lightDeck` of the cards package), because the text of
// the cards does not fit in the link that opens the issue: a shipped precon has its cards in the repository's snapshot, and the
// others are looked up on Scryfall through the app's own client. A report whose cards are all at hand asks nothing.

import {
  canonicalDeck,
  createScryfallClient,
  normalizeNameKey,
  parseDecklist,
  type ReplayDeck,
  replayCard,
  type SnapshotCard,
  type StoredCard,
  toSnapshotCard,
} from '@commander-arena/cards';
import { indexByName } from '../../apps/web/src/precons/snapshot-client.ts';

/** Looks card names up; the default asks Scryfall. */
export type CardLookup = (names: readonly string[]) => Promise<{
  readonly cards: readonly StoredCard[];
  readonly missing: readonly string[];
}>;

export const scryfallLookup: CardLookup = async (names) => {
  const client = createScryfallClient({
    fetch: (url, init) => fetch(url, init),
    now: () => performance.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    userAgent: 'commander-arena-report/1 (+https://github.com/pliniosilveira/commander-arena)',
  });
  const result = await client.resolveNames(names);
  const related = [...(result.related?.values() ?? [])];
  return {
    cards: [
      ...result.found.values(),
      ...related.flatMap((r) => (r.kind === 'card' ? [r.card] : [])),
    ],
    missing: [
      ...result.notFound,
      ...result.fuzzy.map((f) => f.requested),
      ...result.failures.map((f) => `${f.requested} (${f.message})`),
    ],
  };
};

/** The deck with the card data that `known` and the deck itself lack; throws, naming them, when some cannot be had. */
export async function withCards(
  deck: ReplayDeck,
  known: readonly SnapshotCard[],
  lookup: CardLookup,
): Promise<ReplayDeck> {
  if (deck.decklist === undefined) return deck;
  const carried = deck.cards ?? [];
  const find = indexByName([...known, ...carried].map((c) => ({ ...c, fetchedAt: 0 })));
  const parsed = canonicalDeck(parseDecklist(deck.decklist));
  const names = new Set(
    [...parsed.commander, ...parsed.main, ...parsed.companion].map((entry) => entry.name),
  );
  const wanted = [...names].filter((name) => find(normalizeNameKey(name)) === undefined);
  if (wanted.length === 0) return deck;
  const { cards, missing } = await lookup(wanted);
  if (missing.length > 0) {
    throw new Error(`the card data of these cards could not be had: ${missing.join('; ')}`);
  }
  return { ...deck, cards: [...carried, ...cards.map((c) => replayCard(toSnapshotCard(c)))] };
}
