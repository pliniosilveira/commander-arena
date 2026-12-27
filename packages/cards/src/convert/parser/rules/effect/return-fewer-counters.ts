/**
 * Effect rule of Nine-Lives Familiar: "return it to the battlefield with one fewer revival counter on it at the beginning of the next end step" (CR 603.7, 603.10a, 122.6).
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^\.?(?:$|\s)/u.test(ctx.text.slice(pos));

const ID = 'effect.return-with-one-fewer-counter';

/**
 * `effect.return-with-one-fewer-counter`: "Return it to the battlefield with one fewer revival counter on it at the beginning of the next end step." (Nine-Lives Familiar; CR 603.7,
 * 603.7c, 603.10a, 110.2a, 122.6): in a dies trigger, a delayed triggered ability that returns the card with one counter of the kind fewer than the creature had. Not read: another number,
 * "your next end step", "under its owner's control", another object, more words.
 */
export const EFFECT_RETURN_WITH_ONE_FEWER_COUNTER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.10a (Leaves-the-Battlefield Abilities)',
    'CR 110.2a (Permanents)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    'return it to the battlefield with one fewer revival counter on it at the beginning of the next end step',
  ],
  rejects: [
    'return it to the battlefield with two fewer revival counters on it at the beginning of the next end step',
    'return it to the battlefield with one fewer revival counter on it at the beginning of your next end step',
    'return it to the battlefield with one fewer revival counter on it',
    'return ~ to the battlefield with one fewer revival counter on it at the beginning of the next end step',
    'return it to the battlefield with one fewer revival counter on it at the beginning of the next end step and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /return it to the battlefield with one fewer ([a-z]+) counter on it at the beginning of the next end step(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    const kind = (r.value.value[1] as string).toLowerCase();
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'returnOneFewerCounter',
          { counter: { kind: 'counterSpec', name: kind, span, rule: ID } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const RETURN_FEWER_COUNTERS_EFFECT_RULES = [EFFECT_RETURN_WITH_ONE_FEWER_COUNTER].map(
  quietly,
);
