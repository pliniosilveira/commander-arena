/**
 * The additional cost "you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way" (Frenzied
 * Metabolism; CR 118.8, 601.2b, 601.2f, 122.1): what the face lists and how many counters the caster could remove. The question and the removal are in `rules/cast-remove-counters.ts`,
 * the reduction of the total cost in `rules/cast-cost.ts`.
 */
import type { Cost } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { removalCounters } from './remove-counters-candidates';

export type RemoveCountersReduction = Extract<Cost, { kind: 'removeCountersReduction' }>;

/** The optional counter-removing cost of the face's additional costs, or null when it has none. */
export function removeCountersReductionOf(face: CardFace | null): RemoveCountersReduction | null {
  for (const c of face?.additionalCosts ?? []) if (c.kind === 'removeCountersReduction') return c;
  return null;
}

/**
 * How many counters of the cost's kind `seat` controls among the permanents it names (CR 122.1), the most the caster could remove. `spell` is the card or spell being cast: it is no
 * permanent, so it never counts itself.
 */
export function removableCounters(
  state: GameState,
  seat: SeatId,
  spell: ObjectId,
  cost: RemoveCountersReduction,
): number {
  return removalCounters(state, seat, spell, cost.among, cost.counter).total;
}
