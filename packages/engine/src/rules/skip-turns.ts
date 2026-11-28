/**
 * "If an opponent would begin an extra turn, that player skips that turn instead." (Trouble in Pairs; CR 614.10, 500.7, 604.1): the static ability `opponentsSkipExtraTurns` of a permanent
 * on the battlefield. `rules/flow.ts` asks as the next extra turn is about to begin.
 */
import type { SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';

/**
 * CR 614.10: whether an extra turn of `seat` that would begin is skipped, because a permanent whose controller is another player (an opponent of the controller, CR 102.2) has
 * `opponentsSkipExtraTurns`. Read from the abilities the permanents have after the layers, so a permanent that lost its abilities skips nothing.
 */
export function extraTurnIsSkipped(state: GameState, seat: SeatId): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    if (controllerOf(state, obj) === seat) continue;
    if (!mayHaveStatic(state, obj, 'opponentsSkipExtraTurns')) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'opponentsSkipExtraTurns',
      )
    ) {
      return true;
    }
  }
  return false;
}
