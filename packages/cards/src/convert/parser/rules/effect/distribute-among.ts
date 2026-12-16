/**
 * Effect rule of Vastwood Hydra: "distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of creatures you control" (CR 608.2d, 122.6).
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCounterSpec, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const COUNTER_NAME = /[+-]\d+\/[+-]\d+|[a-z]+/i;

const counterSpec = (rule: string) =>
  map(
    spanned(pattern(COUNTER_NAME)),
    ({ value, span }): IrCounterSpec => ({
      kind: 'counterSpec',
      name: value[0].toLowerCase(),
      span,
      rule,
    }),
  );

/**
 * `effect.distribute-counters-among`: "distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of creatures you control" or "distribute
 * three +1/+1 counters among any number of creatures you control" (CR 608.2d: with no target the amount and the division are the player's choice as the effect is applied, each
 * object chosen receiving at least one; CR 122.6: counters put on an object). The number is a count the sentence states ("equal to ...", `amount.equal-to`) or a number, read as
 * the effect runs (CR 608.2h). The objects are a plural group with no determiner ("creatures you control") after "any number of": nothing is announced when the ability goes on the stack.
 * Not read: a division among targets (`effect.distribute-counters`: the division is announced with the targets, CR 601.2d), "among creatures you control" with no "any number of",
 * "X" or "that many", the singular "counter", "equal to" without "a number of", or anything after the sentence.
 */
export const EFFECT_DISTRIBUTE_COUNTERS_AMONG = defineRule<Clauses>({
  id: 'effect.distribute-counters-among',
  family: 'effect',
  leading: ['distribute'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 122.6 (Counters)',
    'CR 601.2d (Casting Spells)',
  ],
  examples: [
    'distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of creatures you control',
    'distribute three +1/+1 counters among any number of creatures you control',
    'distribute 2 +1/+1 counters among any number of creatures you control',
    'distribute a number of +1/+1 counters equal to the amount of life you gained this turn among any number of creatures you control',
    // No controller said: any creature on the battlefield may get them.
    'distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of creatures',
  ],
  rejects: [
    'distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of target creatures you control',
    'distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among creatures you control',
    'distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of creature you control',
    'distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of other creatures you control',
    'distribute a number of +1/+1 counters among any number of creatures you control',
    'distribute equal to the number of +1/+1 counters on ~ among any number of creatures you control',
    'distribute X +1/+1 counters among any number of creatures you control',
    'distribute that many +1/+1 counters among any number of creatures you control',
    'distribute three +1/+1 counter among any number of creatures you control',
    'distribute three counters among any number of creatures you control',
    'distribute three +1/+1 counters among any number of creatures you control and draw a card',
  ],
  parse: single(
    'effect.distribute-counters-among',
    sequence(
      literal('distribute '),
      choice(
        map(
          sequence(
            literal('a number of '),
            counterSpec('effect.distribute-counters-among'),
            literal(' counters '),
            family<IrAmount>('amount', { only: ['amount.equal-to'] }),
          ),
          ([, counter, , count]) => ({ counter, count }),
        ),
        map(
          sequence(
            family<IrAmount>('amount', { only: ['amount.number'] }),
            literal(' '),
            counterSpec('effect.distribute-counters-among'),
            literal(' counters'),
          ),
          ([count, , counter]) => ({ counter, count }),
        ),
      ),
      literal(' among any number of '),
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
    ),
    ([, { counter, count }, , among]) => ({
      verb: 'distributeCountersAmong',
      args: { count, counter, among },
    }),
  ),
});

export const DISTRIBUTE_AMONG_EFFECT_RULES = [EFFECT_DISTRIBUTE_COUNTERS_AMONG];
