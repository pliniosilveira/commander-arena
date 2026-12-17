/**
 * "For each {B} in a cost, you may pay 2 life rather than pay that mana." (`payLifeForColoredMana`, K'rrik, Son of Yawgmoth; CR 107.4f, 118.3, 119.4, 604.1): the colors whose
 * symbols the player may pay with 2 life each, read from the abilities of the permanents they control after the layers (a permanent that lost its abilities gives nothing).
 * The payment planner (`mana/payment.ts`) takes them as `PaymentRequest.lifeForColors`; it is the controller's permission only (`controllerOf`), so an opponent's permanent
 * helps nobody else.
 */
import { COLORS, type Color } from '../characteristics';
import type { SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { staticConditionHolds } from './static-conditions';

const NONE: readonly Color[] = [];
const cache = new WeakMap<GameState, Map<SeatId, readonly Color[]>>();

/** The colors of mana symbols the player `seat` may pay with 2 life each, in the order of `COLORS`; none for most players. */
export function lifeForManaColors(state: GameState, seat: SeatId): readonly Color[] {
  let bySeat = cache.get(state);
  if (bySeat === undefined) {
    bySeat = new Map();
    cache.set(state, bySeat);
  }
  const known = bySeat.get(seat);
  if (known !== undefined) return known;
  const colors = new Set<Color>();
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!mayHaveStatic(state, obj, 'payLifeForColoredMana')) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind !== 'static' || a.static.kind !== 'payLifeForColoredMana') continue;
      if (a.condition !== undefined && !staticConditionHolds(state, a.condition, obj)) continue;
      colors.add(a.static.color);
    }
  }
  const found: readonly Color[] = colors.size === 0 ? NONE : COLORS.filter((c) => colors.has(c));
  bySeat.set(seat, found);
  return found;
}

/** The `lifeForColors` of a payment request for the player (CR 118.3): nothing for a player with no such permission, so the request is as it was. */
export function withLifeForMana(
  state: GameState,
  seat: SeatId,
): { readonly lifeForColors?: readonly Color[] } {
  const colors = lifeForManaColors(state, seat);
  return colors.length === 0 ? {} : { lifeForColors: colors };
}
