/**
 * "Harness ~" for CasualAgent (CR 701.64a): the ability that switches on the ∞ ability of the permanent, paid with a creature.
 */
import type { ActivatedAbility, GameView, ObjectView } from '@commander-arena/engine';
import { effectiveCost, isCreature } from './casual-view';

/**
 * Whether the agent harnesses `obj` now: in a main phase, when it is not harnessed yet and its graveyard holds a creature card worth more than the cheapest creature it would give up
 * (a token is worth nothing). Harnessing again would do nothing but pay the cost.
 */
export function wantsHarness(view: GameView, obj: ObjectView, ability: ActivatedAbility): boolean {
  if (ability.effect.kind !== 'harness' || obj.harnessed === true) return false;
  if (view.phase !== 'precombatMain' && view.phase !== 'postcombatMain') return false;
  const mine = view.battlefield.filter((o) => o.controller === view.viewer && isCreature(o));
  const given = Math.min(...mine.map((o) => (o.isToken ? 0 : effectiveCost(o))));
  return (view.seats[view.viewer]?.graveyard ?? []).some(
    (card) => isCreature(card) && effectiveCost(card) > given,
  );
}
