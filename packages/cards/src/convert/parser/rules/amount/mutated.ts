/**
 * The number of times a creature has mutated (CR 702.140c, 702.140d, 730.2; Insatiable Hemophage, Archipelagore): "the number of times ~ has mutated". The engine's `timesMutated`,
 * the components a merged permanent has beyond the first, read from the permanent the ability is on.
 */
import { type Parser, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * "the number of times ~ has mutated": the words, also a value of `amount.where-x` and `amount.equal-to` ("..., where X is the number of times this creature has mutated"). Only
 * the card itself ("~", which "this creature" is normalised to): another creature's count is not a thing the engine reads.
 */
export const TIMES_MUTATED_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const r = pattern(/the number of times ~ has mutated(?![\p{L}\p{N}'’])/iu)(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: { kind: 'timesMutated', span: { start: pos, end: r.pos } },
    pos: r.pos,
  };
};

/**
 * `amount.times-mutated`: "the number of times ~ has mutated" (CR 702.140c: a mutating creature spell merges with the creature as it resolves; CR 730.2: the merged permanent has a
 * component for each merge). Not read: another creature ("that creature", "it"), "have", the past tense, "times ~ mutated", a missing "the number of", another verb.
 */
export const AMOUNT_TIMES_MUTATED = defineRule<IrAmount>({
  id: 'amount.times-mutated',
  family: 'amount',
  leading: ['the'],
  cites: [
    'CR 702.140c (Mutate)',
    'CR 702.140d (Mutate)',
    'CR 730.2 (Merging with Permanents)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['the number of times ~ has mutated', 'The number of times ~ has mutated'],
  rejects: [
    'the number of times that creature has mutated',
    'the number of times it has mutated',
    'the number of times ~ mutated',
    'the number of times ~ have mutated',
    'the number of times ~ has been kicked',
    'the number of times ~ has',
    'number of times ~ has mutated',
    'the times ~ has mutated',
    'the number of times ~ has mutates',
  ],
  parse: TIMES_MUTATED_VALUE,
});

export const MUTATED_AMOUNT_RULES = [AMOUNT_TIMES_MUTATED] as const;
