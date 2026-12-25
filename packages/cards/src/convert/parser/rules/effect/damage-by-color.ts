/**
 * Effect rule of Firespout (CR 601.2h, 106.3, 120.3): "~ deals 3 damage to each creature without flying if {R} was spent to cast ~ and 3 damage to each creature with flying if {G} was
 * spent to cast ~." One sentence with two damage instructions, each with its own test of the mana spent, read as the spell resolves (the engine's `manaColorSpent`). A copy had no mana
 * spent, so deals nothing.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import type { Clauses } from './operands';

const ID = 'effect.damage-each-by-color-spent';
const SPENT = spanned(
  map(pattern(/ if \{([WUBRG])\} was spent to cast ~/iu), (m) => m[1]?.toUpperCase() ?? ''),
);
const AMOUNT = family<IrAmount>('amount', { only: ['amount.number'] });
const EACH = family<IrNoun>('noun', { only: ['noun.each-permanent'] });
const HALF = sequence(AMOUNT, literal(' damage to '), EACH, SPENT);

/**
 * `effect.damage-each-by-color-spent`: the two halves of the sentence, both "N damage to each <permanent> if {C} was spent to cast ~". Not read: one half alone, a number that is X,
 * a recipient that is no "each", a test of another kind of mana (hybrid, generic, colorless, two symbols) or another object ("to cast it", "this spell" is already `~`).
 */
export const EFFECT_DAMAGE_EACH_BY_COLOR_SPENT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.3 (Damage)', 'CR 601.2h (Casting Spells)', 'CR 106.3 (Mana)'],
  examples: [
    '~ deals 3 damage to each creature without flying if {R} was spent to cast ~ and 3 damage to each creature with flying if {G} was spent to cast ~',
  ],
  rejects: [
    '~ deals 3 damage to each creature without flying if {R} was spent to cast ~',
    '~ deals 3 damage to each creature without flying if {R} was spent to cast ~ and 3 damage to each creature with flying',
    '~ deals X damage to each creature if {R} was spent to cast ~ and X damage to each creature if {G} was spent to cast ~',
    '~ deals 3 damage to target creature if {R} was spent to cast ~ and 3 damage to each creature if {G} was spent to cast ~',
    '~ deals 3 damage to each creature if {2} was spent to cast ~ and 3 damage to each creature if {G} was spent to cast ~',
    '~ deals 3 damage to each creature if {R} was spent to cast it and 3 damage to each creature if {G} was spent to cast it',
  ],
  parse: (ctx, pos) => {
    const r = sequence(literal('~ deals '), HALF, literal(' and '), HALF)(ctx, pos);
    if (!r.ok) return r;
    const [, first, , second] = r.value;
    const clause = ([amount, , to, spent]: typeof first) => ({
      kind: 'clause' as const,
      verb: 'dealDamage',
      args: { amount, to },
      optional: false,
      condition: {
        kind: 'condition' as const,
        test: { kind: 'manaColorSpent' as const, color: spent.value as 'W' },
        span: spent.span,
        rule: ID,
      },
      span: { start: pos, end: r.pos },
      rule: ID,
    });
    return {
      ok: true,
      value: [{ ...clause(first), connector: 'and' }, clause(second)],
      pos: r.pos,
    };
  },
});

export const DAMAGE_BY_COLOR_EFFECT_RULES = [EFFECT_DAMAGE_EACH_BY_COLOR_SPENT];
