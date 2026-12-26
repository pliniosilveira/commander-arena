/**
 * The check of every card the DM gives the player (issue 1175): the card exists under that exact name, the game fully supports
 * it, it is legal in Commander, it fits the commander's color identity, and the deck stays singleton (no second copy in the deck,
 * the inventory or a quest). A card that fails is not given; its reason goes back to the DM with the next scene, and the player
 * sees it at once.
 */
import {
  choosesCommanderColor,
  deckIdentityOf,
  isBasicLand,
  type ScryfallClient,
  type StoredCard,
  type SupportReport,
} from '@commander-arena/cards';
import { commanderNamesOf, deckHas, mainCardsOf, sameCard } from './deck';

export interface CardCheckDeps {
  readonly client: ScryfallClient;
  readonly support: (card: StoredCard) => Promise<SupportReport>;
}

export type CardVerdict =
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly name: string; readonly reason: string };

/** What the player already holds besides the deck. */
export interface Holdings {
  readonly deck: string;
  readonly inventory: readonly string[];
  readonly quests: readonly string[];
}

/** Checks `names` in order; a later name that repeats an earlier accepted one is refused as a second copy. */
export type CardCheck = (names: readonly string[], held: Holdings) => Promise<CardVerdict[]>;

const COLOR_NAMES: Record<string, string> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
};

export function createCardCheck(deps: CardCheckDeps): CardCheck {
  return async (names, held) => {
    if (names.length === 0) return [];
    const commanders = commanderNamesOf(held.deck);
    const resolved = await deps.client.resolveNames([...names, ...commanders]);
    const cards = [...resolved.found.values()];
    const find = (name: string) => cards.find((card) => sameCard(name, card.name));
    // A commander that could not be looked up allows every color: the deck itself was checked when it was copied.
    const identity = new Set<string>(
      commanders.flatMap(
        (name): readonly string[] => find(name)?.colorIdentity ?? ['W', 'U', 'B', 'R', 'G'],
      ),
    );
    // CR 903.4b: a commander whose color is chosen before the game adds a color the deck needs; one that no card needs yet can still be chosen for a new card.
    let free = 0;
    const known = commanders.flatMap((name) => find(name) ?? []);
    if (known.some(choosesCommanderColor)) {
      const inDeck = await deps.client.resolveNames(mainCardsOf(held.deck).map((c) => c.name));
      const chosen = deckIdentityOf(known, inDeck.found.values());
      for (const color of chosen.identity) identity.add(color);
      free = chosen.free;
    }
    const given: string[] = [];
    const verdicts: CardVerdict[] = [];
    for (const name of names) {
      const refuse = (reason: string) => verdicts.push({ ok: false, name, reason });
      if (resolved.failures.some((f) => sameCard(f.requested, name))) {
        refuse('it could not be looked up right now');
        continue;
      }
      const card = find(name);
      if (card === undefined) {
        refuse('no Magic card has exactly that name');
        continue;
      }
      if (isBasicLand(card)) {
        refuse('a basic land is not a card to find');
        continue;
      }
      if (card.commanderLegality !== 'legal') {
        refuse(`${card.name} is not legal in Commander`);
        continue;
      }
      const outside = card.colorIdentity.filter((c) => !identity.has(c));
      if (outside.length > free) {
        refuse(
          `${card.name} is ${outside.map((c) => COLOR_NAMES[c] ?? c).join(' and ')}, outside the commander's colors`,
        );
        continue;
      }
      const owned = [...held.inventory, ...held.quests, ...given];
      if (deckHas(held.deck, card.name) || owned.some((n) => sameCard(n, card.name))) {
        refuse(`the player already has ${card.name}, and a Commander deck holds one copy`);
        continue;
      }
      const support = await deps.support(card);
      if (support.status !== 'supported') {
        refuse(`the game does not support ${card.name} yet`);
        continue;
      }
      for (const color of outside) identity.add(color);
      free -= outside.length;
      given.push(card.name);
      verdicts.push({ ok: true, name: card.name });
    }
    return verdicts;
  };
}
