/**
 * The condition of a spell or a permanent that was cast for its madness cost (CR 702.35a, 118.9, 608.2c): "~'s madness cost was paid", read after the "if" of a sentence of a spell
 * (Avacyn's Judgment: "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead.") and "its madness cost was paid",
 * the intervening "if" of the enters trigger of the permanent itself (Grave Scrabbler). The engine reads it from the spell, or from the permanent that came from it
 * (`castForAlternative` of `madness`).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.madness-cost-paid`: "~'s madness cost was paid" (the card's own name, or "this spell" before normalization, in a spell) and "its madness cost was paid" (the permanent of its own
 * enters trigger). Not read: another object ("that spell's"), another cost ("~'s kicker cost was paid"), the negative or a plural.
 */
export const CONDITION_MADNESS_COST_PAID = defineRule<IrCondition>({
  id: 'condition.madness-cost-paid',
  family: 'condition',
  leading: ['its', "~'s", '~’s'],
  cites: [
    'CR 702.35a (Madness)',
    'CR 118.9 (Alternative Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ["~'s madness cost was paid", '~’s madness cost was paid', 'its madness cost was paid'],
  rejects: [
    "~'s madness cost was not paid",
    "that spell's madness cost was paid",
    'its madness cost was not paid',
    'its madness costs were paid',
    'its kicker cost was paid',
    "~'s madness costs were paid",
    "~'s kicker cost was paid",
    "~'s madness cost was paid.",
    "~'s madness cost",
    '~ madness cost was paid',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/(its|~['’]s) madness cost was paid(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'madnessCostPaid', who: r.value[1]?.toLowerCase() === 'its' ? 'it' : 'self' },
        span,
        rule: 'condition.madness-cost-paid',
      },
      pos: r.pos,
    };
  },
});
