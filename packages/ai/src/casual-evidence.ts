/**
 * CasualAgent choice of "you may collect evidence 8" (`chooseCards` of purpose `exile` with `minTotalManaValue`, CR 701.59a): exile the cards of the graveyard that reach the total
 * mana value with as little loss as possible. The agent always collects when it can (the wider effect it buys is a gain, and a graveyard is a spent resource): the most expensive
 * cards first until the total is reached, then any card a later one made unnecessary goes back, the cheapest first. Deliberately simple, as the other choices.
 */
import type { ChooseCardsDecision, ObjectId } from '@commander-arena/engine';

type ChooseCardsAnswer = { readonly kind: 'chooseCards'; readonly objects: readonly ObjectId[] };

/** The cards to exile, in the order of `d.legal`, or none when the total cannot be reached (the question is not asked then). */
export function chooseEvidenceCover(d: ChooseCardsDecision): ChooseCardsAnswer {
  const need = d.minTotalManaValue;
  if (need === undefined) return { kind: 'chooseCards', objects: [] };
  const value = (id: ObjectId): number => need.values[id] ?? 0;
  const chosen: ObjectId[] = [];
  let total = 0;
  for (const card of d.legal
    .map((id, index) => ({ id, index, mv: value(id) }))
    .sort((a, b) => b.mv - a.mv || a.index - b.index)) {
    if (total >= need.amount) break;
    chosen.push(card.id);
    total += card.mv;
  }
  if (total < need.amount) return { kind: 'chooseCards', objects: [] };
  // The cheapest card that the rest do without goes back.
  for (const id of [...chosen].sort((a, b) => value(a) - value(b))) {
    if (total - value(id) >= need.amount) {
      chosen.splice(chosen.indexOf(id), 1);
      total -= value(id);
    }
  }
  return { kind: 'chooseCards', objects: d.legal.filter((id) => chosen.includes(id)) };
}
