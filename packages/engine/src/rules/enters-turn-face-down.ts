/**
 * "As this creature enters, turn all other nontoken creatures face down" (Ixidron; CR 614.12, 708.2a, 708.2b): a static ability the permanent applies as it enters, with no choice and no
 * question (`asEntersTurnFaceDown`). The zone-change pipeline (`rules/zones.ts`) and the creation of a token (`rules/enter-token.ts`) both read it here, so they cannot disagree. The
 * permanents are turned down by the routine of the effect `turnFaceDown` (`rules/turn-face-down.ts`), before the entering permanent is on the battlefield: no enters ability of theirs
 * sees it, and a permanent that enters in the same event is not on the battlefield yet, so it stays face up.
 */
import type { Ability, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { matchesFilter } from './select';

/** The filter of the permanents the "as this enters, turn ... face down" of these abilities turns down, or null. */
export function entersTurnFaceDownOf(abilities: readonly Ability[]): ObjectFilter | null {
  for (const a of abilities) {
    if (a.kind === 'replacement' && a.replacement.kind === 'asEntersTurnFaceDown') {
      return a.replacement.filter;
    }
  }
  return null;
}

/**
 * The permanents on the battlefield that `filter` matches (one already face down is left alone when they are turned, CR 708.2b), of every player, in battlefield order, read for the entering permanent `source` that `seat` controls. The entering
 * permanent is not on the battlefield (CR 614.12), so it is never one of them.
 */
export function turnDownCandidates(
  state: GameState,
  seat: SeatId,
  filter: ObjectFilter,
  source: ObjectId,
): ObjectId[] {
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    if (obj === undefined) return false;
    return matchesFilter(
      state,
      obj,
      { ...filter, zone: 'battlefield' },
      { controller: seat, source },
    );
  });
}
