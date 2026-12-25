/**
 * Condition of the From Cute to Brute deck, group F2 (Cosima, God of the Voyage): "~ is exiled" (CR 113.6b, 603.4), the intervening "if" of an ability a card in exile has.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `condition.this-exiled`: "~ is exiled", "this card is exiled" (CR 113.6b, 603.4, 400.7): the card the text belongs to is in exile, read from the card itself as the event happens and again as
 * the ability resolves (once the card leaves exile it is another object). The engine's `thisExiled`, which the lowering of a triggered ability accepts as its intervening "if" and then makes
 * an ability that works from exile. Not read: another card ("that card is exiled"), a negation, a past tense, "exiled" with more words after it ("exiled with", "exiled this turn").
 */
export const CONDITION_THIS_EXILED = defineRule<IrCondition>({
  id: 'condition.this-exiled',
  family: 'condition',
  leading: ['~', 'this'],
  cites: ['CR 113.6b (Abilities)', 'CR 603.4 (Handling Triggered Abilities)', 'CR 400.7 (General)'],
  examples: ['~ is exiled', 'this card is exiled'],
  rejects: [
    '~ is not exiled',
    '~ isn’t exiled',
    '~ was exiled',
    '~ is exiled with a time counter on it',
    '~ is exiled and you control a Mountain',
    '~ is exiled or in your hand',
    'this creature is exiled',
    'that card is exiled',
    'it is exiled',
    '~ is in exile',
    '~ is suspended',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/(?:~|this card) is exiled(?![\p{L}\p{N}])(?! or )(?! and )(?! with)(?! this)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisExiled' },
        span: r.value.span,
        rule: 'condition.this-exiled',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.this-exiled-with-counter`: "this card is exiled with a scream counter on it" (All Hallow's Eve; CR 113.6b, 122.1, 603.4): `thisExiled` and at least one counter of that kind on the
 * card. Not read: a number of counters, "counters" of no kind, another card.
 */
export const CONDITION_THIS_EXILED_WITH_COUNTER = defineRule<IrCondition>({
  id: 'condition.this-exiled-with-counter',
  family: 'condition',
  leading: ['~', 'this'],
  cites: [
    'CR 113.6b (Abilities)',
    'CR 122.1 (Counters)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'this card is exiled with a scream counter on it',
    '~ is exiled with a time counter on it',
  ],
  rejects: [
    '~ is exiled with a counter on it',
    '~ is exiled with two scream counters on it',
    '~ is exiled with a scream counter',
    'that card is exiled with a scream counter on it',
    '~ is not exiled with a scream counter on it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/(?:~|this card) is exiled with an? ([a-z]+) counter on it(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisExiled', counter: (r.value.value[1] ?? '').toLowerCase() },
        span: r.value.span,
        rule: 'condition.this-exiled-with-counter',
      },
      pos: r.pos,
    };
  },
});

export const COSIMA_F2_CONDITION_RULES = [
  CONDITION_THIS_EXILED,
  CONDITION_THIS_EXILED_WITH_COUNTER,
];
