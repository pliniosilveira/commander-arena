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

/**
 * `condition.revealed-or-controlled`: "you revealed a Dragon card or controlled a Dragon as you cast ~" (Orator of Ojutai; CR 601.2b, 603.4): the optional reveal of the spell's own
 * additional cost, or a permanent of the same kind controlled as the spell was cast. The engine's `revealedOrControlledAsCast`, which `validateCard` ties to that cost. Not read: two
 * different kinds, "a card" alone, a plural, another object's casting ("as you cast it") or the negative.
 */
export const CONDITION_REVEALED_OR_CONTROLLED = defineRule<IrCondition>({
  id: 'condition.revealed-or-controlled',
  family: 'condition',
  leading: ['you'],
  cites: [
    'CR 118.8 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'you revealed a Dragon card or controlled a Dragon as you cast ~',
    'you revealed an Elf card or controlled an Elf as you cast ~',
  ],
  rejects: [
    'you revealed a Dragon card as you cast ~',
    'you controlled a Dragon as you cast ~',
    'you revealed a Dragon card or controlled an Elf as you cast ~',
    'you revealed a Dragon card or control a Dragon as you cast ~',
    'you revealed a Dragon card or controlled a Dragon as you cast it',
    'you revealed a Dragon card or controlled a Dragon',
    'you revealed a dragon card or controlled a dragon as you cast ~',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you revealed an? (\p{Lu}[\p{L}'’-]*) card or controlled an? \1 as you cast ~(?![\p{L}\p{N}])/u,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'revealedOrControlledAsCast', subtype: r.value[1] ?? '' },
        span: { start: pos, end: r.pos },
        rule: 'condition.revealed-or-controlled',
      },
      pos: r.pos,
    };
  },
});
