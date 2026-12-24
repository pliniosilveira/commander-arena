/**
 * "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn." (`cantSearchLibraries`, Leonin Arbiter; CR 604.1, 101.2,
 * 701.23, 116.2d). Each permanent with the ability locks every player on its own; a player who paid for one permanent ignores only that one. The abilities are read after the
 * layers, so a permanent that loses its abilities locks nobody.
 */
import type { Cost } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { derive } from './derive';
import { permanentsThatMayHaveStatic } from './printed-statics';

/** A permanent that locks searching, and the cost a player may pay to ignore it (none: it can't be ignored). */
export interface SearchLock {
  readonly object: ObjectId;
  readonly ignore: readonly Cost[] | null;
}

function searchLocks(state: GameState): SearchLock[] {
  return permanentsThatMayHaveStatic(state, 'cantSearchLibraries').flatMap((obj) =>
    derive(state, obj).abilities.flatMap((a) =>
      a.kind === 'static' && a.static.kind === 'cantSearchLibraries'
        ? [{ object: obj.id, ignore: a.static.ignore ?? null }]
        : [],
    ),
  );
}

/** The locks that apply to `seat` now: those it has not paid to ignore this turn. */
function locksOn(state: GameState, seat: SeatId): SearchLock[] {
  const paid = state.turnLog.searchLockIgnored ?? [];
  return searchLocks(state).filter(
    (l) => !paid.some((p) => p.seat === seat && p.object === l.object),
  );
}

/** Whether `seat` can't search a library now. */
export const cantSearchLibraries = (state: GameState, seat: SeatId): boolean =>
  locksOn(state, seat).length > 0;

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
