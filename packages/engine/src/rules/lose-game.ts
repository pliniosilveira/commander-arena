/**
 * "Each player ... loses the game" (CR 104.3e: an effect may state that a player loses the game; D-269).
 *
 * The players the effect names who are still in the game lose it together, as one change: they are all marked before anything else looks (CR 104.4a: if all
 * the players remaining in a game lose simultaneously the game is a draw, which `evaluateGameEnd` finds as the result settles). A player who "can't lose the
 * game" (`cantLoseGame`) does not: the "can't" effect wins (CR 101.2). A loss by an effect leaves the game as any other loss does (CR 104.5), the monarch
 * designation of a player who leaves passes on (CR 725.4).
 */
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { replaceLoss } from './lose-replacement';
import { initiativeAfterLoss } from './initiative';
import { leaveGame } from './leave-game';
import { monarchAfterLoss } from './monarch';
import { cannotLoseGame } from './player-protection';

export function loseTheGame(
  input: GameState,
  seats: readonly SeatId[],
): { readonly state: GameState; readonly events: GameEvent[] } {
  let state = input;
  const events: GameEvent[] = [];
  // Whether a player can't lose is read once, before anyone loses: the abilities of the permanents of a player who has just lost do not change who else can.
  const losing = seats.filter(
    (seat) => !getSeat(state, seat).hasLost && !cannotLoseGame(state, seat),
  );
  const lost: SeatId[] = [];
  for (const seat of losing) {
    // CR 614.1a, 104.3e (The Golden Throne): "If you would lose the game, instead ...".
    const replaced = replaceLoss(state, seat);
    if (replaced !== null) {
      state = replaced.state;
      events.push(...replaced.events);
      continue;
    }
    lost.push(seat);
    state = patchSeat(state, seat, { hasLost: true, drewFromEmptyLibrary: false });
    events.push({ kind: 'playerLost', seat, reason: 'effect' });
  }
  if (lost.length > 0) {
    // CR 800.4a: they leave the game together, once all are marked.
    const left = leaveGame(state, lost);
    state = left.state;
    events.push(...left.events);
    const handed = monarchAfterLoss(state);
    state = handed.state;
    events.push(...handed.events);
    // CR 726.4: the initiative passes the same way.
    const initiative = initiativeAfterLoss(state);
    state = initiative.state;
    events.push(...initiative.events);
  }
  return { state, events };
}
