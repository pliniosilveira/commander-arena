import { literal, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.adapt`: "Adapt 4" (CR 701.46a: "If this permanent has no +1/+1 counters on it, put N +1/+1 counters on it"; Pteramander). The engine's `adapt`. The number is a digit count or a count word. Not read: no number, "adapt X" (nobody announces an X for it), "you adapt 4", another count word.
 */
export const EFFECT_ADAPT = defineRule<Clauses>({
  id: 'effect.adapt',
  family: 'effect',
  leading: ['adapt'],
  cites: ['CR 701.46a (Adapt)', 'CR 122.1b (Counters)'],
  examples: ['adapt 4', 'adapt 2', 'adapt two'],
  rejects: ['adapt', 'adapt X', 'adapts 4', 'you adapt 4', 'adapt 4 times'],
  parse: single(
    'effect.adapt',
    sequence(literal('adapt '), family<IrArg>('amount', { only: ['amount.number'] })),
    ([, count]) => ({ verb: 'adapt', args: { count } }),
  ),
});

/**
 * `effect.adapt-as-though-fresh`: "The next time target creature adapts this turn, it adapts as though it had no +1/+1 counters on it" (Biomancer's Familiar; CR 701.46a). Not read: another
 * subject, another counter, another duration.
 */
export const EFFECT_ADAPT_AS_THOUGH_FRESH = defineRule<Clauses>({
  id: 'effect.adapt-as-though-fresh',
  family: 'effect',
  leading: ['the'],
  cites: ['CR 701.46a (Adapt)', 'CR 514.2 (Cleanup Step)'],
  examples: [
    'the next time target creature adapts this turn, it adapts as though it had no +1/+1 counters on it',
  ],
  rejects: [
    'the next time target creature adapts, it adapts as though it had no +1/+1 counters on it',
    'the next time ~ adapts this turn, it adapts as though it had no +1/+1 counters on it',
    'the next time target creature adapts this turn, it adapts as though it had no -1/-1 counters on it',
  ],
  parse: single(
    'effect.adapt-as-though-fresh',
    sequence(
      // Looked at first, so that another "the next time" wording that stops does not name this rule.
      pattern(/(?=the next time [^.]* adapts )/iu),
      literal('the next time '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' adapts this turn, it adapts as though it had no +1/+1 counters on it'),
    ),
    ([, , creature]) => ({ verb: 'adaptAsThoughFresh', args: { creature } }),
  ),
});

export const ADAPT_EFFECT_RULES = [EFFECT_ADAPT, EFFECT_ADAPT_AS_THOUGH_FRESH];
