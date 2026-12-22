/**
 * The agent chooses the cards an opponent finds while it controls that opponent's search (Opposition Agent, CR 723.2, 723.5): the decision is the opponent's library, asked of the agent with
 * `control: 'search'` (`ChooseCardsDecision.onBehalfOf` names the searcher).
 *
 * When the cards found are exiled and the agent may play them (`foundExiled` names it), it takes as many as it may, the best first: a nonland card by mana value, highest first (the mana of any
 * color pays for it, so the color of a card does not matter), then the lands. Otherwise the cards go to the opponent, so the agent finds as few as it must, the least valuable.
 * The answer keeps what the decision asks of it: the land type the cards share (`shareLandType`), the total mana value (`totalManaValue`).
 */
import type {
  Action,
  ChooseCardsDecision,
  GameView,
  ObjectId,
  ObjectView,
} from '@commander-arena/engine';
import { isLand, manaValueOf } from './casual-view';

/** What a card is worth to the player who finds it: a nonland card by its mana value, above any land (a land counts less than a one-drop). */
function worthOf(o: ObjectView | undefined): number {
  if (o === undefined) return 0;
  return isLand(o) ? 0.5 : Math.max(manaValueOf(o), 1);
}

/** The cards of `ids` in the order the agent wants to find them: the most worth first (`best`) or the least worth first; the order the engine lists on a tie. */
function ranked(
  ids: readonly ObjectId[],
  cards: ReadonlyMap<ObjectId, ObjectView>,
  best: boolean,
): ObjectId[] {
  return ids
    .map((id, index) => ({ id, index, worth: worthOf(cards.get(id)) }))
    .sort((a, b) => (best ? b.worth - a.worth : a.worth - b.worth) || a.index - b.index)
    .map((c) => c.id);
}

/** CR 205.3i: of the cards that share a land type, the cards of the land type that holds the most worth (up to what is allowed). */
function sharingType(
  d: ChooseCardsDecision,
  types: Readonly<Record<ObjectId, readonly string[]>>,
  cards: ReadonlyMap<ObjectId, ObjectView>,
  best: boolean,
): ObjectId[] {
  const kinds = [...new Set(d.legal.flatMap((id) => types[id] ?? []))];
  let pick: { cards: ObjectId[]; total: number } | null = null;
  for (const kind of kinds) {
    const own = ranked(
      d.legal.filter((id) => (types[id] ?? []).includes(kind)),
      cards,
      best,
    ).slice(0, best ? d.max : d.min);
    const total = own.reduce((n, id) => n + worthOf(cards.get(id)), 0);
    if (pick === null || (best ? total > pick.total : total < pick.total))
      pick = { cards: own, total };
  }
  return pick === null ? [] : pick.cards;
}

export function chooseControlledSearch(view: GameView, d: ChooseCardsDecision): Action {
  const cards = new Map<ObjectId, ObjectView>((view.pendingCards ?? []).map((o) => [o.id, o]));
  const keeps = d.foundExiled?.includes(view.viewer) === true;
  let found: ObjectId[];
  if (d.shareLandType !== undefined) {
    found = sharingType(d, d.shareLandType, cards, keeps);
  } else if (d.totalManaValue !== undefined) {
    // "Any number of cards with total mana value N or less": the most worth that fits; nothing when the cards go to the opponent.
    found = [];
    if (keeps) {
      let total = 0;
      for (const id of ranked(d.legal, cards, true)) {
        const mv = d.totalManaValue.values[id] ?? 0;
        if (found.length >= d.max || total + mv > d.totalManaValue.limit) continue;
        found.push(id);
        total += mv;
      }
    }
  } else {
    found = ranked(d.legal, cards, keeps).slice(0, keeps ? d.max : d.min);
  }
  // The answer is in the order the engine lists the cards, as for every other search.
  const chosen = new Set(found);
  return { kind: 'chooseCards', objects: d.legal.filter((id) => chosen.has(id)) };
}
