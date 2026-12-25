/**
 * CR 701.24 (Shuffle): a library is put in a random order from the game's seeded generator (`shuffleLibrary`). It lives apart from the effect code so that the zone move (`zones.ts`) can
 * shuffle a library after a card is put into it (CR 614.1a, Blightsteel Colossus) without importing the effects, which import the zone move.
 */
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { GameEvent } from '../state/events';
import { patchSeat, zoneList } from '../state/ops';
import type { GameState } from '../state/types';

/**
 * CR 701.24 (Shuffle): `seat`'s library is put in a random order from the game's seeded generator. The cards of `keep` are not part of
 * the shuffle (CR 701.24b, D-405): they stay on top, in the order given, and every other card is shuffled below them.
 */
export function shuffleLibrary(
  state: GameState,
  seat: SeatId,
  keep: readonly ObjectId[] = [],
  // CR 701.24: who caused the shuffle, when it is not the controller of the spell or ability that is resolving.
  by: SeatId | undefined = state.resolution?.controller,
): { state: GameState; events: GameEvent[] } {
  const library = zoneList(state, 'library', seat);
  const kept = keep.filter((id) => library.includes(id));
  const [shuffled, rng] = shuffle(
    library.filter((id) => !kept.includes(id)),
    state.rng,
  );
  return {
    state: patchSeat({ ...state, rng }, seat, { library: [...kept, ...shuffled] }),
    events: [{ kind: 'libraryShuffled', seat, ...(by === undefined ? {} : { by }) }],
  };
}
