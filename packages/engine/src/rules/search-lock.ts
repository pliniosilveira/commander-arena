/**
 * "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn." (`cantSearchLibraries`, Leonin Arbiter; CR 604.1, 101.2,
 * 701.23, 116.2d). Each permanent with the ability locks every player (with `opponents`, Stranglehold, only the opponents of its controller) on its own; a player who paid for one permanent ignores only that one. The abilities are read after the
 * layers, so a permanent that loses its abilities locks nobody.
 */
import type { Cost } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { permanentsThatMayHaveStatic } from './printed-statics';

/** A permanent that locks searching, and the cost a player may pay to ignore it (none: it can't be ignored). */
export interface SearchLock {
  readonly object: ObjectId;
  readonly ignore: readonly Cost[] | null;
  /** The controller of the permanent, when only its opponents are locked (`opponents`, CR 102.2). */
  readonly spares: SeatId | null;
  /** Only a search of the searcher's own library by their own spell or ability (`ownEffects`). */
  readonly ownEffects: boolean;
}

/** Whose spell or ability asks for the search, and whose library it is. */
export interface SearchCause {
  readonly controller: SeatId;
  readonly libraryOf: SeatId;
}

function searchLocks(state: GameState): SearchLock[] {
  return permanentsThatMayHaveStatic(state, 'cantSearchLibraries').flatMap((obj) =>
    derive(state, obj).abilities.flatMap((a) =>
      a.kind === 'static' && a.static.kind === 'cantSearchLibraries'
        ? [
            {
              object: obj.id,
              ignore: a.static.ignore ?? null,
              spares: a.static.opponents === true ? controllerOf(state, obj) : null,
              ownEffects: a.static.ownEffects === true,
            },
          ]
        : [],
    ),
  );
}

/** The locks that apply to `seat` now: those it has not paid to ignore this turn. */
function locksOn(state: GameState, seat: SeatId, cause?: SearchCause): SearchLock[] {
  const paid = state.turnLog.searchLockIgnored ?? [];
  return searchLocks(state).filter(
    (l) =>
      l.spares !== seat &&
      (!l.ownEffects || (cause?.controller === seat && cause.libraryOf === seat)) &&
      !paid.some((p) => p.seat === seat && p.object === l.object),
  );
}

/** Whether `seat` can't search a library now; `cause` is the effect asking for the search (CR 701.23). */
export const cantSearchLibraries = (state: GameState, seat: SeatId, cause?: SearchCause): boolean =>
  locksOn(state, seat, cause).length > 0;

/** The mana to pay to ignore the lock of `object`, or null when `seat` has nothing to ignore there. */
export function searchLockCost(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
): readonly Cost[] | null {
  return locksOn(state, seat).find((l) => l.object === object && l.ignore !== null)?.ignore ?? null;
}

/** The permanents whose lock `seat` could pay to ignore (whether it can pay is the caller's question). */
export function ignorableSearchLocks(state: GameState, seat: SeatId): ObjectId[] {
  return [...new Set(locksOn(state, seat).flatMap((l) => (l.ignore === null ? [] : [l.object])))];
}
