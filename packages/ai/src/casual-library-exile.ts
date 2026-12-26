/**
 * CasualAgent answers for the spells that exile their caster's own library to find a card (CR 701.13): Tainted Pact ("exile the top card ... you may put that card into your hand") and
 * Demonic Consultation ("choose a card name ... reveal until you reveal a card with the chosen name"). The library is no part of the view, so the rules are cautious, deterministic and
 * without randomness:
 *
 * - The name: a basic land the agent owns (the engine lists the names it owns by how many it has), the card least likely to be among the six exiled first and then missing.
 * - Casting it: only to find a land it needs (none in hand, fewer than four in play), with a basic land of its own in sight (so its deck has basic lands to find) and a library deep
 *   enough that a miss is very unlikely to matter.
 * - Taking the exiled card: a land while it needs one, another card otherwise; after a few cards exiled it takes whatever comes, so the pact never runs through the library.
 */
import type {
  Action,
  ChooseOptionDecision,
  ConfirmOptionalDecision,
  GameView,
  ObjectView,
} from '@commander-arena/engine';
import { findObject, isLand, ownHand } from './casual-view';

/** The spell exiles cards until the chosen name shows up: all of the library when it is not there. */
export const SEARCHES_BY_NAME = /until you reveal a card with the chosen name/i;

const BASIC_LAND_NAME = /^(?:Snow-Covered )?(?:Plains|Island|Swamp|Mountain|Forest)$|^Wastes$/u;

/** Lands in play below which a land is wanted when none is in hand. */
const LANDS_WANTED = 4;
/** The fewest cards left in the library with which the spell that searches by name is cast. */
const SAFE_LIBRARY = 30;
/** The agent's own cards in exile from which it stops declining the pact's card. */
const ENOUGH_EXILED = 3;

function needsLand(view: GameView): boolean {
  const lands = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;
  return lands < LANDS_WANTED && !ownHand(view).some(isLand);
}

/** Whether casting the spell that searches by name is sensible now. */
export function nameSearchWorthCasting(view: GameView): boolean {
  const me = view.seats.find((s) => s.id === view.viewer);
  if (me === undefined || me.libraryCount < SAFE_LIBRARY || !needsLand(view)) return false;
  const basic = (o: ObjectView): boolean => BASIC_LAND_NAME.test(o.name);
  return (
    view.battlefield.some((o) => o.controller === view.viewer && basic(o)) ||
    me.graveyard.some(basic)
  );
}

export function chooseSearchedName(d: ChooseOptionDecision): Action {
  const option = d.options.find((n) => BASIC_LAND_NAME.test(n)) ?? d.options[0] ?? d.sourceName;
  return { kind: 'chooseOption', option };
}

export function answerTakeExiled(d: ConfirmOptionalDecision, view: GameView): Action {
  const card = d.subject === undefined ? undefined : findObject(view, d.subject);
  const exiled = view.exile.filter((o) => o.owner === view.viewer).length;
  const me = view.seats.find((s) => s.id === view.viewer);
  const take =
    card === undefined ||
    exiled >= ENOUGH_EXILED ||
    (me !== undefined && me.libraryCount <= ENOUGH_EXILED) ||
    isLand(card) === needsLand(view);
  return take ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}
