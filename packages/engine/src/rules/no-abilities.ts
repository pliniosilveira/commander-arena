/**
 * "With no abilities" (`ObjectFilter.noAbilities`; Ruxa, Patient Professor; CR 113.12, 613.1f): an object has none when it has no rules text at all. The abilities it has now are
 * the list `derive` gives (printed and given, after "loses all abilities"), but a creature card can also carry text that works only in another zone (cycling, flashback, madness, a
 * cost to cast it), which is no entry of that list and still counts as an ability of the card. A permanent that lost its abilities (CR 613.1f) lost that text too.
 */

import type { Ability } from '../ast/types';
import { definitionOf } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { isFaceDown } from './face-down';
import { printedFaceOf } from './layouts';
import { hasLostAbilities } from './lost-abilities';

/** Whether the card behind `obj` prints text that works in a zone other than the battlefield: an alternative or additional cost, or the text of a spell. */
function printsOtherZoneText(state: GameState, obj: GameObject): boolean {
  if (obj.card === null) return false;
  const face = printedFaceOf(definitionOf(state, obj.card), obj);
  if (face === null) return false;
  return (
    (face.alternativeCosts?.length ?? 0) > 0 ||
    (face.additionalCosts?.length ?? 0) > 0 ||
    (face.additionalCostChoice?.length ?? 0) > 0 ||
    face.spell !== null
  );
}

/**
 * Whether an object whose abilities are `abilities` has no mana ability (`ObjectFilter.noManaAbilities`; CR 605.1a, 605.1b): none of kind `mana`, and no triggered ability that triggers
 * as a permanent is tapped for mana (`tappedForMana`: `validateCard` allows no such trigger that is not a triggered mana ability). An ability the permanent lost (CR 613.1f) is not in the
 * list `derive` gives, so it counts as none.
 */
export function hasNoManaAbilities(abilities: readonly Ability[]): boolean {
  return !abilities.some(
    (a) => a.kind === 'mana' || (a.kind === 'triggered' && a.trigger.kind === 'tappedForMana'),
  );
}

/**
 * Whether an activated ability among `abilities`, a mana ability included, has the tap symbol in its cost (`ObjectFilter.hasTapAbility`; CR 602.1a, 605.1a). A cost that taps other
 * permanents is of another kind and does not count.
 */
export function hasTapAbility(abilities: readonly Ability[]): boolean {
  return abilities.some(
    (a) => (a.kind === 'activated' || a.kind === 'mana') && a.cost.some((c) => c.kind === 'tap'),
  );
}

/**
 * Whether `obj` has no abilities, given the abilities `derive` computes for it (`abilities`: after layer 6 for a permanent, as printed for a card elsewhere). A face-down permanent and a
 * token with no text have none; neither does a permanent whose abilities were taken away.
 */
export function hasNoAbilities(
  state: GameState,
  obj: GameObject,
  abilities: readonly Ability[],
): boolean {
  if (abilities.length > 0) return false;
  if (obj.zone === 'battlefield' && (isFaceDown(obj) || hasLostAbilities(state, obj.id)))
    return true;
  return !printsOtherZoneText(state, obj);
}
