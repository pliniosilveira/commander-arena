/**
 * "It endures 2", "it endures X" (CR 701.63 Endure): the permanent's controller puts that many +1/+1 counters on it or creates a Spirit token of that size. The subject is the
 * permanent the text is about ("it", "~"). Not read: "endure" said of a player or of a group.
 */
import { literal, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_ENDURE = defineRule<Clauses>({
  id: 'effect.endure',
  family: 'effect',
  leading: ['it', '~'],
  cites: ['CR 701.63a (Endure)', 'CR 701.63b (Endure)'],
  examples: ['it endures 2', 'it endures X', '~ endures 1'],
  rejects: ['it endures', 'it endure 2', 'it endures two counters', 'you endure 2'],
  parse: single(
    'effect.endure',
    sequence(
      family<IrNoun>('noun', { only: ['noun.it', 'noun.self'] }),
      literal(' endures '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
    ),
    ([objects, , count]) => ({ verb: 'endure', args: { objects, count } }),
  ),
});

export const ENDURE_EFFECT_RULES = [EFFECT_ENDURE];
