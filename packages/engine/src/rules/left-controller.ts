/**
 * CR 800.4c (Multiplayer rules): when a control effect for a player still in the game ends, no other effect gives the object to a player in the game, and the player
 * who controls it by default has left, the object is exiled. It is not a state-based action: it happens as the effect ends.
 *
 * The player who controls a permanent by default is the one it entered under (`GameObject.controller`); `controllerOf` falls back to them when no control effect
 * applies. So a permanent on the battlefield whose controller, read now, has left the game is one whose last control effect has ended: it is exiled. One owned by a
 * player who has left is not looked at: it left the game with them (CR 800.4a). With fewer than two players left the game is over and nothing moves.
 *
 * The control effects end in `dropEffects` (`control-effects.ts`), which the zone code depends on, so the exile is run right after: by `leaveGame` once the
 * effects of the players who leave have ended, and by `settle` before the state-based actions, as the return of CR 610.3 is, so no player acts and no state-based
 * action looks between the end of the effect and the exile.
 *
 * A spell on the stack is read the same way (`StackData.gainedControl`, `rules/spell-control.ts`): its controller is the stored one.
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
  // CR 800.4c, 112.2, 110.2b (Sudden Substitution): so is a spell on the stack that a player still in the game had gained control of, once that effect has ended and the player who put it
  // on the stack has left (a spell they own left the game with them, CR 800.4a).
  for (const id of input.stack) {
    const obj = state.objects[id];
    if (obj?.zone !== 'stack' || obj.stack?.kind !== 'spell') continue;
    if (state.seats[obj.owner]?.hasLost !== false) continue;
    if (state.seats[controllerOf(state, obj)]?.hasLost !== true) continue;
    const moved = moveObject(state, { object: id, to: 'exile' });
    if (moved.kind === 'done') {
      state = moved.state;
      events.push(...moved.events);
    }
  }
  return { state, events };
}
