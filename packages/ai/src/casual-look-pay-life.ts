/**
 * "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand." (Moonlight Bargain, CR 119.4,
 * 701.20e): the cards looked at are `pendingCards`, `lifePerCard` is the price of each card kept. The agent pays life as for a shock land (`PAY_LIFE_ABOVE`): each card it keeps costs life,
 * so the best cards first (a land while it has fewer than four, else the most expensive it can cast soon), while the life left stays above `PAY_LIFE_ABOVE`, and never a card worth
 * little (a land it does not need, a mana value of 1 or less).
 */
import type {
  Action,
  ChooseCardsDecision,
  GameView,
  ObjectId,
  ObjectView,
} from '@commander-arena/engine';
import { PAY_LIFE_ABOVE } from './casual-permanents';
import { findObject, isLand, manaValueOf, ownLife } from './casual-view';

/** The least a card is worth for the agent to pay life for it. */
const WORTH_PAYING_FOR = 2;

export function chooseLifePaidTake(
  view: GameView,
  d: ChooseCardsDecision,
  lifePerCard: number,
): Action {
  const seen = new Map<ObjectId, ObjectView>((view.pendingCards ?? []).map((o) => [o.id, o]));
  const lands = view.battlefield.filter((p) => p.controller === view.viewer && isLand(p)).length;
  const worth = (id: ObjectId): number => {
    const o = seen.get(id) ?? findObject(view, id);
    if (o === undefined) return 0;
    if (isLand(o)) return lands < 4 ? 100 : 1;
    return Math.min(manaValueOf(o), lands + 2);
  };
  let life = ownLife(view);
  const taken: ObjectId[] = [];
  for (const card of d.legal
    .map((id, index) => ({ id, index, worth: worth(id) }))
    .sort((a, b) => b.worth - a.worth || a.index - b.index)) {
    if (taken.length >= d.max || card.worth < WORTH_PAYING_FOR) break;
    if (life - lifePerCard <= PAY_LIFE_ABOVE) break;
    life -= lifePerCard;
    taken.push(card.id);
  }
  return { kind: 'chooseCards', objects: d.legal.filter((id) => taken.includes(id)) };
}
