/**
 * Illusionary Mask: "a creature card in your hand whose mana cost could be paid by some amount of, or all of, the mana you spent on {X}" (CR 601.2g, 118.3, 107.3a).
 * The mana spent to activate the ability (`StackData.manaSpent.units`, kept for an ability with an {X}) is read as a mana pool the planner pays the card's printed mana cost
 * from: its colors, its snow mana, its hybrid and Phyrexian symbols (the latter only with mana, never life) as for any payment, an {X} of the card being 0 (CR 107.3b). At most
 * X of the units may be used: what an effect made the ability cost besides {X} was spent on that, not on {X}.
 */
import type { ObjectId } from '../ids';
import { parseManaCost } from '../mana/cost';
import { planPayment } from '../mana/payment';
import { definitionOf } from '../state/ops';
import type { GameState, ResolutionContext } from '../state/types';

export function payableWithSpent(state: GameState, res: ResolutionContext, id: ObjectId): boolean {
  const ability = state.objects[res.object]?.stack;
  const card = state.objects[id]?.card;
  if (card === null || card === undefined || ability === undefined || ability === null)
    return false;
  const face = definitionOf(state, card).faces[0];
  if (face === undefined || face.manaCost === null) return false;
  const units = ability.manaSpent?.units ?? [];
  const plan = planPayment({
    cost: parseManaCost(face.manaCost),
    x: 0,
    pool: units.map((u) => ({
      color: u.color,
      snow: u.snow,
      source: id,
      restriction: null,
    })),
    sources: [],
    lifeAvailable: 0,
    spell: { types: face.types, subtypes: face.subtypes },
  });
  return plan !== null && plan.fromPool.length <= (ability.x ?? 0);
}
