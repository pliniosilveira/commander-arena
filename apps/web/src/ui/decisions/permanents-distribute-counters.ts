/**
 * The question of "distribute a number of +1/+1 counters ... among any number of creatures you control" (CR 608.2d, Vastwood Hydra) that the engine asks as a `choosePermanent` of
 * purpose 'distributeCounters': which creature gets the next counter, asked once for each counter while more than one creature could take it. The words read the decision and the
 * objects it names and nothing else. No new dialog kind: the creature is chosen on the board; the engine stays the judge of every answer. Pure.
 */
import type { ChoosePermanentDecision, ObjectId } from '@commander-arena/engine';
import { type Index, nameOf, stackName } from './lookup';

/** True for the choice of the creature that gets the next counter. */
export function isDistributeCounters(decision: Pick<ChoosePermanentDecision, 'purpose'>): boolean {
  return decision.purpose === 'distributeCounters';
}

/** "Distribute counters: choose the creature that gets the next one (Vastwood Hydra)." */
export function distributeCountersPrompt(
  decision: Pick<ChoosePermanentDecision, 'source'>,
  index: Index,
): string {
  return `Distribute counters: choose a creature to get the next counter (${stackName(index, decision.source)}).`;
}

/** The badge on the chosen creature. */
export const DISTRIBUTE_COUNTERS_BADGE = 'Gets a counter';

/** The title of its dock panel. */
export const DISTRIBUTE_COUNTERS_TITLE = 'Distribute counters';

/** The bar's second line: what a click does. */
export function distributeCountersDetail(chosen: readonly ObjectId[], index: Index): string {
  const [one] = chosen;
  return one === undefined
    ? 'Click a creature to give it the next counter. You are asked again for each counter left.'
    : `${nameOf(index, one)} gets the next counter. Click it again to take it back.`;
}
