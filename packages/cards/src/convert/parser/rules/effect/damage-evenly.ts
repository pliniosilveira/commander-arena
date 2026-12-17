/**
 * `effect.damage-divided-evenly`: "~ deals X damage divided evenly, rounded down, among any number of targets" (Fireball; CR 608.2b, 107.1a, 115.4): the damage is divided as the
 * spell resolves, not as it is cast (no choice is made), among the targets still legal then, each dealt the same share, rounded down. The engine's `dealDamage` with `dividedEvenly`.
 * Not read: "it" as the source, rounding up, another group of targets, a number of targets.
 */
import { literal, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_DAMAGE_DIVIDED_EVENLY = defineRule<Clauses>({
  id: 'effect.damage-divided-evenly',
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 107.1a (Numbers and Symbols)',
    'CR 115.4 (Targets)',
  ],
  examples: [
    '~ deals X damage divided evenly, rounded down, among any number of targets',
    '~ deals 6 damage divided evenly, rounded down, among any number of targets',
  ],
  rejects: [
    '~ deals X damage divided evenly, rounded up, among any number of targets',
    '~ deals X damage divided evenly among any number of targets',
    '~ deals X damage divided evenly, rounded down, among any number of target creatures',
    '~ deals X damage divided evenly, rounded down, among up to two targets',
  ],
  parse: single(
    'effect.damage-divided-evenly',
    sequence(
      literal('~ deals '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
      literal(' damage divided evenly, rounded down, among '),
      family<IrNoun>('noun', { only: ['noun.any-number-of-targets'] }),
    ),
    ([, amount, , to]) => ({ verb: 'dealDamageEvenly', args: { amount, to } }),
  ),
});
