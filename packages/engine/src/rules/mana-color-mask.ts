/**
 * The colors of mana as a number, so the mana a permanent was tapped for can travel with a trigger as its "amount" (`triggerDamage`): W 1, U 2, B 4, R 8, G 16, colorless 0
 * (colorless is no color, CR 105.2c). Read by `sharesColorWithTriggerMana` (C.A.M.P., CR 106.12).
 */
import type { ManaColor } from '../mana/types';

const BITS: Readonly<Record<ManaColor, number>> = { W: 1, U: 2, B: 4, R: 8, G: 16, C: 0 };

/** The set of colors among `colors` (any mana types) as one number. */
export function manaColorMask(colors: readonly ManaColor[]): number {
  return colors.reduce((mask, c) => mask | BITS[c], 0);
}
