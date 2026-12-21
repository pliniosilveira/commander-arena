/**
 * `effect.for-each-discard-unless-sacrifice`: "For each card drawn this way, discard a card unless you sacrifice a permanent." (Read the Runes; CR 701.9, 701.21a, 608.2c, 608.2d): for each
 * thing the count before the comma counts, the controller discards a card unless they sacrifice a permanent of the kind instead. The rulings say how it is done: the player first sacrifices
 * as many of those permanents as they like (none, up to the count), then discards the rest of the count. The lowering is `lower/discard-unless-sacrifice.ts`. Only a count said first with
 * a comma, "discard a card", and "you" sacrificing one permanent of a kind. Not read: "discard two cards", another player, "unless you pay", a comma-less count.
 */
import { literal, quiet, sequence } from '../../combinators';
import type { IrAmount, IrArg, IrNoun } from '../../ir/types';
import { FOR_EACH_AMOUNTS } from '../amount/kicked';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.for-each-discard-unless-sacrifice';

export const EFFECT_FOR_EACH_DISCARD_UNLESS_SACRIFICE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 701.9 (Discard)',
    'CR 701.21a (Sacrifice)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each card drawn this way, discard a card unless you sacrifice a permanent',
    'for each card drawn this way, discard a card unless you sacrifice a creature',
  ],
  rejects: [
    'for each card drawn this way discard a card unless you sacrifice a permanent',
    'for each card drawn this way, discard two cards unless you sacrifice a permanent',
    'for each card drawn this way, discard a card unless you pay {1}',
    'for each card drawn this way, target player discards a card unless you sacrifice a permanent',
    'for each card drawn this way, discard a card unless you sacrifice target permanent',
    'for each card drawn this way, discard a card unless you sacrifice ~',
    'for each card drawn this way, discard a card',
  ],
  parse: single(
    ID,
    sequence(
      // Quiet: a count the rules do not read stops where the older rules stop (at "For each").
      quiet(family<IrAmount>('amount', { only: FOR_EACH_AMOUNTS })),
      literal(', discard a card unless you sacrifice '),
      family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
    ),
    ([count, , objects]) => ({
      verb: 'discardUnlessSacrifice',
      args: { count: count as IrArg, objects },
    }),
  ),
});

export const DISCARD_UNLESS_SACRIFICE_EFFECT_RULES = [EFFECT_FOR_EACH_DISCARD_UNLESS_SACRIFICE];
