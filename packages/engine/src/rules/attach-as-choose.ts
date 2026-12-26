/**
 * "As this Equipment becomes attached to a creature, choose a color" (Sanctuary Blade) and "... choose a creature card name and a creature type" (Psychic Paper; CR 701.3, 701.3b,
 * 701.3c, 607.2d; the CR has no rule for "as ... becomes attached", which is modelled on 614.12a: the choice comes before the event): the `asAttachedChoose` effect. The effects
 * that attach (`attach`, `attachChosen`) call `attachInstructions`, and the effects that put a card onto the battlefield attached call `withAttachQuestions`: an object that has the
 * ability and would become attached to a permanent it is not attached to yet has its controller's questions first, whose answers are put on the instruction that attaches it
 * (`rules/attach-answers.ts`); any other object is attached at once.
 */
import type { Replacement } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { ChosenValues, GameState, Instruction } from '../state/types';
import { attachObject, canAttach } from './attach';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';
import { done, type StepOutcome } from './step-outcome';

type AttachNowInstruction = Extract<Instruction, { kind: 'attachNow' }>;
type AttachedChoice = Extract<Replacement, { kind: 'asAttachedChoose' }>['what'];

/** What an ability "As this Equipment becomes attached to a creature, choose ..." among these asks, or null. */
function attachedChoiceOf(
  abilities: ReturnType<typeof derive>['abilities'],
): AttachedChoice | null {
  for (const a of abilities) {
    if (a.kind === 'replacement' && a.replacement.kind === 'asAttachedChoose') {
      return a.replacement.what;
    }
  }
  return null;
}

/** The questions the choice asks of `seat` for the permanent `id`, in the order the text names them. */
function questions(what: AttachedChoice, id: ObjectId, seat: SeatId): Instruction[] {
  if (what === 'color') return [{ kind: 'chooseColor', chosen: null, forAttach: id, seat }];
  return [
    { kind: 'chooseCardName', seat, chosen: null, creature: true, forAttach: id },
    { kind: 'chooseCreatureType', seat, chosen: null, forAttach: id },
  ];
}

/**
 * The instructions that attach each of `ids` to `host`, in order. An object that asks as it becomes attached and would become attached (CR 701.3b: not already attached to
 * `host`, and legal there) has its questions first, asked of its controller. `performed` of the effect is counted by the instructions, one for each object that became attached.
 */
export function attachInstructions(
  state: GameState,
  ids: readonly ObjectId[],
  host: ObjectId,
): Instruction[] {
  const hostObject = state.objects[host];
  const out: Instruction[] = [];
  for (const id of ids) {
    const obj = state.objects[id];
    if (
      obj !== undefined &&
      obj.zone === 'battlefield' &&
      hostObject !== undefined &&
      obj.attachedTo !== host &&
      canAttach(state, obj, hostObject)
    ) {
      const what = attachedChoiceOf(derive(state, obj).abilities);
      if (what !== null) out.push(...questions(what, id, controllerOf(state, obj)));
    }
    out.push({ kind: 'attachNow', object: id, host });
  }
  return out;
}

/** Whether `attachInstructions` asked anything: then the caller queues them instead of attaching at once. */
export function asksAsAttached(instructions: readonly Instruction[]): boolean {
  return instructions.some((i) => i.kind !== 'attachNow');
}

/**
 * Before the cards that are put onto the battlefield attached (`move` with `attachTo`): the questions of the ones that ask as they become attached, asked of the player under whose
 * control each enters. Read from the card as it is where it is (its copiable values), since it is not a permanent yet.
 */
export function withAttachQuestions(
  state: GameState,
  moves: readonly Instruction[],
  you: SeatId,
): Instruction[] {
  const asked = moves.flatMap((m): Instruction[] => {
    if (m.kind !== 'move' || m.attachTo === undefined || m.to !== 'battlefield') return [];
    const card = state.objects[m.object];
    if (card === undefined) return [];
    const what = attachedChoiceOf(copiableValues(state, card).abilities);
    if (what === null) return [];
    const seat = m.controlSeat ?? (m.controller === 'owner' ? card.owner : you);
    return questions(what, m.object, seat);
  });
  return [...asked, ...moves];
}

/** Makes `answers` what the permanent `id` chose as it became attached, replacing the ones it kept before (CR 607.2d, "the last chosen"). */
export function keepAttachedChoice(
  state: GameState,
  id: ObjectId,
  answers: ChosenValues,
): GameState {
  const obj = state.objects[id];
  if (obj === undefined) return state;
  return patchObject(state, id, { chosen: { ...obj.chosen, ...answers } });
}

/**
 * Attaches the object (CR 701.3). What it chose as it became attached (`asAttached`) is kept by it; one that could not be attached any more (CR 701.3b) keeps what it had.
 */
export function runAttachNow(state: GameState, instruction: AttachNowInstruction): StepOutcome {
  const r = attachObject(state, instruction.object, instruction.host);
  const attached = r.events.some((e: GameEvent) => e.kind === 'attached');
  const next =
    attached && instruction.asAttached !== undefined
      ? keepAttachedChoice(r.state, instruction.object, instruction.asAttached)
      : r.state;
  return { ...done(next, r.events), performed: attached ? 1 : 0 };
}
