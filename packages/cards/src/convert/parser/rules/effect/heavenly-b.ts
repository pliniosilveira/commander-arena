/**
 * Effects of the Heavenly Inferno deck (issue 220, group B): "sacrifice ~ at the beginning of the next end step" (Dragon Whelp).
 */
import { fail, pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.sacrifice-self-at-end-step';

/** Succeeds when the text from here on is the end of the sentence (a period or the end of the text). */
const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^(?:\.|$)/u.test(ctx.text.slice(pos));

/**
 * `effect.sacrifice-self-at-end-step`: "sacrifice ~ at the beginning of the next end step" (CR 603.7, 603.7c, 701.21a): a delayed ability about the permanent with the
 * ability. Not read: "it" (`effect.end-step-made-tokens`), another object, "your next end step", another verb, more words after it.
 */
export const EFFECT_SACRIFICE_SELF_AT_END_STEP = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['sacrifice'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 701.21a (Sacrifice)',
  ],
  examples: [
    'sacrifice ~ at the beginning of the next end step',
    'Sacrifice ~ at the beginning of the next end step',
  ],
  rejects: [
    'sacrifice it at the beginning of the next end step',
    'sacrifice ~ at the beginning of your next end step',
    'sacrifice ~ at the beginning of the next upkeep',
    'exile ~ at the beginning of the next end step',
    'sacrifice ~ at the beginning of the next end step and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`sacrifice ~ at the beginning of the next end step${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(RULE, 'sacrificeSelfAtEndStep', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const HEAVENLY_B_EFFECT_RULES = [EFFECT_SACRIFICE_SELF_AT_END_STEP];
