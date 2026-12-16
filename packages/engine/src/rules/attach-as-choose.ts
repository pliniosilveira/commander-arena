/**
 * "As this Equipment becomes attached to a creature, choose a color" (Sanctuary Blade; CR 701.3, 701.3b, 701.3c, 607.2d; the CR has no rule for "as ... becomes attached", which is modelled on 614.12a: the choice comes before the event): the `asAttachedChoose` effect. The
 * effects that attach (`attach`, `attachChosen`) call `attachInstructions`: an object that has the ability and would become attached to a permanent it is not attached to yet is
 * attached by a `chooseColor` of the resolution and an `attachNow` that reads the answer, so the controller chooses before it is attached; any other object is attached at once.
 */
import type { Color } from '../characteristics';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { attachObject, canAttach } from './attach';
import { derive } from './derive';
import { done, type StepOutcome } from './step-outcome';

type AttachNowInstruction = Extract<Instruction, { kind: 'attachNow' }>;

/** Whether the permanent has the ability "As this Equipment becomes attached to a creature, choose a color". */
function asksColorWhenAttached(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  if (obj === undefined || obj.zone !== 'battlefield') return false;
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'replacement' && a.replacement.kind === 'asAttachedChoose',
  );
}

/**
 * The instructions that attach each of `ids` to `host`, in order. An object that asks a color as it becomes attached and would become attached (CR 701.3b: not already attached to
 * `host`, and legal there) has its question first. `performed` of the effect is counted by the instructions, one for each object that became attached.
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
    const asks =
      obj !== undefined &&
      hostObject !== undefined &&
      obj.attachedTo !== host &&
      asksColorWhenAttached(state, id) &&
      canAttach(state, obj, hostObject);
    if (asks) out.push({ kind: 'chooseColor', chosen: null });
    out.push({ kind: 'attachNow', object: id, host, asked: asks });
  }
  return out;
}

/**
 * Attaches the object (CR 701.3). When it asked (`asked`), the color the resolution's `chooseColor` took is what it kept as the choice it made as it became attached
 * (`GameObject.chosen.color`, replacing the last one, CR 607.2d). One that could not be attached any more (CR 701.3b) keeps what it had.
 */
export function runAttachNow(
  state: GameState,
  res: ResolutionContext,
  instruction: AttachNowInstruction,
): StepOutcome {
  const r = attachObject(state, instruction.object, instruction.host);
  const attached = r.events.some((e: GameEvent) => e.kind === 'attached');
  let next = r.state;
  const color = res.chosenColor;
  const obj = next.objects[instruction.object];
  if (attached && instruction.asked && color !== undefined && obj !== undefined) {
    next = patchObject(next, instruction.object, {
      chosen: { ...obj.chosen, color: color as Color },
    });
  }
  return { ...done(next, r.events), performed: attached ? 1 : 0 };
}
