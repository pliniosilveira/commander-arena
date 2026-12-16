/**
 * CasualAgent's (and HeuristicAgent's, which delegates) answer to "return that creature to its owner's hand unless its controller has you draw a card" (`chooseOption` of purpose
 * `returnUnlessDraw`, Decoy Gambit, CR 101.4, 608.2d): the options are `draw` (the spell's controller draws a card) and `return` (the creature goes back to its owner's hand).
 *
 * A card in the other player's hand is worth about three mana to them, so the agent lets the creature return when getting it back costs less than that: a creature that is cheap to cast
 * again goes back, a costly one stays and the opponent draws instead. A token that returns ceases to exist (CR 111.7), which costs more than any recasting, so the agent has the card drawn
 * for it. The creature is on the battlefield, so the view shows it; one the view does not show is answered as a costly creature. Deterministic.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { effectiveCost, findObject } from './casual-view';

/** What a card in the opponent's hand is worth, in mana: a creature that costs less than this to cast again is let go back. */
const CARD_WORTH = 3;

export function chooseReturnUnlessDraw(view: GameView, d: ChooseOptionDecision): Action {
  const creature = d.punisher === undefined ? undefined : findObject(view, d.punisher.object);
  const lost =
    creature === undefined || creature.isToken ? Number.POSITIVE_INFINITY : effectiveCost(creature);
  const wanted = lost < CARD_WORTH ? 'return' : 'draw';
  const option = d.options.includes(wanted) ? wanted : d.options[0];
  if (option === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option };
}
