/**
 * Declare attackers when another player chooses the attackers (CR 508.1, Master Warcraft: "You choose which creatures attack this turn").
 * Two questions, told apart by the decision itself: the first goes to the player who cast the card (`attackingPlayer`: the creatures
 * are another player's), the second to the active player (`chosenBy`: the creatures were chosen, only what each attacks is left). The
 * words and the two conditions the board reads live here as pure functions so they are unit tested without a DOM.
 */
import type { DeclareAttackersDecision, SeatId } from '@commander-arena/engine';
import { midPossessiveOf, startNameOf } from '../../game/seat-name';
import { plural } from './lookup';

type Kind = Pick<DeclareAttackersDecision, 'attackingPlayer' | 'chosenBy' | 'candidates'>;

/**
 * True for the first question when what each creature attacks is asked again afterwards (CR 508.1b): the engine asks the active player
 * next when some chosen creature could attack more than one thing. The target sent with the first answer is a placeholder then, so the
 * screen does not offer to aim, name or draw it.
 */
export function targetsChosenAgain(d: Kind): boolean {
  return d.attackingPlayer !== undefined && d.candidates.some((c) => c.targets.length > 1);
}

/** The prompt of the first question: "Choose which of the opponent's creatures attack." */
export function chooseAttackersPrompt(
  attackingPlayer: SeatId,
  viewer: SeatId,
  seatCount: number,
): string {
  return `Choose which of ${midPossessiveOf(attackingPlayer, viewer, seatCount)} creatures attack.`;
}

/** The prompt of the second question: "The opponent chose your attackers: choose what each attacks." */
export function chosenAttackersPrompt(chosenBy: SeatId, viewer: SeatId, seatCount: number): string {
  return `${startNameOf(chosenBy, viewer, seatCount)} chose your attackers: choose what each attacks.`;
}

/**
 * The detail line of the first question (the second one reads like an ordinary declaration): what to click, how many are chosen, and who
 * says what each attacks. `required` is the sentence about creatures that must attack, when there is one.
 */
export function chooseAttackersDetail(args: {
  readonly chosen: number;
  readonly mustAttackWithOne: boolean;
  readonly required: string | null;
  readonly attackingPlayer: SeatId;
  readonly viewer: SeatId;
  readonly seatCount: number;
  readonly targetsAgain: boolean;
}): string {
  const head =
    args.chosen === 0
      ? args.mustAttackWithOne
        ? 'At least one creature must attack if able. Click a creature to choose it.'
        : 'Click the creatures that attack.'
      : `${plural(args.chosen, 'creature')} attacking.${args.required === null ? '' : ` ${args.required}`}`;
  return args.targetsAgain
    ? `${head} ${startNameOf(args.attackingPlayer, args.viewer, args.seatCount)} chooses what each attacks.`
    : head;
}
