/**
 * Choosing new targets for spells and abilities on the stack (CR 115.7, 115.7d, 115.7e, 115.7f): the instruction `chooseNewTargets`, one for each spell or ability that the
 * effect "you may choose new targets for any number of other spells and/or abilities" (Boltbender) concerns.
 *
 * The controller of the resolving ability (or, with `seat`, the controller of the spell, Sudden Substitution) is asked a `targets` decision (`forCopy` with `subject`, the same question as the new targets of a copy, CR 707.10c) whose slots list the
 * legal targets of each slot of the spell or ability, as it could have chosen them as it is now (for its own controller, hexproof and shroud counted), and the targets it has now. An
 * answer is any set within the slots' bounds in which each target is legal or is the one it has: the player may leave any number of targets unchanged, even illegal ones, and
 * the new ones must be legal (CR 115.7d); only the final set is evaluated (CR 115.7e); what the spell or ability divides stays divided (CR 115.7f). Answering with the targets it
 * has is declining to change. Nothing is asked when there is only one answer (nothing to change a target to). (The answer is `rules/copy-spell-answer.ts`: it goes on with the
 * resolution, which this file cannot import.)
 */
import type { TargetsDecision } from '../state/decisions';
import { getSeat } from '../state/ops';
import type { GameObject, GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { newTargetSlots, waysToFill } from './copy-spell';
import { done, type StepOutcome } from './step-outcome';

export type ChooseNewTargetsInstruction = Extract<Instruction, { kind: 'chooseNewTargets' }>;

/** The question of new targets for `obj`; null when it has no slot or only one answer (CR 115.7d). */
function retargetDecision(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseNewTargetsInstruction,
  obj: GameObject,
): Omit<TargetsDecision, 'id'> | null {
  const stack = obj.stack;
  if (obj.zone !== 'stack' || stack === null) return null;
  const slots = newTargetSlots(state, obj, {
    controller: controllerOf(state, obj),
    source: stack.source ?? obj.id,
    stackObject: obj.id,
    ...(stack.triggerPlayer === undefined ? {} : { triggerPlayer: stack.triggerPlayer }),
    ...(stack.triggerDamage === undefined ? {} : { triggerDamage: stack.triggerDamage }),
  });
  if (slots === null) return null;
  if (slots.reduce((n, s) => n * waysToFill(s.legal.length, s.min, s.max), 1) <= 1) return null;
  return {
    kind: 'targets',
    seat: ins.seat ?? res.controller,
    source: res.object,
    specs: slots,
    forCopy: true,
    subject: obj.id,
    current: stack.chosenTargets,
  };
}

/** Runs the instruction: the question to the controller of the effect, or nothing when the object has left the stack or has nothing to change (CR 608.2b). */
export function runChooseNewTargets(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseNewTargetsInstruction,
): StepOutcome {
  const obj = state.objects[ins.object];
  // Sudden Substitution ruling: the player who gained the spell left the game as they were asked (CR 800.4a): the effect that gave them the spell ended, so nobody chooses.
  if (ins.seat !== undefined && getSeat(state, ins.seat).hasLost) return done(state);
  const decision = obj === undefined ? null : retargetDecision(state, res, ins, obj);
  if (decision === null) return done(state);
  return { state, events: [], front: [], needs: decision };
}
