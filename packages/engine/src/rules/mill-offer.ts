/**
 * CR 701.17b (Mill): a player can't mill more cards than their library holds, and given the choice to do so they can't choose to. So a "you may mill N cards" with fewer than N cards
 * in the library is not offered. A mandatory mill takes as many as there are.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';

export function millOfferImpossible(state: GameState, controller: SeatId, effect: Effect): boolean {
  return (
    effect.kind === 'mill' &&
    effect.player.kind === 'you' &&
    typeof effect.count === 'number' &&
    effect.count > getSeat(state, controller).library.length
  );
}
