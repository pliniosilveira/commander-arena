/**
 * Effect rules about the creatures that convoked a spell (CR 702.51c) and the Stormsculptor's recipients: "put a +1/+1 counter on each creature that convoked it" (Venerated Loxodon), "exile all
 * creatures except those that share a creature type with a creature that convoked ~, all artifacts, and all enchantments" (Everything Comes to Dust) and "~ deals 1 damage to each opponent and
 * each battle they protect" (Joyful Stormsculptor, CR 310.9).
 */
import { fail, pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const simple = (
  id: string,
  leading: readonly string[],
  cites: readonly string[],
  expression: RegExp,
  verb: string,
  examples: readonly string[],
  rejects: readonly string[],
  args: (
    m: RegExpExecArray,
    span: { start: number; end: number },
  ) => Record<string, never> = () => ({}),
) =>
  defineRule<Clauses>({
    id,
    family: 'effect',
    leading,
    cites,
    examples,
    rejects,
    parse: (ctx, pos) => {
      const r = spanned(pattern(expression))(ctx, pos);
      if (!r.ok) return r;
      const { value, span } = r.value;
      return { ok: true, value: [makeClause(id, verb, args(value, span), span)], pos: r.pos };
    },
  });

export const EFFECT_CONVOKERS_COUNTER = simple(
  'effect.counter-on-each-convoker',
  ['put'],
  ['CR 702.51c (Convoke)', 'CR 122.6 (Counters)', 'CR 608.2h (Resolving Spells and Abilities)'],
  new RegExp(
    `put a \\+1/\\+1 counter on each creature that convoked (?:~|it|this spell)${BOUNDARY}(?! and\\b| then\\b)`,
    'iu',
  ),
  'convokersCounter',
  [
    'put a +1/+1 counter on each creature that convoked it',
    'Put a +1/+1 counter on each creature that convoked ~',
  ],
  [
    'put two +1/+1 counters on each creature that convoked it',
    'put a +1/+1 counter on each creature you control',
    'put a -1/-1 counter on each creature that convoked it',
    'put a +1/+1 counter on each creature that convoked it and draw a card',
  ],
);

export const EFFECT_EXILE_ALL_BUT_CONVOKER_TYPES = simple(
  'effect.exile-all-but-convoker-types',
  ['exile'],
  ['CR 702.51c (Convoke)', 'CR 205.3m (Subtypes)', 'CR 608.2h (Resolving Spells and Abilities)'],
  new RegExp(
    `exile all creatures except those that share a creature type with a creature that convoked (?:~|this spell), all artifacts, and all enchantments${BOUNDARY}`,
    'iu',
  ),
  'exileAllButConvokerTypes',
  [
    'exile all creatures except those that share a creature type with a creature that convoked ~, all artifacts, and all enchantments',
  ],
  [
    'exile all creatures except those that share a creature type with a creature that convoked ~',
    'exile all creatures, all artifacts, and all enchantments',
    'destroy all creatures except those that share a creature type with a creature that convoked ~, all artifacts, and all enchantments',
  ],
);

/** "~ deals 1 damage to each opponent and each battle they protect": the number is a word of the card. */
export const EFFECT_DAMAGE_OPPONENTS_AND_BATTLES = defineRule<Clauses>({
  id: 'effect.damage-opponents-and-battles',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 310.9 (Battles)', 'CR 120.3h (Damage)'],
  examples: ['~ deals 1 damage to each opponent and each battle they protect'],
  rejects: [
    '~ deals 1 damage to each opponent',
    '~ deals 1 damage to each battle they protect',
    '~ deals X damage to each opponent and each battle they protect',
    '~ deals 1 damage to each player and each battle they protect',
    '~ deals 1 damage to each opponent and each battle you protect',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `~ deals ([1-9]\\d*) damage to each opponent and each battle they protect${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value, span } = r.value;
    const amount = Number(value[1]);
    if (!Number.isSafeInteger(amount)) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.damage-opponents-and-battles',
          'damageOpponentsAndBattles',
          { amount: { kind: 'number', value: amount, span } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});
