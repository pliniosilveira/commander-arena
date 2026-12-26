/**
 * "If a nontoken creature would enter and it wasn't cast, exile it instead." (Containment Priest; CR 614.1a, 614.12, 616.1): a replacement effect of a permanent on the battlefield
 * (`exileUncastEnteringInstead`) for the permanents that would enter without being cast. What the entering permanent is, is read as it would exist on the battlefield (CR 614.12):
 * with its own static abilities, the continuous effects there are, and the copy it enters as (CR 616.1c). The permanent with the ability is not on the battlefield yet when it
 * enters itself, nor are the permanents that enter with it (`withoutRun`), so it does not affect them.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { AsCreature, GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { enterAsCreature } from './enter-as-creature';
import { becomeCopyAsItEnters, type CopyRule } from './enters-copy';
import { matchesFilter } from './select';

export interface UncastEntry {
  /** The object as it would be on the battlefield: its zone, face and controller already set. */
  readonly entering: GameObject;
  /** The copy it enters as, once chosen (CR 707.9). */
  readonly copy?: {
    readonly rule: CopyRule;
    readonly copied: ObjectId;
    readonly controller: SeatId;
  };
  readonly asCreature?: AsCreature;
}

/** Whether a replacement effect of a permanent of `state` (the battlefield without the entering permanent) exiles the permanent that would enter without having been cast. */
export function exiledForNotBeingCast(state: GameState, entry: UncastEntry): boolean {
  const effects: { what: ObjectFilter; controller: SeatId; source: ObjectId }[] = [];
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined) continue;
    for (const a of derive(state, permanent).abilities) {
      if (a.kind === 'replacement' && a.replacement.kind === 'exileUncastEnteringInstead') {
        effects.push({
          what: a.replacement.what,
          controller: controllerOf(state, permanent),
          source: id,
        });
      }
    }
  }
  if (effects.length === 0) return false;
  const there = asItWouldExist(state, entry);
  const { entering } = entry;
  const object = there.objects[entering.id];
  return (
    object !== undefined &&
    effects.some((e) =>
      matchesFilter(
        there,
        object,
        { ...e.what, zone: 'battlefield' },
        { controller: e.controller, source: e.source },
      ),
    )
  );
}

/** The state with the permanent of `entry` on the battlefield as it would be once it has entered (CR 614.12): with the copy it enters as and the creature it becomes. */
function asItWouldExist(state: GameState, entry: UncastEntry): GameState {
  const { entering, copy, asCreature } = entry;
  let there: GameState = {
    ...state,
    objects: { ...state.objects, [entering.id]: entering },
    battlefield: [...state.battlefield, entering.id],
  };
  if (copy !== undefined) {
    there = becomeCopyAsItEnters(there, entering.id, copy.rule, copy.copied, copy.controller).state;
  }
  if (asCreature !== undefined) there = enterAsCreature(there, entering.id, asCreature);
  return there;
}

/** Whether the permanent of `entry` would be a creature as it enters (CR 614.12; Don't Blink). */
export function wouldEnterAsCreature(state: GameState, entry: UncastEntry): boolean {
  const there = asItWouldExist(state, entry);
  const object = there.objects[entry.entering.id];
  return object !== undefined && derive(there, object).types.includes('creature');
}
