/**
 * "As this creature enters or is turned face up, you may choose another creature on the battlefield. If you do, until this creature is turned face down, it becomes a copy of that
 * creature, except it has ..." (Vesuvan Shapeshifter; CR 708.11, 707.9, 707.9a, 708.8, 702.37e): the `entersAsCopy` replacement with `orTurnedFaceUp`, applied while the permanent is
 * turned face up. A face-down permanent has no abilities (CR 708.2), so the rule is read from the copiable values of the permanent once it is face up (the card's own, or those a copy effect
 * gave it: a Clone that copied Vesuvan Shapeshifter has the ability too, CR 707.9a). Whether the permanent is turned face up by the special action (`rules/face-down-actions.ts`) or by an
 * effect (`rules/turn-face-up.ts`, the `turnUpCopy` instruction), its controller may choose a creature the rule's filter matches and it becomes a copy of it as it turns: nothing enters, so
 * the enters abilities of the copy do not trigger (CR 708.8), and the `turnedFaceUp` event comes out after the copy, so the "when this creature is turned face up" abilities it copied are the
 * ones that trigger.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { entersCopyOf } from './enters';
import { becomeCopyAsItEnters, type CopyRule, copyCandidates } from './enters-copy';
import { done, type StepOutcome } from './step-outcome';
import { turnUpAttachFilter } from './turn-up-attach';
import { markTurnedUp, putTurnedUpCounters } from './turn-up-counters';

type TurnUpCopyInstruction = Extract<Instruction, { kind: 'turnUpCopy' }>;

/** The `entersAsCopy` rule with `orTurnedFaceUp` that the (face-up) permanent `object` has, or null. */
export function turnUpCopyRule(state: GameState, object: ObjectId): CopyRule | null {
  const obj = state.objects[object];
  if (obj === undefined || obj.zone !== 'battlefield' || obj.card === null) return null;
  const rule = entersCopyOf(copiableValues(state, obj).abilities);
  return rule !== null && rule.orTurnedFaceUp === true ? rule : null;
}

/** The permanents the permanent `object`, which has just been turned face up, may become a copy of ("another creature"), in battlefield order; empty when it has no such ability. */
export function turnUpCopyChoices(state: GameState, object: ObjectId): ObjectId[] {
  const rule = turnUpCopyRule(state, object);
  const obj = state.objects[object];
  if (rule === null || obj === undefined) return [];
  return copyCandidates(state, controllerOf(state, obj), rule, object).filter(
    (id) => id !== object,
  );
}

/** The permanent becomes a copy of the one its controller chose (CR 708.11, 707.9); nothing happens when none was chosen. */
export function applyTurnUpCopy(
  state: GameState,
  object: ObjectId,
  chosen: ObjectId | undefined,
): { state: GameState; events: GameEvent[] } {
  const rule = turnUpCopyRule(state, object);
  const obj = state.objects[object];
  if (rule === null || obj === undefined || chosen === undefined) return { state, events: [] };
  const became = becomeCopyAsItEnters(
    state,
    object,
    rule,
    chosen,
    controllerOf(state, obj),
    false,
    true,
  );
  return { state: became.state, events: became.events };
}

/**
 * What an effect that turns `object` face up does once it is up and has chosen what to copy: the `turnedFaceUp` event (cost paid: none), the counters put on it as it turns
 * (CR 701.40b, 708.8), and the `turnUpAttach` instruction of an Aura (CR 303.4f). All of it reads the permanent as it is now, after the copy.
 */
export function afterEffectTurnUp(
  state: GameState,
  object: ObjectId,
): { state: GameState; events: GameEvent[]; later: Instruction[] } {
  const obj = state.objects[object];
  if (obj === undefined || obj.card === null) return { state, events: [], later: [] };
  const seat = controllerOf(state, obj);
  const events: GameEvent[] = [{ kind: 'turnedFaceUp', seat, object, card: obj.card, cost: [] }];
  // CR 701.40b, 708.8 (Hooded Hydra): "As ~ is turned face up, put five +1/+1 counters on it."
  let next = markTurnedUp(state, object);
  const asUp = putTurnedUpCounters(next, object, seat);
  next = asUp.state;
  events.push(...asUp.events);
  // CR 702.37e, 303.4f (Gift of Doom): "As this Aura is turned face up, you may attach it to a creature": asked once it is up, before anything else of the effect.
  const attachTo = turnUpAttachFilter(next, object);
  const later: Instruction[] =
    attachTo === null ? [] : [{ kind: 'turnUpAttach', object, filter: attachTo, chosen: null }];
  return { state: next, events, later };
}

/**
 * The `turnUpCopy` instruction of an effect that turned the permanent face up (CR 608.2d): its controller chooses a creature to copy, or none (a `choosePermanent` of purpose
 * `turnUpCopy`, `min` 0); with nothing to choose it stays as it is. Then the rest of the turning up (`afterEffectTurnUp`). A permanent that has left the battlefield since is left alone.
 */
export function runTurnUpCopy(
  state: GameState,
  res: ResolutionContext,
  instruction: TurnUpCopyInstruction,
): StepOutcome {
  const permanent = state.objects[instruction.object];
  if (permanent === undefined || permanent.zone !== 'battlefield') return done(state);
  const seat: SeatId = controllerOf(state, permanent);
  if (instruction.chosen === null) {
    const legal = turnUpCopyChoices(state, instruction.object);
    if (legal.length > 0) {
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'choosePermanent',
          seat,
          source: res.object,
          subject: instruction.object,
          purpose: 'turnUpCopy',
          min: 0,
          max: 1,
          legal,
        },
      };
    }
  }
  const copied = applyTurnUpCopy(state, instruction.object, instruction.chosen?.[0]);
  const events: GameEvent[] =
    instruction.chosen === null || instruction.chosen.length === 0
      ? []
      : [
          {
            kind: 'permanentsChosen',
            seat,
            source: res.object,
            objects: instruction.chosen,
            purpose: 'effect',
            automatic: false,
            subject: instruction.object,
          },
          ...copied.events,
        ];
  const after = afterEffectTurnUp(copied.state, instruction.object);
  return done(after.state, [...events, ...after.events], after.later);
}
