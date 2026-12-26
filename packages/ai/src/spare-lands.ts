/**
 * When a seat has all the lands it needs: a land card in hand, or a spell that only finds one, then does nothing. Shared by
 * the discard (`casual-choices.ts`) and the card a trigger returns from the graveyard (`casual-triggers.ts`).
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { findsLand, isLand, manaValueOf, ownCommandZone, ownHand } from './casual-view';

/** Below this many lands in play one more is always worth having, whatever the hand costs. */
const ENOUGH_LANDS = 6;

/** The lands the agent controls. */
export const landsInPlay = (view: GameView): number =>
  view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;

/**
 * Whether the lands in play cast every card of the hand and the commander at what it costs now (CR 903.8), and are at
 * least `ENOUGH_LANDS`.
 */
export function hasAllItsLands(view: GameView): boolean {
  const dearest = Math.max(
    ENOUGH_LANDS,
    ...ownHand(view).map(manaValueOf),
    ...ownCommandZone(view).map((o) => manaValueOf(o) + (o.commanderTax ?? 0)),
  );
  return landsInPlay(view) >= dearest;
}

/** A card that only adds a land: a land, or a spell that searches for one. */
export const onlyALand = (o: ObjectView): boolean =>
  isLand(o) || (!o.types.includes('creature') && findsLand(o));
