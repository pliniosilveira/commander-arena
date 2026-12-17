/**
 * "As this Aura is turned face up, you may attach it to a creature." (Gift of Doom; CR 702.37e, 708.8, 303.4f, 701.3; the CR text was not available to check the numbers): the
 * `asTurnedFaceUpAttach` replacement of the card's face-up side. A face-down permanent has no abilities (CR 708.2), so it is read from the card behind the object. Whether the Aura is
 * turned face up by the special action (`rules/face-down-actions.ts`) or by an effect (`rules/turn-face-up.ts`, the `turnUpAttach` instruction), its controller may choose a permanent the
 * ability's filter matches that it could be attached to, and it becomes attached to it as it turns: nothing targets (hexproof and shroud do not matter), the enchant ability and protection
 * decide what is legal (`canAttach`), and nobody acts in between. With no such permanent, or when the controller declines, it stays unattached and the state-based action puts it
 * into its owner's graveyard (CR 704.5m).
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { attachObject, canAttach } from './attach';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';

type TurnUpAttachInstruction = Extract<Instruction, { kind: 'turnUpAttach' }>;

/** The filter of the permanent `object` may attach it to as it is turned face up (an ability of its copiable values now, CR 708.8, 708.11), or null when it has no such ability. */
export function turnUpAttachFilter(state: GameState, object: ObjectId): ObjectFilter | null {
  const obj = state.objects[object];
  if (obj === undefined || obj.card === null) return null;
  for (const ability of copiableValues(state, obj).abilities) {
    if (ability.kind === 'replacement' && ability.replacement.kind === 'asTurnedFaceUpAttach') {
      return ability.replacement.filter;
    }
  }
  return null;
}

/**
 * The permanents the Aura `object`, which has just been turned face up, could be attached to as the ability allows (`canAttach`: its enchant ability, protection from it), in battlefield
 * order. `state` is the one after it was turned up. Empty when the card has no such ability.
 */
export function turnUpAttachChoices(state: GameState, object: ObjectId): ObjectId[] {
  const filter = turnUpAttachFilter(state, object);
  const aura = state.objects[object];
  if (filter === null || aura === undefined || aura.zone !== 'battlefield') return [];
  const scoped = { ...filter, zone: 'battlefield' as const };
  return state.battlefield.filter((id) => {
    const host = state.objects[id];
    return (
      host !== undefined &&
      id !== object &&
      matchesFilter(state, host, scoped, {
        controller: controllerOf(state, aura),
        source: object,
      }) &&
      canAttach(state, aura, host)
    );
  });
}

/** Attaches the Aura to the permanent the controller chose (CR 701.3); nothing happens when none was chosen. */
export function attachAsTurnedUp(
  state: GameState,
  object: ObjectId,
  chosen: ObjectId | undefined,
): { state: GameState; events: GameEvent[] } {
  return chosen === undefined ? { state, events: [] } : attachObject(state, object, chosen);
}

/**
 * The `turnUpAttach` instruction of an effect that turned the Aura face up (CR 608.2d): its controller chooses a permanent it may be attached to, or none (a `choosePermanent` of purpose
 * `auraHost`, `min` 0); with nothing to choose the Aura stays as it is. An Aura that has left the battlefield since is left alone.
 */
export function runTurnUpAttach(
  state: GameState,
  res: ResolutionContext,
  instruction: TurnUpAttachInstruction,
): StepOutcome {
  const aura = state.objects[instruction.object];
  if (aura === undefined || aura.zone !== 'battlefield') return done(state);
  const seat = controllerOf(state, aura);
  if (instruction.chosen !== null) {
    const attached = attachAsTurnedUp(state, instruction.object, instruction.chosen[0]);
    const events: GameEvent[] =
      instruction.chosen.length === 0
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
            ...attached.events,
          ];
    return done(attached.state, events);
  }
  const legal = turnUpAttachChoices(state, instruction.object);
  if (legal.length === 0) return done(state);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'choosePermanent',
      seat,
      source: res.object,
      subject: instruction.object,
      purpose: 'auraHost',
      min: 0,
      max: 1,
      legal,
    },
  };
}
