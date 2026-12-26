/**
 * Activated abilities whose cost depends on their targets (CR 601.2c, 601.2f, 601.2h, 602.2b, D-425): "Equip abilities you activate that target enchanted creature cost {3} less", "This
 * ability costs {2} less to activate if it targets two creatures you control" (Wayta), "Abilities your opponents activate that target a Merfolk you control cost {2} more" (Kopala). The
 * targets are chosen before the total cost is determined, so what may be activated, the modes, X and the targets are offered only as far as the cost with them can be paid.
 */
import type { TargetSpec } from '../ast/types';
import type { SeatId } from '../ids';
import type { TargetChoiceSpec, TargetsDecision } from '../state/decisions';
import type {
  ActivatedAbility,
  CastingContext,
  ChosenTarget,
  GameObject,
  GameState,
} from '../state/types';
import { abilityAdjusters, abilityManaCost } from './activate-adjust';
import { costRefusal } from './activate-costs';
import { derive } from './derive';
import { manaValueOfCost } from './mana-value';
import { chosenModeSpecs, legalModeSets, modalOfAbility, specModes } from './modes';
import { legalTargets } from './select';
import { openSlots } from './target-choice';
import { affordableSlots, someTargetsPayable } from './target-classes';
import { payableXs } from './target-discount';

/** An activation looked at before its targets are chosen: the state before the ability went on the stack, its source there and the ability with its amounts worked out. */
export interface ActivationCheck {
  readonly state: GameState;
  readonly seat: SeatId;
  readonly source: GameObject;
  readonly ability: ActivatedAbility;
}

/** Why the whole cost cannot be paid with these targets, or null when it can (CR 118.3, 602.2b). */
function refusalWith(
  { state, seat, source, ability }: ActivationCheck,
  targets: readonly ChosenTarget[],
  x: number | undefined,
  openFilter = false,
): string | null {
  const ids = targets.flatMap((t) => (t.kind === 'object' ? [t.id] : []));
  return costRefusal(state, seat, source, ability.cost, x, openFilter, (n) =>
    abilityManaCost(state, seat, source, ability, n, ids),
  );
}

/**
 * Why no legal choice of modes and targets leaves a cost the player can pay, or null when one does. `x` is the X announced, left out while it is open; `modes` the modes chosen, left out
 * while they are not.
 */
export function activationCostRefusal(
  check: ActivationCheck,
  x: number | undefined,
  modes?: readonly number[],
  openFilter = false,
): string | null {
  const { state, seat, source, ability } = check;
  // CR 107.3a, 202.3, 602.2b (Deepfire Elemental): "destroy target ... with mana value X": the ability is offered only when some X leaves a target and a cost that can be paid.
  if (x === undefined && readsManaValueX(ability.targets ?? [])) {
    return manaValueXValues(check, ability.targets ?? [], openFilter).length === 0
      ? 'no X leaves a legal target and a cost you can pay'
      : null;
  }
  // CR 107.3a, 208.1, 602.2b (Aryel): "with power X or less": offered only when some payable X leaves a target.
  if (x === undefined && readsPowerAtMostX(ability.targets ?? [])) {
    return powerAtMostXValues(check, ability.targets ?? [], openFilter).length === 0
      ? 'no X leaves a legal target and a cost you can pay'
      : null;
  }
  const adjusters = abilityAdjusters(state, seat, source, ability);
  if (adjusters.length === 0) return refusalWith(check, [], x, openFilter);
  const ctx = { controller: seat, source: source.id, xUnannounced: true as const };
  const modal = modalOfAbility(ability);
  const choices =
    modal === null
      ? [{ specs: ability.targets ?? [], modeOf: undefined }]
      : (modes === undefined ? legalModeSets(state, modal, ctx) : [modes]).map((set) => ({
          specs: chosenModeSpecs(modal, set).map((e) => e.spec),
          modeOf: specModes(modal, set),
        }));
  // "X target creatures" with X still open: each X is looked at with the targets it can have.
  if (x === undefined && modal === null) {
    const xs = payableActivationX(check, ability.targets ?? [], openFilter);
    if (xs !== null) {
      return xs.next().done === true ? 'no X leaves targets and a cost you can pay' : null;
    }
  }
  let refusal: string | null = null;
  const canPay = (targets: readonly ChosenTarget[]): boolean => {
    const stuck = refusalWith(check, targets, x, openFilter);
    refusal ??= stuck;
    return stuck === null;
  };
  const payable = choices.some(({ specs, modeOf }) => {
    // CR 601.2c (Mogg Assassin): the target another player chooses is not the activator's to look for.
    const own = specs.filter(
      (s) => s.chosenByControllerOf === undefined && s.chosenByOpponentControlling !== true,
    );
    return someTargetsPayable(openSlots(state, own, ctx, x, modeOf), adjusters, canPay);
  });
  return payable ? null : (refusal ?? 'none of its targets leaves a cost you can pay');
}

/** Whether a slot reads the mana value X announced for the ability (`ObjectFilter.manaValueX`). */
function readsManaValueX(specs: readonly TargetSpec[]): boolean {
  return specs.some((spec) => spec.what.kind === 'object' && spec.what.filter.manaValueX === true);
}

/** Whether a slot reads the X announced as the most power its target may have (`ObjectFilter.powerAtMostX`). */
function readsPowerAtMostX(specs: readonly TargetSpec[]): boolean {
  return specs.some(
    (spec) => spec.what.kind === 'object' && spec.what.filter.powerAtMostX === true,
  );
}

/** The values of X, smallest first, that leave each slot a legal target and a cost the player can pay. A cost that can't be paid for one X can't be for a larger one. */
function powerAtMostXValues(
  check: ActivationCheck,
  specs: readonly TargetSpec[],
  openFilter: boolean,
): number[] {
  const { state, seat, source, ability } = check;
  const ctx = { controller: seat, source: source.id };
  const found: number[] = [];
  for (let x = ability.xNotZero === true ? 1 : 0; x <= MAX_POWER_X; x += 1) {
    if (activationCostRefusal(check, x, undefined, openFilter) !== null) break;
    if (specs.every((spec) => legalTargets(state, spec, { ...ctx, x }).length >= 1)) found.push(x);
  }
  return found;
}

/** A bound on the search above, for a cost that X does not change. */
const MAX_POWER_X = 1000;

/** The values of X, smallest first, that leave each slot a legal target and a cost the player can pay. Only the mana values of possible targets can be one. */
function manaValueXValues(
  check: ActivationCheck,
  specs: readonly TargetSpec[],
  openFilter: boolean,
): number[] {
  const { state, seat, source, ability } = check;
  const ctx = { controller: seat, source: source.id };
  const least = ability.xNotZero === true ? 1 : 0;
  const found = new Set<number>();
  for (const spec of specs) {
    if (spec.what.kind !== 'object' || spec.what.filter.manaValueX !== true) continue;
    for (const target of legalTargets(state, spec, { ...ctx, xUnannounced: true })) {
      if (target.kind !== 'object') continue;
      const object = state.objects[target.id];
      if (object === undefined) continue;
      found.add(manaValueOfCost(derive(state, object).manaCost, object));
    }
  }
  return [...found]
    .filter((x) => x >= least)
    .sort((a, b) => a - b)
    .filter(
      (x) =>
        specs.every((spec) => legalTargets(state, spec, { ...ctx, x }).length >= 1) &&
        activationCostRefusal(check, x, undefined, openFilter) === null,
    );
}

/** The values of X the player can announce for "X target creatures" when the cost reads the targets (`payableXs`), or null when the largest one says it all. */
export function payableActivationX(
  check: ActivationCheck,
  specs: readonly TargetSpec[],
  openFilter = false,
): IterableIterator<number> | null {
  const { state, seat, source, ability } = check;
  if (readsManaValueX(specs)) return manaValueXValues(check, specs, openFilter).values();
  if (readsPowerAtMostX(specs)) return powerAtMostXValues(check, specs, openFilter).values();
  const ctx = { controller: seat, source: source.id };
  const reads = abilityAdjusters(state, seat, source, ability).length > 0;
  const least = ability.xNotZero === true ? 1 : 0;
  return payableXs(
    state,
    specs,
    ctx,
    reads,
    least,
    (x) => activationCostRefusal(check, x, undefined, openFilter) === null,
  );
}

/** The slots of the target question of the ability being activated, narrowed to what its cost can be paid with (`affordableSlots`). */
export function affordableActivationSlots(
  casting: CastingContext,
  specs: readonly TargetChoiceSpec[],
): Pick<TargetsDecision, 'specs' | 'affordable'> {
  const { activation, snapshot: state, seat } = casting;
  const source = activation === null ? undefined : state.objects[activation.source];
  if (activation === null || source === undefined) return { specs };
  const check = { state, seat, source, ability: activation.ability };
  const adjusters = abilityAdjusters(state, seat, source, activation.ability);
  return affordableSlots(
    specs,
    adjusters,
    (targets) => refusalWith(check, targets, activation.x) === null,
  );
}
