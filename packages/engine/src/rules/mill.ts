/**
 * Mill (CR 701.17, D-131): "To mill a number of cards, a player puts that many cards from the top of their library into
 * their graveyard." Milling is not drawing: a player with fewer cards than the number mills all of them and does not lose
 * for it (CR 121.4 is about drawing). The cards are moved one after another, the top card first, so each is a new object
 * in the graveyard (CR 400.7) and each move triggers what it would. A commander that is milled goes to the graveyard
 * like any card; its owner may then put it into the command zone (CR 903.9a), which is a state-based action the engine
 * already runs.
 */
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';
import { moveObject } from './zones';

/**
 * "If an opponent would mill one or more cards, they mill that many cards plus four instead." (The Water Crystal; CR 701.17a, 614.1a, 614.5): the extra cards the `millPlus` effects
 * of the permanents on the battlefield add to a mill by `seat`, each effect whose controller is an opponent of `seat` once (CR 102.2: every other player is an opponent in a
 * free-for-all game), and the doublings of `twice` (Bruvac the Grandiloquent). The affected player orders them (CR 616.1); the engine doubles before it adds, which mills the
 * fewest, and does not ask. Read from the abilities the permanents have now, so "loses all abilities" turns one off (CR 613.1f).
 */
function millReplaced(state: GameState, seat: SeatId, requested: number): number {
  let extra = 0;
  let count = requested;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    // A cheap look at the printed or copied abilities first: nearly every game has no such effect.
    const copied = copiableValues(state, obj).abilities;
    if (!copied.some((a) => a.kind === 'replacement' && a.replacement.kind === 'millPlus'))
      continue;
    if (controllerOf(state, obj) === seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'millPlus') {
        extra += ability.replacement.extra;
        // A library can't give more than it has: the cap keeps many doublings from overflowing.
        if (ability.replacement.twice === true)
          count = Math.min(count * 2, Number.MAX_SAFE_INTEGER);
      }
    }
  }
  return count + extra;
}

export function millCards(
  input: GameState,
  seat: SeatId,
  requested: number,
): { state: GameState; events: GameEvent[] } {
  let state = input;
  const events: GameEvent[] = [];
  const objects: GameState['battlefield'][number][] = [];
  // CR 614.1a: a mill of one or more cards is the event the replacement effects change; a mill of none is no event.
  const count = requested > 0 ? millReplaced(state, seat, requested) : requested;
  for (let i = 0; i < count; i += 1) {
    const top = getSeat(state, seat).library[0];
    if (top === undefined) break;
    const moved = moveObject(state, { object: top, to: 'graveyard' });
    // A card going from a library to a graveyard never asks the commander question (CR 903.9b is for hand and library).
    if (moved.kind !== 'done') break;
    state = moved.state;
    events.push(...moved.events);
    if (moved.newObject !== null) objects.push(moved.newObject);
  }
  if (objects.length > 0) {
    events.push({ kind: 'milled', seat, objects });
    // CR 701.17a, 404.1: the cards "milled this turn", by the id they have in the graveyard (a token is not a card, so it is never milled).
    const cards = objects.filter((id) => state.objects[id]?.card !== null);
    if (cards.length > 0) {
      state = {
        ...state,
        turnLog: { ...state.turnLog, milled: [...(state.turnLog.milled ?? []), ...cards] },
      };
    }
  }
  return { state, events };
}
