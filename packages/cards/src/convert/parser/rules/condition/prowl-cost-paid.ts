/**
 * The condition of a spell or a permanent that was cast for its prowl cost (CR 702.76a, 118.9, 608.2c; Latchkey Faerie, Notorious Throng): "its prowl cost was paid" and
 * "~'s prowl cost was paid". The engine reads it from the spell, or from the permanent that came from it (`castForAlternative` of `prowl`).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.prowl-cost-paid`: "its prowl cost was paid" (the intervening "if" of the enters trigger of the permanent itself) and "~'s prowl cost was paid" (the card's own name, or
 * "this spell" before normalization, in a spell). Not read: another object ("that spell's"), another cost ("its evoke cost was paid"), the negative, a plural.
 */
export const CONDITION_PROWL_COST_PAID = defineRule<IrCondition>({
  id: 'condition.prowl-cost-paid',
  family: 'condition',
  leading: ['its', "~'s", '~’s'],
  cites: [
    'CR 702.76a (Prowl)',
    'CR 118.9 (Alternative Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['its prowl cost was paid', "~'s prowl cost was paid", '~’s prowl cost was paid'],
  rejects: [
    'its prowl cost was not paid',
    "that spell's prowl cost was paid",
    'its prowl costs were paid',
    'its evoke cost was paid',
    "~'s prowl cost was paid.",
    'prowl cost was paid',
    'its prowl cost',
    "~'s prowl",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/(its|~['’]s) prowl cost was paid(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'prowlCostPaid', who: r.value[1]?.toLowerCase() === 'its' ? 'it' : 'self' },
        span: { start: pos, end: r.pos },
        rule: 'condition.prowl-cost-paid',
      },
      pos: r.pos,
    };
  },
});
