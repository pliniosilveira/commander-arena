/**
 * Spells that cost more because of what they target (CR 601.2f, 601.2c, 604.2, 113.6, D-149): "Spells your opponents cast that target this creature cost {2} more to cast." The
 * `costIncrease` static abilities are read from the derived abilities of the permanents on the battlefield (CR 604.1, 613.1f), so one a `grantAbility` gives counts and one a permanent
 * lost does not; every instance applies. The spell is on the stack, its targets chosen before the total cost is determined (CR 601.2c), so a spell with no target chosen yet is taxed
 * by none: the question "may this be cast at all?" asks the cheapest cost, and `rules/target-discount.ts` looks at the cost with each of its legal targets.
 */
import type { ObjectFilter } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { hasCostIncreaseSources } from './derive-statics';
import { matchesFilter, type SelectContext } from './select';
import { staticConditionHolds } from './static-conditions';

/** A `costIncrease` static ability of a permanent on the battlefield, as the permanent has it after the layers. */
export interface CostIncreaseSource {
  readonly object: GameObject;
  readonly spells: ObjectFilter;
  readonly amount: number;
  /** Terror of the Peaks (CR 119.4): the amount is life, not generic mana. */
  readonly life?: true;
  /** "During your turn, spells your opponents cast cost {1} more" (Tithe Taker): only while it is the turn of the controller of the permanent. */
  readonly duringYourTurn?: true;
  /** "Except during its controller's turn" (Defense Grid): not on the turn of the player who casts the spell. */
  readonly exceptOnCastersTurn?: true;
}

/** The `costIncrease` abilities of the permanents on the battlefield, one entry for each instance. */
export function costIncreaseSources(state: GameState): readonly CostIncreaseSource[] {
  if (!hasCostIncreaseSources(state)) return [];
  const out: CostIncreaseSource[] = [];
  for (const id of state.battlefield) {
    const object = state.objects[id];
    if (object === undefined) continue;
    for (const a of derive(state, object).abilities) {
      // CR 604.2, 607.2d (Monastery Siege): an ability with a condition ("as long as you chose Dragons") taxes only while it holds.
      if (
        a.kind === 'static' &&
        a.static.kind === 'costIncrease' &&
        (a.condition === undefined || staticConditionHolds(state, a.condition, object))
      ) {
        out.push({
          object,
          spells: a.static.spells,
          amount: a.static.amount,
          ...(a.static.life === true ? { life: true as const } : {}),
          ...(a.static.duringYourTurn === true ? { duringYourTurn: true as const } : {}),
          ...(a.static.exceptOnCastersTurn === true ? { exceptOnCastersTurn: true as const } : {}),
        });
      }
    }
  }
  return out;
}

/** The generic mana and the life added to the cost of `spell`, as `caster` casts it, by the permanents on the battlefield. `excluded` is a card that has not left its zone yet. */
export function costIncreaseFor(
  state: GameState,
  spell: GameObject,
  base: Partial<SelectContext>,
  caster: SeatId,
): { readonly mana: number; readonly life: number } {
  let mana = 0;
  let life = 0;
  for (const source of costIncreaseSources(state)) {
    // CR 601.2f, 604.2 (Tithe Taker): "During your turn": the turn of the controller of the permanent with the tax.
    if (
      source.duringYourTurn === true &&
      state.turn.activeSeat !== controllerOf(state, source.object)
    ) {
      continue;
    }
    // CR 601.2f (Defense Grid): "except during its controller's turn": the controller of a spell is the player casting it (CR 601.2a).
    if (source.exceptOnCastersTurn === true && state.turn.activeSeat === caster) continue;
    const ctx: SelectContext = {
      controller: controllerOf(state, source.object),
      source: source.object.id,
      ...base,
    };
    if (matchesFilter(state, spell, { ...source.spells, zone: 'stack' }, ctx)) {
      if (source.life === true) life += source.amount;
      else mana += source.amount;
    }
  }
  return { mana, life };
}
