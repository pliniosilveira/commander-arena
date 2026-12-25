/**
 * Targets that leave the cost payable (CR 601.2c, 601.2f, 601.2h, 602.2b, D-424, D-425, D-149): a discount or a tax that reads what the spell or the ability targets ("Aura spells you
 * cast that target enchanted creature cost {3} less", "Equip abilities you activate that target enchanted creature cost {3} less") is known only once the targets are chosen, and the
 * targets are chosen before the total cost is determined. A player who can pay only for some choices of targets is offered those and no other. When every choice can be paid for
 * nothing is restricted.
 */
import type { TargetSpec } from '../ast/types';
import type { ObjectId } from '../ids';
import type { TargetChoiceSpec, TargetsDecision } from '../state/decisions';
import { patchObject } from '../state/ops';
import type { CastingContext, GameState } from '../state/types';
import {
  alternativeOfStack,
  type CastFrom,
  type CostRequest,
  canPaySpellCost,
  spellCost,
  splicedRequest,
} from './cast-cost';
import { discardsByTargetManaValue, holdsCardOfManaValueOf } from './discard-cost';
import { legalTargets, type SelectContext } from './select';
import { firstMandatorySlot, type PayableOnly } from './target-choice';
import { affordableSlots } from './target-classes';
import { flashAdjuster, flashAllowed, spellAdjusters } from './target-discount';
import { faceOf } from './target-specs';

/**
 * The slots of the target question of the spell being cast, narrowed to the targets its total cost can be paid with, and which of those go together when that is not all of it
 * (`TargetsDecision.affordable`). Read at CR 601.2c, before the targets are chosen, with the spell on the stack (CR 601.2a). When no discount and no tax reads the targets the slots
 * are left as they are.
 */
export function affordableChoices(
  state: GameState,
  casting: CastingContext,
  specs: readonly TargetChoiceSpec[],
): Pick<TargetsDecision, 'specs' | 'affordable'> {
  const spell = state.objects[casting.object];
  const stack = spell?.stack;
  if (spell === undefined || !stack) return { specs };
  const request: CostRequest = {
    seat: casting.seat,
    spell,
    zone: casting.fromZone as CastFrom,
    alternative: alternativeOfStack(stack),
    kicked: stack.kicked === true,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    x: stack.x ?? 0,
  };
  const { seat, flashIf } = casting;
  const adjusters = [
    ...spellAdjusters(state, seat, spell, faceOf(state, spell), undefined, request.zone),
    ...(flashIf === undefined ? [] : [flashAdjuster(state, seat, spell, flashIf)]),
  ];
  return affordableSlots(specs, adjusters, (chosenTargets) => {
    if (!flashAllowed(state, seat, spell, flashIf, chosenTargets)) return false;
    const aimed = patchObject(state, casting.object, { stack: { ...stack, chosenTargets } });
    const withTargets = aimed.objects[casting.object];
    return (
      withTargets !== undefined &&
      canPaySpellCost(
        aimed,
        casting.seat,
        withTargets,
        spellCost(aimed, { ...request, spell: withTargets }),
      )
    );
  });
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
  const spec = specs[firstMandatorySlot(specs)];
  if (spec === undefined) return null;
  const ids: ObjectId[] = [];
  for (const target of legalTargets(state, spec, ctx)) {
    if (target.kind === 'object' && holdsCardOfManaValueOf(state, casting.seat, target.id)) {
      ids.push(target.id);
    }
  }
  return { objects: ids, players: false };
}
