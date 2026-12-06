/**
 * The condition of a spell cast for its madness cost (CR 702.35a, 118.9, 608.2c): "~'s madness cost was paid", read after the "if" of a sentence of a spell
 * (Avacyn's Judgment: "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead.").
 * The engine reads it from the spell (`castForAlternative` of `madness`).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.madness-cost-paid`: "~'s madness cost was paid" (the card's own name, or "this spell" before normalization). Not read: another object ("that spell's"), "its madness cost was
 * paid" (nothing says which object), another cost ("~'s kicker cost was paid"), the negative or a plural.
 */
export const CONDITION_MADNESS_COST_PAID = defineRule<IrCondition>({
  id: 'condition.madness-cost-paid',
  family: 'condition',
  leading: ["~'s", '~’s'],
  cites: [
    'CR 702.35a (Madness)',
    'CR 118.9 (Alternative Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ["~'s madness cost was paid", '~’s madness cost was paid'],
  rejects: [
    "~'s madness cost was not paid",
    "that spell's madness cost was paid",
    'its madness cost was paid',
    "~'s madness costs were paid",
    "~'s kicker cost was paid",
    "~'s madness cost was paid.",
    "~'s madness cost",
    '~ madness cost was paid',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/~['’]s madness cost was paid(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'madnessCostPaid' },
        span,
        rule: 'condition.madness-cost-paid',
      },
      pos: r.pos,
    };
  },
});
