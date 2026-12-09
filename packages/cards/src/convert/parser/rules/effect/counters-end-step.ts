/**
 * Effect rule of Foe-Razer Regent (deck support issue 157): counters put on a permanent at the beginning of the next end step.
 *
 * - `effect.add-counters-at-end-step`: "put two +1/+1 counters on it at the beginning of the next end step" (CR 603.7, 603.7c, 122.6): the instruction `effect.add-counters` reads, made a delayed
 *   triggered ability of the controller about the permanent it names. The lowering of the sentences reads it where the engine can bind that permanent ("it" of a trigger about a
 *   permanent) and refuses it anywhere else.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.add-counters-at-end-step';

/** `effect.add-counters-at-end-step`: "put N counters on it" and "at the beginning of the next end step", ending the sentence. */
export const EFFECT_ADD_COUNTERS_AT_END_STEP = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put', 'you'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    'put two +1/+1 counters on it at the beginning of the next end step',
    'put a +1/+1 counter on it at the beginning of the next end step',
    'put a +1/+1 counter on ~ at the beginning of the next end step',
  ],
  rejects: [
    'put two +1/+1 counters on it',
    'put two +1/+1 counters on it at the beginning of your next end step',
    'put two +1/+1 counters on it at the beginning of the next end step and draw a card',
    'put two +1/+1 counters on it at the beginning of the next upkeep',
    'put two +1/+1 counters on it at the beginning of the next end',
    'at the beginning of the next end step',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        family<Clauses>('effect', { only: ['effect.add-counters'] }),
        literal(' at the beginning of the next end step'),
        pattern(/(?![\p{L}\p{N}])/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [inner] = r.value.value[0];
    if (inner === undefined || r.value.value[0].length !== 1) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(ID, 'addCountersAtEndStep', inner.args, r.value.span)],
      pos: r.pos,
    };
  },
});

export const COUNTERS_END_STEP_EFFECT_RULES = [EFFECT_ADD_COUNTERS_AT_END_STEP].map(quietly);
