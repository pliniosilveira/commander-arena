/**
 * One number of a player (CR 119.1, 402.1, 109.4): its life, its cards in hand, or the creatures or lands it controls. A module of its own so that selectors (`select.ts`) and amounts
 * (`amounts.ts`) read it alike.
 */
import type { PlayerStat } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat, objectsInZone } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** The value a player has for "more life / cards in hand / creatures than you" (D-131). */
export function playerStatOf(state: GameState, seat: SeatId, stat: PlayerStat): number {
  const s = getSeat(state, seat);
  if (stat === 'life') return s.life;
  if (stat === 'cardsInHand') return s.hand.length;
  // CR 122.1i, 728.1: the rad counters the player has.
  if (stat === 'radCounters') return s.rad ?? 0;
  const wanted = stat === 'lands' ? 'land' : 'creature';
  let creatures = 0;
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = state.objects[id];
    if (
      obj !== undefined &&
      controllerOf(state, obj) === seat &&
      derive(state, obj).types.includes(wanted)
    )
      creatures += 1;
  }
  return creatures;
}
