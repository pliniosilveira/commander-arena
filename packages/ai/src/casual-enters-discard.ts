/**
 * CasualAgent choice for "If this artifact would enter, you may discard a land card instead" (CR 614.12, 701.9; Mox Diamond): the artifact is worth a land only when the agent has a
 * land to spare, so it discards one while it holds another (the next land drop is kept) and otherwise lets the artifact go to the graveyard. Of several lands it gives up the first
 * the engine lists.
 */
import type { Action, ChooseCardsDecision, GameView } from '@commander-arena/engine';
import { findObject, isLand, ownHand } from './casual-view';

export function chooseEnteringDiscard(view: GameView, d: ChooseCardsDecision): Action {
  const spare = ownHand(view).filter((o) => isLand(o)).length;
  const [first] = d.legal.filter((id) => {
    const o = findObject(view, id);
    return o !== undefined && isLand(o);
  });
  return { kind: 'chooseCards', objects: first !== undefined && spare >= 2 ? [first] : [] };
}
