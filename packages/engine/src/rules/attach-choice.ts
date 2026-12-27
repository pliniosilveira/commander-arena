/**
 * "Attach any number of Equipment that were attached to it to that creature" (Cass, Hand of Vengeance; CR 701.3, 701.3b, 608.2d, 113.7a). The controller chooses none to all of the
 * permanents on the battlefield the filter matches that could be attached to the permanent the effect names (CR 701.3b: one that could not does not move, so it is not offered),
 * with a `choosePermanent` decision of purpose `attach`; each one chosen becomes attached to it, in the order chosen (each gets a new timestamp, CR 701.3c).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { objectsInZone } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { attachObject, attachToPlayer, canAttach, canEnchantPlayer } from './attach';
import { asksAsAttached, attachInstructions } from './attach-as-choose';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';

type ChooseAttachInstruction = Extract<Instruction, { kind: 'chooseAttach' }>;

/** The permanents on the battlefield that match the filter and could be attached to the host as things stand. */
function attachCandidates(
  state: GameState,
  res: ResolutionContext,
  instruction: ChooseAttachInstruction,
): ObjectId[] {
  const player = instruction.player;
  const host = instruction.host === undefined ? undefined : state.objects[instruction.host];
  if (player === undefined && host?.zone !== 'battlefield') return [];
  const scoped = { ...instruction.filter, zone: 'battlefield' as const };
  return objectsInZone(state, 'battlefield').filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      obj.id !== host?.id &&
      matchesFilter(state, obj, scoped, {
        controller: res.controller,
        source: res.source,
        ...(res.triggerSubject === undefined ? {} : { triggerSubject: res.triggerSubject }),
      }) &&
      (player === undefined
        ? host !== undefined && canAttach(state, obj, host)
        : obj.attachedToPlayer !== player && canEnchantPlayer(state, obj, player))
    );
  });
}

/** Whether the source permanent could be attached to `host` as things stand (CR 701.3b): a chooser of a host is offered only those. */
export function couldHost(state: GameState, source: ObjectId | null, host: ObjectId): boolean {
  const attachment = source === null ? undefined : state.objects[source];
  const target = state.objects[host];
  return attachment !== undefined && target !== undefined && canAttach(state, attachment, target);
}

export function runChooseAttach(
  state: GameState,
  res: ResolutionContext,
  instruction: ChooseAttachInstruction,
): StepOutcome {
  if (instruction.chosen !== null) {
    let next = state;
    const events: GameEvent[] = [
      {
        kind: 'permanentsChosen',
        seat: res.controller,
        source: res.object,
        objects: instruction.chosen,
        purpose: 'effect',
        automatic: false,
      },
    ];
    // CR 614.12 (Sanctuary Blade, Psychic Paper): one that asks as it becomes attached is attached by the instructions that ask it.
    const host = instruction.host;
    if (host !== undefined) {
      const asking = attachInstructions(state, instruction.chosen, host);
      if (asksAsAttached(asking)) return done(state, events, asking);
    }
    let attached = 0;
    for (const id of instruction.chosen) {
      const r =
        host === undefined
          ? attachToPlayer(next, id, instruction.player as SeatId)
          : attachObject(next, id, host);
      next = r.state;
      events.push(...r.events);
      if (r.events.some((e) => e.kind === 'attached' || e.kind === 'attachedToPlayer'))
        attached += 1;
    }
    return { ...done(next, events), performed: attached };
  }
  const legal = attachCandidates(state, res, instruction);
  if (legal.length === 0) return done(state);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'choosePermanent',
      seat: res.controller,
      source: res.object,
      purpose: 'attach',
      ...(instruction.host === undefined
        ? { subjectPlayer: instruction.player as SeatId }
        : { subject: instruction.host }),
      min: 0,
      max: legal.length,
      legal,
    },
  };
}
