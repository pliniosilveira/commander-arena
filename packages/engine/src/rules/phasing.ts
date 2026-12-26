/**
 * Phasing (CR 702.26, D-234). A permanent that phases out is treated as though it does not exist (CR 702.26b): the engine keeps it in the zone `'phased'` (`GameState.phased`),
 * so every rule that looks at the battlefield, at a zone or at a target does not see it. It is the same object (no zone change, CR 702.26d: no leaves-the-battlefield or enters
 * trigger, counters, damage, tapped status and attachments stay, it is not a new object for the history of its controller or its summoning sickness) and it is taken out of
 * combat (CR 506.4, 702.26b). The Auras, Equipment and Fortifications attached to it phase out with it, indirectly (CR 702.26g), and phase in with it (CR 702.26g).
 * The phased-out permanents that phased out under a player's control phase in as that player's untap step begins, before the untap (CR 702.26a), all at once.
 * A prepared permanent loses the copy of its prepare spell as it phases out and gets a new one as it phases in (CR 722.3c).
 * Not built: the keyword Phasing (a permanent that phases out in each untap step of its own accord), a player who leaves the game with phased-out permanents (CR 702.26k, 702.26n).
 */
import type { ObjectId, SeatId } from '../ids';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { removeFromCombat } from './combat-removal';
import { controllerOf } from './control';
import { losePrepareCopy, renewPrepareCopies } from './prepare';

/** The permanents on the battlefield that are attached to `host`, as the objects say it (Auras, Equipment, Fortifications). */
function attachedTo(state: GameState, host: ObjectId): ObjectId[] {
  return state.battlefield.filter((id) => state.objects[id]?.attachedTo === host);
}

/**
 * Phases out each of `ids` that is on the battlefield, with what is attached to it. A phasing event is no zone change (CR 702.26d): the effect that phases them out emits
 * only `phasedOut`, which the scan for triggers reads to know the permanents saw the events before it.
 */
export function phaseOut(
  state: GameState,
  ids: readonly ObjectId[],
  until?: { readonly source: ObjectId; readonly tapped: boolean; readonly whileTapped?: boolean },
): GameState {
  let next = state;
  const direct = ids.filter((id) => next.objects[id]?.zone === 'battlefield');
  // CR 702.26h: what would phase out both directly and indirectly just phases out indirectly (it phases in with its host).
  const phasing = new Map<ObjectId, SeatId>();
  for (const id of direct) {
    const obj = next.objects[id];
    if (obj === undefined) continue;
    const seat = controllerOf(next, obj);
    phasing.set(id, seat);
    for (const attached of attachedTo(next, id)) phasing.set(attached, seat);
  }
  for (const [id, seat] of phasing) {
    const obj = next.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    // CR 506.4, 702.26b: a permanent that phases out is removed from combat.
    next = removeFromCombat(next, id).state;
    next = losePrepareCopy(next, id);
    next = {
      ...next,
      battlefield: next.battlefield.filter((b) => b !== id),
      phased: [...(next.phased ?? []), id],
    };
    next = patchObject(next, id, {
      zone: 'phased',
      phasedBy: seat,
      // CR 610.3 (Oubliette): held until the permanent with the ability leaves, not until the untap step.
      ...(until === undefined
        ? {}
        : {
            phasedUntil: until.source,
            ...(until.tapped ? { phasesInTapped: true as const } : {}),
            ...(until.whileTapped === true ? { phasedWhileTapped: true as const } : {}),
          }),
    });
  }
  return next;
}

/** CR 702.26a: as the untap step of `seat` begins, the permanents that phased out under their control phase in. */
export function phaseInFor(state: GameState, seat: SeatId): GameState {
  const due = (state.phased ?? []).filter(
    (id) => state.objects[id]?.phasedBy === seat && state.objects[id]?.phasedUntil === undefined,
  );
  if (due.length === 0) return state;
  let next: GameState = {
    ...state,
    phased: (state.phased ?? []).filter((id) => !due.includes(id)),
    battlefield: [...state.battlefield, ...due],
  };
  for (const id of due) {
    const obj = next.objects[id];
    if (obj === undefined) continue;
    const { phasedBy: _by, ...rest } = obj;
    next = {
      ...next,
      objects: { ...next.objects, [id]: { ...rest, zone: 'battlefield' as const } },
    };
  }
  return renewPrepareCopies(next, due);
}

/**
 * CR 610.3, 702.26a (Oubliette): the permanents that phased out "until this leaves the battlefield" phase in right after the permanent that holds them leaves the battlefield, all at
 * once, tapped when the effect said so (their status is otherwise as it was, CR 702.26d). Returns null when none is due.
 */
export function releasePhasedOut(state: GameState): GameState | null {
  const freed = freeFromTapped(state);
  if (freed !== null) return freed;
  const due = (state.phased ?? []).filter((id) => {
    const holder = state.objects[id]?.phasedUntil;
    // A holder that phased out has not left the battlefield (CR 702.26d): what it holds stays out (Out of Time's ruling).
    const zone = holder === undefined ? undefined : state.objects[holder]?.zone;
    if (state.objects[id]?.phasedWhileTapped === true) return false;
    return holder !== undefined && zone !== 'battlefield' && zone !== 'phased';
  });
  if (due.length === 0) return null;
  let next: GameState = {
    ...state,
    phased: (state.phased ?? []).filter((id) => !due.includes(id)),
    battlefield: [...state.battlefield, ...due],
  };
  for (const id of due) {
    const obj = next.objects[id];
    if (obj === undefined) continue;
    const { phasedBy: _by, phasedUntil: _until, phasesInTapped, ...rest } = obj;
    next = {
      ...next,
      objects: {
        ...next.objects,
        [id]: {
          ...rest,
          zone: 'battlefield' as const,
          ...(phasesInTapped === true ? { tapped: true } : {}),
        },
      },
    };
  }
  return renewPrepareCopies(next, due);
}

/**
 * The Pandorica (CR 611.2b): "can't phase in for as long as ~ remains tapped" ends, for good, once the permanent is untapped or gone; the permanents do not phase in by this (the
 * delayed ability, or their controller's next untap step, does that). Returns null when no permanent is freed.
 */
function freeFromTapped(state: GameState): GameState | null {
  const freed = (state.phased ?? []).filter((id) => {
    const obj = state.objects[id];
    const holder = obj?.phasedUntil === undefined ? undefined : state.objects[obj.phasedUntil];
    if (obj?.phasedWhileTapped !== true) return false;
    return !(
      (holder?.zone === 'battlefield' || holder?.zone === 'phased') &&
      holder.tapped === true
    );
  });
  if (freed.length === 0) return null;
  let next = state;
  for (const id of freed) {
    const obj = next.objects[id];
    if (obj === undefined) continue;
    const { phasedUntil: _until, phasedWhileTapped: _while, ...rest } = obj;
    next = { ...next, objects: { ...next.objects, [id]: rest } };
  }
  return next;
}

/** "That permanent phases in" (CR 702.26c): each of `ids` that is phased out phases in, with what phased out with it. */
export function phaseInObjects(state: GameState, ids: readonly ObjectId[]): GameState {
  const phased = state.phased ?? [];
  const due = phased.filter((id) => {
    const obj = state.objects[id];
    return (
      ids.includes(id) ||
      (obj?.attachedTo !== undefined && ids.includes(obj.attachedTo as ObjectId))
    );
  });
  if (due.length === 0) return state;
  let next: GameState = {
    ...state,
    phased: phased.filter((id) => !due.includes(id)),
    battlefield: [...state.battlefield, ...due],
  };
  for (const id of due) {
    const obj = next.objects[id];
    if (obj === undefined) continue;
    const { phasedBy: _by, phasedUntil: _until, phasedWhileTapped: _while, ...rest } = obj;
    next = {
      ...next,
      objects: { ...next.objects, [id]: { ...rest, zone: 'battlefield' as const } },
    };
  }
  return renewPrepareCopies(next, due);
}
