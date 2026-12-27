import type { ScryfallClient, StoredCard } from '@commander-arena/cards';
import { useEffect, useState } from 'react';
import { sameCard } from '../../campaign/deck';

export interface CardLookup {
  /** The cards found, by the name asked for. */
  readonly cards: ReadonlyMap<string, StoredCard>;
  /** False while a lookup is out, so a place can be kept for a picture that may come. */
  readonly ready: boolean;
}

const NOTHING: ReadonlyMap<string, StoredCard> = new Map();

type Found = Promise<StoredCard | null>;

/** The lookups of each client, by name: a scene's art, its text and the codex ask for the same cards at the same moment. */
const lookups = new WeakMap<ScryfallClient, Map<string, Found>>();

/** The cards of `names`, asking the client only for those no other part of the page has asked for. */
export async function lookUpCards(
  client: ScryfallClient,
  names: readonly string[],
): Promise<ReadonlyMap<string, StoredCard>> {
  const known = lookups.get(client) ?? new Map<string, Found>();
  lookups.set(client, known);
  const missing = names.filter((name) => !known.has(name));
  if (missing.length > 0) {
    const batch = client.resolveNames(missing).then(
      (resolved) => [...resolved.found.values()],
      // Pictures are an extra: without them the names are shown.
      () => [],
    );
    for (const name of missing) {
      const found = batch.then((all) => all.find((c) => sameCard(name, c.name)) ?? null);
      known.set(name, found);
      // Not found, or not reachable right now: the next part of the page that needs it asks again.
      void found.then((card) => {
        if (card === null) known.delete(name);
      });
    }
  }
  const cards = new Map<string, StoredCard>();
  for (const name of names) {
    const card = await known.get(name);
    if (card != null) cards.set(name, card);
  }
  return cards;
}

/** The cards of `names`, once looked up (the lookups are cached, so this costs a request only the first time). */
export function useCards(client: ScryfallClient | undefined, names: readonly string[]): CardLookup {
  const key = names.join('\n');
  const [found, setFound] = useState<{ key: string; cards: ReadonlyMap<string, StoredCard> }>({
    key: '',
    cards: NOTHING,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `names`
  useEffect(() => {
    if (client === undefined || names.length === 0) return;
    let live = true;
    void lookUpCards(client, names).then((cards) => {
      if (live) setFound({ key, cards });
    });
    return () => {
      live = false;
    };
  }, [client, key]);
  return {
    cards: found.cards,
    ready: client === undefined || names.length === 0 || found.key === key,
  };
}
