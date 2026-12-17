/**
 * Targets that leave the cost payable (CR 601.2c, 601.2f, 602.2b, D-424, D-425): a cost reduction that reads what the spell or the ability targets ("Aura spells you cast that
 * target enchanted creature cost {3} less", "Equip abilities you activate that target enchanted creature cost {3} less") is known only once the targets are chosen, and the targets
 * are chosen before the total cost is determined. The question "may this be cast or activated at all?" assumes the most favourable target, so a player who can pay only with the
 * reduction would otherwise be able to choose a target that does not give it and then be unable to pay. One slot offers, in that case, only the targets after which the cost can
 * be paid. When the cost can be paid without any such reduction nothing is restricted: every legal target is still a choice. Only the first slot that must have such a target is
 * restricted (the same limit as the conditional flash of D-408: a spell whose second slot could meet it is offered fewer choices than the rules allow, `docs/ROADMAP.md`).
 */
import type { TargetSpec } from '../ast/types';
import type { ObjectId } from '../ids';
import { patchObject } from '../state/ops';
import type { CastingContext, ChosenTarget, GameState } from '../state/types';
import { abilityManaCost, mayIncreaseByTargets, mayReduceByTargets } from './activate-adjust';
import { costRefusal } from './activate-costs';
import {
  alternativeOfStack,
  type CastFrom,
  type CostRequest,
  canPaySpellCost,
  spellCost,
} from './cast-cost';
import { costIncreaseSources } from './cost-increase';
import { abilityReductionSources } from './derive-statics';
import { discardsByTargetManaValue, holdsCardOfManaValueOf } from './discard-cost';
import { legalTargets, type SelectContext, targetBounds } from './select';
import { flashSlotOf, type PayableOnly } from './target-choice';
import { discountReadsTargets } from './target-discount';
import { faceOf } from './target-specs';

/** The index of the slot a restriction applies to, or -1. */
export function payableSlotOf(specs: readonly TargetSpec[]): number {
  return flashSlotOf(specs);
}

/**
 * The targets of the spell being cast after which its total cost can be paid, or null when every target is as good as another: no permanent reduces the cost by what it targets, or
 * the cost can be paid whatever is targeted. Read at CR 601.2c, before the targets are chosen, with the spell on the stack (CR 601.2a).
 */
export function payableSpellTargets(
  state: GameState,
  casting: CastingContext,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
): PayableOnly {
  // D-149 (CR 601.2f): a tax by the target ("Spells your opponents cast that target this creature cost {2} more") makes the cost larger for some targets, so the cost without a target is
  // the cheapest, not the dearest: every target is looked at, whether or not that cost can be paid.
  const taxes = costIncreaseSources(state).some((s) => s.spells.targetsObject !== undefined);
  const spell = state.objects[casting.object];
  const stack = spell?.stack;
  if (spell === undefined || !stack) return null;
  if (!taxes && !discountReadsTargets(state, faceOf(state, spell))) return null;
  const first = payableSlotOf(specs);
  if (first < 0) return null;
  const request: CostRequest = {
    seat: casting.seat,
    spell,
    zone: casting.fromZone as CastFrom,
    alternative: alternativeOfStack(stack),
    kicked: stack.kicked === true,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    x: stack.x ?? 0,
  };
  // With no target chosen yet no reduction by the target applies: the cost as it stands without any.
  const payableWithout = canPaySpellCost(state, casting.seat, spell, spellCost(state, request));
  if (!taxes && payableWithout) return null;
  const payableWith = (target: ChosenTarget): boolean => {
    const aimed = patchObject(state, casting.object, {
      stack: { ...stack, chosenTargets: [target] },
    });
    const withTarget = aimed.objects[casting.object];
    return (
      withTarget !== undefined &&
      canPaySpellCost(
        aimed,
        casting.seat,
        withTarget,
        spellCost(aimed, { ...request, spell: withTarget }),
      )
    );
  };
  // The discount may come from a later slot ("target creature you control ... target attacking creature"): the first one that must have a target and has one that can be paid for.
  for (const [slot, spec] of specs.entries()) {
    if (targetBounds(spec).min < 1) continue;
    const objects = legalTargets(state, spec, ctx).flatMap((t) =>
      t.kind === 'object' && payableWith(t) ? [t.id] : [],
    );
    if (objects.length > 0) return { objects, players: payableWithout, slot };
  }
  return { objects: [], players: payableWithout, slot: first };
}

/**
 * The targets of the Equip ability being activated after which its cost can be paid (see `payableSpellTargets`), or null when every target is as good as another. `before` is the
 * state before the ability went on the stack, as the cost is checked there.
 */
export function payableEquipTargets(
  before: GameState,
  casting: CastingContext,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
): PayableOnly {
  const activation = casting.activation;
  // D-425 (Equip reductions) and Kopala, Warden of Waves (CR 601.2f, 602.2b: an opponent's increase by what the ability targets).
  const increased = activation !== null && mayIncreaseByTargets(before, casting.seat);
  if (
    activation === null ||
    (!increased && !mayReduceByTargets(before, casting.seat, activation.ability))
  ) {
    return null;
  }
  if (
    !increased &&
    activation.ability.costReducedByTargetPower !== true &&
    abilityReductionSources(before).length === 0
  ) {
    return null;
  }
  const slot = payableSlotOf(specs);
  const spec = specs[slot];
  const source = before.objects[activation.source];
  if (spec === undefined || source === undefined) return null;
  const ability = activation.ability;
  // CR 601.2f, 602.2b: the mana of the total cost with these targets, X in it (`abilityManaCost`).
  const manaFor = (targets: readonly ObjectId[]) => (x: number) =>
    abilityManaCost(before, casting.seat, source, ability, x, targets);
  const payableWithout =
    costRefusal(before, casting.seat, source, ability.cost, activation.x, false, manaFor([])) ===
    null;
  if (payableWithout && !increased) return null;
  const ids: ObjectId[] = [];
  for (const target of legalTargets(before, spec, ctx)) {
    if (target.kind !== 'object') continue;
    if (
      costRefusal(
        before,
        casting.seat,
        source,
        ability.cost,
        activation.x,
        false,
        manaFor([target.id]),
      ) === null
    ) {
      ids.push(target.id);
    }
  }
  return { objects: ids, players: payableWithout };
}

/**
 * Kozilek, the Great Distortion (CR 202.3, 602.2b): the targets of the first slot of the ability being activated after which its cost can be paid when the cost discards a card with the
 * mana value of the spell targeted: only the spells the hand holds a card of the same mana value for, or null when the cost has no such discard.
 */
export function discardMatchedTargets(
  state: GameState,
  casting: CastingContext,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
): PayableOnly {
  const activation = casting.activation;
  if (activation === null || !discardsByTargetManaValue(activation.ability.cost)) return null;
  const spec = specs[payableSlotOf(specs)];
  if (spec === undefined) return null;
  const ids: ObjectId[] = [];
  for (const target of legalTargets(state, spec, ctx)) {
    if (target.kind === 'object' && holdsCardOfManaValueOf(state, casting.seat, target.id)) {
      ids.push(target.id);
    }
  }
  return { objects: ids, players: false };
}
