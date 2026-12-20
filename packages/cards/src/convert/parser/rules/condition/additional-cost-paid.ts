/**
 * The condition of a spell whose additional cost was paid (CR 118.8, 601.2b, 701.68a): "~'s additional cost was paid", read after the "if" of a sentence of a spell
 * ("Exile the top two cards of your library. If this spell's additional cost was paid, exile the top three cards instead."). The engine reads it from the spell
 * (`additionalCostPaid`); the only additional cost it tells apart is the optional blight of the face ("you may blight 1").
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.additional-cost-paid`: "~'s additional cost was paid" (the card's own name, or "this spell" before normalization). Not read: another object ("that spell's"),
 * "its additional cost was paid" (nothing says which object), a cost named by kind ("its kicker cost was paid"), the negative, or a plural ("additional costs").
 */
export const CONDITION_ADDITIONAL_COST_PAID = defineRule<IrCondition>({
  id: 'condition.additional-cost-paid',
  family: 'condition',
  leading: ["~'s", '~’s'],
  cites: ['CR 118.8 (Costs)', 'CR 601.2b (Casting Spells)', 'CR 701.68a (Blight)'],
  examples: ["~'s additional cost was paid", '~’s additional cost was paid'],
  rejects: [
    "~'s additional cost was not paid",
    "that spell's additional cost was paid",
    'its additional cost was paid',
    "~'s additional costs were paid",
    "~'s kicker cost was paid",
    "~'s additional cost was paid.",
    "~'s additional cost",
    '~ additional cost was paid',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/~['’]s additional cost was paid(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'additionalCostPaid' },
        span,
        rule: 'condition.additional-cost-paid',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.beheld`: "a Dragon was beheld" (Dispelling Exhale, Osseous Exhale; CR 701.4, 118.8): the optional behold of the spell's own additional cost ("you may behold a Dragon") was
 * paid. The engine reads it from the spell (`additionalCostPaid`, which `validateCard` ties to a face with an optional additional cost); the words name the quality of that cost, which
 * is the only way the spell beholds. Not read: the negative, a plural, a quality that is not one capitalized type ("a red creature"), or another tense.
 */
export const CONDITION_BEHELD = defineRule<IrCondition>({
  id: 'condition.beheld',
  family: 'condition',
  leading: ['a', 'an'],
  cites: ['CR 701.4 (Behold)', 'CR 118.8 (Costs)'],
  examples: ['a Dragon was beheld', 'an Elf was beheld'],
  rejects: [
    "a Dragon wasn't beheld",
    'a Dragon was not beheld',
    'two Dragons were beheld',
    'a red creature was beheld',
    'a Dragon is beheld',
    'a dragon was beheld',
    'a Dragon was beheld this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/an? \p{Lu}[\p{L}'’-]* was beheld(?![\p{L}\p{N}])(?! this)/u)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'additionalCostPaid' },
        span: { start: pos, end: r.pos },
        rule: 'condition.beheld',
      },
      pos: r.pos,
    };
  },
});
