/**
 * Replacement effects of a card draw (CR 614.11, 121.6; D-332): "If you would draw a card while your library has no cards in it, skip that draw
 * instead" is the replacement `skipDraw` of a permanent on the battlefield, read from the abilities it has now (so "loses all abilities" turns it
 * off, CR 613.1f). Every draw of its controller goes through `drawCard` (the effects and the draw step alike), which asks here first, so the
 * replacement is applied even when the library is empty (CR 614.11, 121.6a) and before anything could be attempted from it (CR 121.4).
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { plainConditionHolds } from './condition-reads';
import { controllerOf } from './control';
import { derive } from './derive';
import { matchesFilter } from './select';

/**
 * The permanent whose `skipDraw` replaces a draw of `seat` now, or null when none does. The oldest permanent is used when several apply (their
 * result is the same: the draw is skipped, CR 614.5 gives one opportunity to each).
 */
export function drawSkippedBy(state: GameState, seat: SeatId): ObjectId | null {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'skipDraw') continue;
      const when = ability.replacement.while;
      if (when === undefined || plainConditionHolds(state, when, seat)) return id;
    }
  }
  return null;
}

/** A draw that an `emptyLibraryDrawReturn` replaces: the permanent whose effect applies and the cards of the graveyard it may return (CR 614.1a, 614.11). */
export interface EmptyLibraryReturn {
  readonly source: ObjectId;
  readonly filter: ObjectFilter;
  readonly candidates: readonly ObjectId[];
}

/**
 * Out of the Tombs (CR 614.1a, 614.11, 121.6a): "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the
 * battlefield. If you can't, you lose the game." The oldest permanent of `seat` with the replacement when their library has no cards, and the cards of their graveyard it may
 * return (none: the player loses). Null when nothing applies.
 */
export function emptyLibraryReturnBy(state: GameState, seat: SeatId): EmptyLibraryReturn | null {
  if (getSeat(state, seat).library.length > 0) return null;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'emptyLibraryDrawReturn')
        continue;
      const filter = ability.replacement.filter;
      const scoped: ObjectFilter = { ...filter, zone: 'graveyard', controller: 'you' };
      const candidates = getSeat(state, seat).graveyard.filter((card) => {
        const found = state.objects[card];
        return (
          found !== undefined &&
          matchesFilter(state, found, scoped, { controller: seat, source: id })
        );
      });
      return { source: id, filter, candidates };
    }
  }
  return null;
}

/**
 * Laboratory Maniac (CR 614.1a, 614.11, 121.6a, 104.2b): "If you would draw a card while your library has no cards in it, you win the game instead." The oldest permanent of
 * `seat` whose `winInsteadOfDraw` applies now (its `while` holds for the controller as the draw would happen), or null.
 */
export function drawWinBy(state: GameState, seat: SeatId): ObjectId | null {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'winInsteadOfDraw')
        continue;
      const when = ability.replacement.while;
      if (when === undefined || plainConditionHolds(state, when, seat)) return id;
    }
  }
  return null;
}

/** River Song (CR 121.1): whether a permanent `seat` controls makes them draw from the bottom of their library. */
export function drawsFromBottom(state: GameState, seat: SeatId): boolean {
  return state.battlefield.some((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      controllerOf(state, obj) === seat &&
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'drawFromBottom',
      )
    );
  });
}
