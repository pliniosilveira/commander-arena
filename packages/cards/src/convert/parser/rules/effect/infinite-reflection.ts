/**
 * `effect.each-other-nontoken-becomes-copy-of-host`: "each other nontoken creature you control becomes a copy of that creature" (Infinite Reflection; CR 707.2, 613.2a, 611.2a: a
 * layer 1 effect with no duration). "That creature" is the one the trigger's source entered attached to, which the lowering checks. Not read: a duration, an exception, "each creature".
 */
import { fail, pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_EACH_OTHER_NONTOKEN_BECOMES_COPY = defineRule<Clauses>({
  id: 'effect.each-other-nontoken-becomes-copy-of-host',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: ['each other nontoken creature you control becomes a copy of that creature'],
  rejects: [
    'each nontoken creature you control becomes a copy of that creature',
    'each other creature you control becomes a copy of that creature',
    'each other nontoken creature becomes a copy of that creature',
    'each other nontoken creature you control becomes a copy of enchanted creature',
    'each other nontoken creature you control becomes a copy of that creature until end of turn',
    'each other nontoken creature you control becomes a copy of that creature, except it has haste',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.each-other-nontoken-becomes-copy-of-host';
    const r = spanned(
      pattern(
        /each other nontoken creature you control becomes a copy of that creature(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'eachOtherNontokenBecomesCopyOfHost', {}, r.value.span)],
      pos: r.pos,
    };
  },
});
