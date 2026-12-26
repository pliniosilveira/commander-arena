/**
 * "Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}." (High Tide): a spell that does nothing but make the agent's lands give more.
 * It is worth casting only in the agent's own main phase with nothing on the stack, when a spell it wants cannot be paid now and can be once the lands that are not paying for
 * this spell give one more mana each. Read from the view (`heuristic-mana.ts`); no randomness.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { effectiveCost, isLand, ownHand } from './casual-view';
import { canPayAll, costSymbols, ownUnits, type Unit, unitsOf } from './heuristic-mana';

const TURN_MANA =
  /until end of turn, whenever a player taps an? (plains|island|swamp|mountain|forest) for mana, that player adds an additional \{([wubrg])\}/i;

/** Whether the spell only makes lands give more mana this turn: it is cast in the main phase before what it pays for, whatever its type. */
export const isTurnManaSpell = (spell: ObjectView): boolean => TURN_MANA.test(spell.oracleText);

/**
 * Null when the spell is not one of these; else whether to cast it now. `wanted` says whether another spell is worth casting (the same test as for any cast).
 */
export function turnManaWorthCasting(
  view: GameView,
  spell: ObjectView,
  wanted: (other: ObjectView) => boolean,
): boolean | null {
  const match = TURN_MANA.exec(spell.oracleText);
  if (match === null) return null;
  if (view.activeSeat !== view.viewer || view.stack.length > 0) return false;
  if (view.step !== 'precombatMain' && view.step !== 'postcombatMain') return false;
  const type = (match[1] ?? '').toLowerCase();
  const color = (match[2] ?? '').toUpperCase() as 'W' | 'U' | 'B' | 'R' | 'G';
  const boosted = view.battlefield.filter(
    (o) =>
      o.controller === view.viewer &&
      !o.tapped &&
      isLand(o) &&
      o.subtypes.some((s) => s.toLowerCase() === type) &&
      unitsOf(o).length > 0,
  ).length;
  const units = ownUnits(view);
  const own = costSymbols(spell, effectiveCost(spell));
  // One of those lands may pay for this spell, before the effect exists, so it gives nothing extra.
  const after: Unit[] = [...units, ...Array.from({ length: boosted - 1 }, (): Unit => [color])];
  const command = view.seats.find((s) => s.id === view.viewer)?.command ?? [];
  return [...ownHand(view), ...command].some((other) => {
    if (other.id === spell.id || isLand(other) || TURN_MANA.test(other.oracleText)) return false;
    if (other.castCost?.includes('X') === true) return false;
    const cost = costSymbols(other, effectiveCost(other));
    return !canPayAll([cost], units) && canPayAll([own, cost], after) && wanted(other);
  });
}
