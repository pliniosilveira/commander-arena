/**
 * "... prevent that damage and that creature's owner shuffles it into their library." (Weeping Angel; CR 615.5, 701.24): the additional effect of a prevention, the permanent the
 * damage would have been dealt to goes to its owner's library and the library is shuffled (also for a token, CR 111.7, or a commander its owner sent to the command zone, CR 903.9b).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { shuffleLibrary } from './shuffle-library';
import { moveObject } from './zones';

/** `commandZone`: the answer of the owner of a commander (CR 903.9b); false for any other permanent. */
export function shuffleIntoOwnersLibrary(
  state: GameState,
  id: ObjectId,
  commandZone: boolean,
  by: SeatId | undefined,
): { state: GameState; events: GameEvent[] } {
  const obj = state.objects[id];
  if (obj === undefined || obj.zone !== 'battlefield') return { state, events: [] };
  const owner = obj.owner;
  const moved = moveObject(state, { object: id, to: 'library', commanderChoice: commandZone });
  if (moved.kind !== 'done') return { state, events: [] };
  const shuffled = shuffleLibrary(moved.state, owner, [], by);
  return { state: shuffled.state, events: [...moved.events, ...shuffled.events] };
}
