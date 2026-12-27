/**
 * An extra turn that ends in losing the game (Final Fortune: "Take an extra turn after this one. At the beginning of that turn's end step, you lose the game.", CR 500.7, 603.7).
 * Casting it is worth it only when the extra turn wins: the agent's own turn, one opponent left, who has no creature to block with, and creatures of the agent's whose power
 * together is at least that opponent's life (they untap and lose summoning sickness before the extra combat). Anything less is a loss the agent chose.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { isCreature, powerOf } from './casual-view';

const LOSES_AFTER_EXTRA_TURN = /at the beginning of that turn['’]s end step, you lose the game/i;

/** Whether the spell gives an extra turn that the agent does not survive. */
export function isLastTurnSpell(spell: ObjectView): boolean {
  return LOSES_AFTER_EXTRA_TURN.test(spell.oracleText);
}

export function lastTurnWorthCasting(view: GameView): boolean {
  if (view.activeSeat !== view.viewer) return false;
  const opponents = view.seats.filter((s) => s.id !== view.viewer && !s.hasLost);
  const [only, ...more] = opponents;
  if (only === undefined || more.length > 0) return false;
  const creatures = view.battlefield.filter(isCreature);
  if (creatures.some((o) => o.controller === only.id)) return false;
  const power = creatures
    .filter((o) => o.controller === view.viewer)
    .reduce((sum, o) => sum + Math.max(0, powerOf(o)), 0);
  return power >= only.life;
}
