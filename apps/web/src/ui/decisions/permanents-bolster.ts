/**
 * The question of bolster that the engine asks as a `choosePermanent`: "Choose a creature you control with the least toughness or tied for least toughness. Put N +1/+1
 * counters on that creature" (`bolster`, CR 701.39a), asked when two or more creatures are tied. The words read the decision and the objects it names and nothing else. No
 * new dialog kind: the creature is chosen on the board, as for any other choice of permanents; the engine stays the judge of every answer. Pure.
 */
import type { ChoosePermanentDecision, ObjectId } from '@commander-arena/engine';
import { type Index, nameOf, stackName } from './lookup';

/** True for the choice of the creature that gets the counters. */
export function isBolster(decision: Pick<ChoosePermanentDecision, 'purpose'>): boolean {
  return decision.purpose === 'bolster';
}

/** "Bolster: choose a creature tied for least toughness to put the +1/+1 counters on (Elite Scaleguard)." */
export function bolsterPrompt(
  decision: Pick<ChoosePermanentDecision, 'source'>,
  index: Index,
): string {
  return `Bolster: choose a creature tied for the least toughness to put the +1/+1 counters on (${stackName(index, decision.source)}).`;
}

/** The badge on the chosen creature. */
export const BOLSTER_BADGE = 'Bolstered';

/** The title of its dock panel. */
export const BOLSTER_TITLE = 'Bolster: choose a creature';

/** The bar's second line: what a click does. */
export function bolsterDetail(chosen: readonly ObjectId[], index: Index): string {
  const [one] = chosen;
  return one === undefined
    ? 'Click one of the creatures with the least toughness to put the +1/+1 counters on it.'
    : `${nameOf(index, one)} will get the +1/+1 counters. Click it again to take it back.`;
}
