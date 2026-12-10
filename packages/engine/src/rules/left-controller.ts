/**
 * CR 800.4c (Multiplayer rules): "If an effect that gives a player still in the game control of an object ends, there is no other effect giving control of that object
 * to another player in the game, and the player who controlled that object by default has left the game, the object is exiled. This is not a state-based action. It
 * happens as soon as the control-changing effect ends."
 *
 * The player who controls a permanent by default is the one it entered under (`GameObject.controller`); `controllerOf` falls back to them when no control effect
 * applies. So a permanent on the battlefield whose controller, read now, has left the game is one whose last control effect has ended: it is exiled. One owned by a
 * player who has left is not looked at: it left the game with them (CR 800.4a). With fewer than two players left the game is over and nothing moves.
 *
 * The control effects end in `dropEffects` (`control-effects.ts`), which the zone code depends on, so the exile is run right after: by `leaveGame` once the
 * effects of the players who leave have ended, and by `settle` before the state-based actions, as the return of CR 610.3 is, so no player acts and no state-based
 * action looks between the end of the effect and the exile.
 */
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { moveObject } from './zones';

export function exileHeldByLeftPlayers(input: GameState): {
  readonly state: GameState;
  readonly events: GameEvent[];
} {
  if (
    input.result !== null ||
    !input.seats.some((s) => s.hasLost) ||
    input.seats.filter((s) => !s.hasLost).length < 2
  ) {
    return { state: input, events: [] };
  }
  let state = input;
  const events: GameEvent[] = [];
  for (const id of input.battlefield) {
    const obj = state.objects[id];
    if (obj?.zone !== 'battlefield' || state.seats[obj.owner]?.hasLost !== false) continue;
    if (state.seats[controllerOf(state, obj)]?.hasLost !== true) continue;
    const moved = moveObject(state, { object: id, to: 'exile' });
    if (moved.kind === 'done') {
      state = moved.state;
      events.push(...moved.events);
    }
  }
  return { state, events };
}
