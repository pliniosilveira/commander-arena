/**
 * The words of the question "return that creature unless its controller has you draw a card" (Decoy Gambit, CR 101.4, 608.2d; `chooseOption` of purpose `returnUnlessDraw`, options `draw`
 * and `return`): the prompt, the choices already made by the opponents before the player asked, and the two buttons. Pure, so the wording is unit tested without a DOM;
 * `ReturnUnlessDrawDialog.tsx` draws what these return.
 */
import type { ChooseOptionDecision, SeatId } from '@commander-arena/engine';
import { seatNameOf } from '../../game/seat-name';

/** The option that has the controller of the spell draw a card, and the one that lets the creature return. */
export const DRAW_OPTION = 'draw';
export const RETURN_OPTION = 'return';

interface Names {
  /** The creature the spell would return, as the player sees it. */
  readonly creature: string;
  /** The controller of the spell, or undefined when the view does not show it any more. */
  readonly caster: SeatId | undefined;
  readonly viewer: SeatId;
  readonly seatCount: number;
}

/** "you", "Opponent 2": the player who would draw (the controller of the spell). */
function casterWord(n: Names): string {
  return n.caster === undefined
    ? 'the spell’s controller'
    : seatNameOf(n.caster, n.viewer, n.seatCount);
}

/** "Serra Angel returns to its owner's hand unless you have Opponent draw a card." */
export function returnUnlessDrawPrompt(
  d: Pick<ChooseOptionDecision, 'sourceName'>,
  n: Names,
): string {
  const caster = casterWord(n);
  return `${d.sourceName}: ${n.creature} returns to its owner’s hand unless you have ${caster} draw a card.`;
}

/** "Opponent 1 had you draw a card." for each opponent who chose before, in order (the choices are public). */
export function returnUnlessDrawEarlier(
  d: Pick<ChooseOptionDecision, 'punisher'>,
  n: Names,
): readonly string[] {
  return (d.punisher?.earlier ?? []).map((e) => {
    const who = seatNameOf(e.seat, n.viewer, n.seatCount);
    return e.draw
      ? `${who} had ${casterWord(n)} draw a card.`
      : `${who} let their creature return to its owner’s hand.`;
  });
}

export interface ReturnUnlessDrawRow {
  readonly option: string;
  readonly label: string;
  readonly detail: string;
}

/** The two buttons: have the controller of the spell draw a card, or let the creature return. */
export function returnUnlessDrawRows(n: Names): readonly ReturnUnlessDrawRow[] {
  const caster =
    n.caster === undefined ? 'The spell’s controller' : seatNameOf(n.caster, n.viewer, n.seatCount);
  return [
    {
      option: DRAW_OPTION,
      label: `${caster} ${n.caster === n.viewer ? 'draw a card' : 'draws a card'}`,
      detail: `${n.creature} stays on the battlefield`,
    },
    {
      option: RETURN_OPTION,
      label: `Return ${n.creature}`,
      detail: 'It goes to its owner’s hand; no card is drawn for it',
    },
  ];
}
