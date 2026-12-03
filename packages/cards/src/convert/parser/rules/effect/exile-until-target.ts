/**
 * `effect.exile-until-target-leaves`: "Exile target creature or enchantment you don't control until target enchantment you control leaves the battlefield" (Calix, Destiny's Hand; CR 610.3,
 * 115.1, 601.2c: both are targets chosen as the ability goes on the stack, the first is exiled and the second is the permanent whose leaving ends the exile). The engine's `exile` with
 * `until` `targetLeaves`. A rule of its own, and quiet, so the words of the other exile rules keep stopping where they always did. Not read: a count or "up to" on either target, another end
 * ("until end of turn", "until ~ leaves"), a second target that is not a permanent.
 */
import { literal, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

/** One target permanent: no "up to", no count, not plural. */
const ONE_TARGET = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (noun) => !noun.upTo && !noun.plural && noun.count === undefined,
);

export const EFFECT_EXILE_UNTIL_TARGET_LEAVES = defineRule<Clauses>({
  id: 'effect.exile-until-target-leaves',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 610.3 (Duration of Continuous Effects)',
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 406.1 (Exile)',
  ],
  examples: [
    "exile target creature or enchantment you don't control until target enchantment you control leaves the battlefield",
    'exile target creature an opponent controls until target artifact you control leaves the battlefield',
    'exile target nonland permanent until target enchantment you control leaves the battlefield',
  ],
  rejects: [
    'exile target creature until ~ leaves the battlefield',
    'exile target creature until end of turn',
    'exile target creature until target enchantment you control leaves the battlefield and draw a card',
    'exile up to one target creature until target enchantment you control leaves the battlefield',
    'exile target creature until up to one target enchantment you control leaves the battlefield',
    'exile target creature until target enchantment you control leaves',
    'exile target creature until that enchantment leaves the battlefield',
  ],
  parse: single(
    'effect.exile-until-target-leaves',
    sequence(
      literal('exile '),
      ONE_TARGET,
      literal(' until '),
      ONE_TARGET,
      literal(' leaves the battlefield'),
    ),
    ([, objects, , untilTarget]) => ({ verb: 'exile', args: { objects, untilTarget } }),
  ),
});

export const EXILE_UNTIL_TARGET_RULES = [EFFECT_EXILE_UNTIL_TARGET_LEAVES].map(quietly);
