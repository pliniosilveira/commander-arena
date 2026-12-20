/**
 * Static abilities that change how loyalty works (CR 606, 704.5i): "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate" (`loyaltyCostIncrease`, Carth the Lion) and
 * "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty" (`zeroLoyaltyKept`, Sanctum Lurker). Each is read from the abilities a permanent on the battlefield has
 * after the layers, so a permanent that lost all its abilities applies none (CR 613.1f). The cost increase is worked out where an activation's cost is (`activate-adjust.ts`, `workedOutAbility`);
 * the state-based action asks here before it puts a planeswalker with 0 loyalty into the graveyard (`sba.ts`).
 */
import type { StaticEffect } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';

/** The static abilities of `kind` of the permanents on the battlefield, after the layers, each with the permanent that has it. */
function staticsInPlay<K extends 'loyaltyCostIncrease' | 'zeroLoyaltyKept'>(
  state: GameState,
  kind: K,
): readonly { readonly holder: GameObject; readonly effect: Extract<StaticEffect, { kind: K }> }[] {
  const found: { holder: GameObject; effect: Extract<StaticEffect, { kind: K }> }[] = [];
  for (const id of state.battlefield) {
    const holder = state.objects[id];
    if (holder === undefined || !mayHaveStatic(state, holder, kind)) continue;
    for (const a of derive(state, holder).abilities) {
      if (a.kind === 'static' && a.static.kind === kind) {
        found.push({ holder, effect: a.static as Extract<StaticEffect, { kind: K }> });
      }
    }
  }
  return found;
}

/**
 * CR 606.4, 606.5, 601.2f (Carth the Lion): the additional [+N] the `loyaltyCostIncrease` abilities add to a loyalty ability of `walker` that `seat` activates: the sum over the permanents `seat`
 * controls that have one (every instance applies), 0 when `walker` is not a planeswalker as the layers leave it ("Planeswalkers' loyalty abilities").
 */
export function loyaltyCostIncreaseFor(state: GameState, seat: SeatId, walker: GameObject): number {
  let increase = 0;
  for (const { holder, effect } of staticsInPlay(state, 'loyaltyCostIncrease')) {
    if (controllerOf(state, holder) === seat) increase += effect.amount;
  }
  if (increase === 0 || !derive(state, walker).types.includes('planeswalker')) return 0;
  return increase;
}

/** CR 704.5i, 101.2 (Sanctum Lurker): whether a `zeroLoyaltyKept` of some permanent keeps `walker` on the battlefield with 0 loyalty. */
export function keepsZeroLoyalty(state: GameState, walker: GameObject): boolean {
  for (const { holder, effect } of staticsInPlay(state, 'zeroLoyaltyKept')) {
    const controller = controllerOf(state, holder);
    if (matchesFilter(state, walker, effect.planeswalkers, { controller, source: holder.id })) {
      return true;
    }
  }
  return false;
}
