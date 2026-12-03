/**
 * Effect rule of the keyword action bolster (CR 701.39a): "bolster 2". The engine runs `bolster` (`rules/bolster.ts`).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

const COUNT = family<IrArg>('amount', { only: ['amount.number', 'amount.x'] });

const ID = 'effect.bolster';

/**
 * `effect.bolster`: "bolster 2", "bolster X" (CR 701.39a: choose a creature you control with the least toughness or tied for least toughness among creatures you control; put
 * N +1/+1 counters on that creature). N is a number or X. The engine's `bolster`.
 */
export const EFFECT_BOLSTER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['bolster'],
  cites: ['CR 701.39a (Bolster)'],
  examples: ['bolster 2', 'Bolster 1', 'bolster X', 'bolster three'],
  rejects: [
    'bolster',
    'bolster 2 times',
    'bolstered 2',
    'bolster the creature 2',
    'bolster minus 1',
    'bolster 2 creatures',
  ],
  parse: single(
    ID,
    sequence(literal('bolster '), COUNT, pattern(/(?![\p{L}\p{N}])/u)),
    ([, count]) => ({ verb: 'bolster', args: { count } }),
  ),
});

export const BOLSTER_EFFECT_RULES = [EFFECT_BOLSTER].map(quietly);
