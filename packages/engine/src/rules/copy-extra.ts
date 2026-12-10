/**
 * Twinning Staff (CR 707.10, 614.1a, 614.5, 616.1): "If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets
 * for the additional copy." The replacement effects of the permanents on the battlefield that the player who would copy controls (`copySpellExtra`): each applies once to a copying
 * (CR 614.5), and each adds one copy. The extra copies are made after the ones the effect made, and their controller may choose new targets for each (CR 707.10c).
 */
import type { SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** How many replacement effects "copy it that many times plus an additional time" `copier` has on the battlefield. */
export function extraCopiesFor(state: GameState, copier: SeatId): number {
  let extra = 0;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== copier) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'copySpellExtra') {
        extra += 1;
      }
    }
  }
  return extra;
}
