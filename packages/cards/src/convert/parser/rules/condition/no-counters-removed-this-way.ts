/**
 * "If no counters were removed this way" (Bounty of the Luxa): what the removal of counters before it in the same text did. What the engine can run is the lowering's business
 * (`lower/conditions.ts`).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.no-counters-removed-this-way`: "no counters were removed this way" (CR 608.2c: what the instruction before it did; CR 122.1: counters come off a permanent as they are removed;
 * a permanent that has none, or that has left the battlefield, loses none). The engine's `not` of `thisWayAtLeast` `countersRemoved` 1, only after a removal of counters in the same text,
 * which the validation of the card checks. Not read: "no counter was removed", another player's counters, the positive "counters were removed this way", "that way", "this turn", the past
 * perfect.
 */
export const CONDITION_NO_COUNTERS_REMOVED_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.no-counters-removed-this-way',
  family: 'condition',
  leading: ['no'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 122.1 (Counters)'],
  examples: ['no counters were removed this way', 'No counters were removed this way'],
  rejects: [
    'no counter was removed this way',
    'no counters were removed',
    'no counters were removed this turn',
    'no counters were removed that way',
    'no counters were put on it this way',
    'no counters have been removed this way',
    'no counters were removed this wayward',
    'counters were removed this way',
    'no cards were removed this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/no counters were removed this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'noCountersRemovedThisWay' },
        span: { start: pos, end: r.pos },
        rule: 'condition.no-counters-removed-this-way',
      },
      pos: r.pos,
    };
  },
});

export const NO_COUNTERS_REMOVED_CONDITION_RULES = [CONDITION_NO_COUNTERS_REMOVED_THIS_WAY];
