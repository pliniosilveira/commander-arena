/**
 * "You may play lands from the top of your library." (Oracle of Mul Daya; CR 305.1, 401.5, 604.1, 113.6): the static ability `playLandsFromTopOfLibrary` of a permanent
 * gives its controller the permission to play the top card of their library as a land play. When a land may be played, and how many, are those of the turn
 * (CR 305.2): the permission only says where the land card may come from, and it is not used up. Read from the abilities a permanent has now, so a permanent that
 * lost them gives nothing (CR 613.1f).
 */
import type { SeatId } from '../ids';
import { getObject, getSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import type { LibraryOnceUse } from './library-once';
import { libraryTopLandGranted } from './library-top-grant';
import { mayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';

/** Whether `obj`, a card in a library, is the top card of the library of `seat`, and a permanent `seat` controls lets them play it as a land. */
export function libraryLandPermission(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return (
    unlimitedLibraryLand(state, seat, obj) || libraryLandOnceUse(state, seat, obj) !== null
  );
}

/** The unused once-each-turn permission (`playFromLibraryTopOnceEachTurn`) that lets `seat` play `obj`, the top card of their library, as a land, or null. */
export function libraryLandOnceUse(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): LibraryOnceUse | null {
  if (obj.zone !== 'library' || obj.owner !== seat || obj.card === null) return null;
  if (getSeat(state, seat).library[0] !== obj.id) return null;
  const used = state.turnLog.oncePerTurnGrants ?? [];
  for (const id of state.battlefield) {
    const source = getObject(state, id);
    if (controllerOf(state, source) !== seat || used.includes(id)) continue;
    if (!mayHaveStatic(state, source, 'playFromLibraryTopOnceEachTurn')) continue;
    for (const a of derive(state, source).abilities) {
      if (a.kind !== 'static' || a.static.kind !== 'playFromLibraryTopOnceEachTurn') continue;
      const matches = matchesFilter(
        state,
        obj,
        { ...a.static.lands, zone: 'library' },
        { controller: seat, source: id },
      );
      if (!matches) continue;
      return {
        source: id,
        ...(a.static.createsToken === undefined ? {} : { createsToken: a.static.createsToken }),
      };
    }
  }
  return null;
}

/** The permissions with no limit. */
export function unlimitedLibraryLand(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'library' || obj.owner !== seat || obj.card === null) return false;
  if (getSeat(state, seat).library[0] !== obj.id) return false;
  // Gwenom, Remorseless (CR 305.1, 611.2a): "until end of turn, ... you may play cards from the top of your library" (`grantPlayFromLibraryTop`).
  if (libraryTopLandGranted(state, seat, obj)) return true;
  return state.battlefield.some((id) => {
    const source = getObject(state, id);
    if (controllerOf(state, source) !== seat) return false;
    if (!mayHaveStatic(state, source, 'playLandsFromTopOfLibrary')) return false;
    return derive(state, source).abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'playLandsFromTopOfLibrary' &&
        // "As long as ~ is attached to a creature, you may play lands ...": the condition is read now, for the controller of the permanent.
        (a.condition === undefined ||
          evaluateCondition(state, a.condition, { controller: seat, source: source.id })) &&
        (a.static.lands === undefined ||
          matchesFilter(
            state,
            obj,
            { ...a.static.lands, zone: 'library' },
            { controller: seat, source: source.id },
          )),
    );
  });
}
