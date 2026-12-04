/**
 * "If you tap a permanent for mana, it produces twice as much of that mana instead." (Mana Reflection; CR 106.12, 614.1a, 614.5): a replacement effect of a permanent on the
 * battlefield, `manaDouble`. Tapping a permanent for mana is activating a mana ability of it with {T} in its cost (CR 106.12), so an ability that has none (a Treasure's sacrifice) is
 * not doubled. Each effect applies once (CR 614.5), so two of them make four times as much. It is the ability of the permanent (lost with "loses all abilities") and applies to the
 * permanents its controller controls, tapped by that player (only the controller of a permanent can activate its mana abilities, CR 605.2).
 */
import type { ManaAbility } from '../ast/types';
import type { ManaColor } from '../mana/types';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** How many `manaDouble` effects apply when `tapped` is tapped for mana by `ability`: those of the permanents its controller controls, none for an ability without {T} in its cost. */
export function manaDoublings(state: GameState, tapped: GameObject, ability: ManaAbility): number {
  if (!ability.cost.some((c) => c.kind === 'tap')) return 0;
  const controller = controllerOf(state, tapped);
  let doublings = 0;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== controller) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind === 'replacement' && a.replacement.kind === 'manaDouble') doublings += 1;
    }
  }
  return doublings;
}

/** The mana of one outcome made `2 ** doublings` times as much: each mana, of the type it is, repeated (a combination {R}{G} becomes {R}{R}{G}{G}). */
export function doubledOutcome(outcome: readonly ManaColor[], doublings: number): ManaColor[] {
  const times = 2 ** doublings;
  return outcome.flatMap((m) => Array.from({ length: times }, () => m));
}
