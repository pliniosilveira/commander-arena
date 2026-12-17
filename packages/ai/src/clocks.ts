/**
 * The game's clocks other than life (CR 704.5c, 704.6c): the numbers that lose the game and the commander damage a seat has taken. Shared by the
 * evaluator and the danger tests, apart from both so that neither imports the other.
 */
import type { SeatId } from '@commander-arena/engine';

/** CR 704.6c: commander damage from one commander that loses the game. */
export const COMMANDER_LETHAL = 21;
/** CR 704.5c: poison counters that lose the game. */
export const POISON_LETHAL = 10;

/**
 * The commander damage the seat has taken from its worst single commander (CR 704.6c counts each
 * commander separately). The view keys the record `"<seat>:<card>"`.
 */
export function commanderClock(damage: Readonly<Record<string, number>>, seat: SeatId): number {
  let worst = 0;
  for (const [key, amount] of Object.entries(damage)) {
    if (key.startsWith(`${seat}:`) && amount > worst) worst = amount;
  }
  return worst;
}
