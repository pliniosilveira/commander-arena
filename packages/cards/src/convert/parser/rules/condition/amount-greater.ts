/**
 * Condition comparing two counts of the game (ED-E, Lonesome Eyebot): "the number of attacking creatures is greater than the number of quest counters on ~", the intervening "if"
 * of "Whenever you attack" (CR 603.4: checked as the ability triggers and again as it resolves). The engine's `amountGreaterThan`.
 */
import { fail, literal, type Parser, sequence } from '../../combinators';
import type { IrAmount, IrCondition } from '../../ir/types';
import { VALUE } from '../amount/value';
import { defineRule, spanned } from '../registry';

const ID = 'condition.number-greater-than-number';

/** A count of the game, which "the number of ..." says. */
const COUNT: Parser<IrAmount> = VALUE(ID);

/**
 * `condition.number-greater-than-number`: "the number of attacking creatures is greater than the number of quest counters on ~" (CR 603.4, 608.2c: both counts as they are when the
 * condition is read). Each side is an amount that begins with "the number of". Not read: another comparison ("is at least", "is less than", "is equal to"), a side that is no count
 * ("its power", "three") besides the one pair below, a side that needs a target or an earlier instruction (the engine refuses it).
 */
export const CONDITION_NUMBER_GREATER_THAN_NUMBER = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['the'],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'the number of attacking creatures is greater than the number of quest counters on ~',
    'the number of creatures you control is greater than the number of lands you control',
    // Liberator, Urza's Battlethopter (CR 601.2h): the mana spent on the spell that was cast, against the power of the source.
    "the amount of mana spent to cast that spell is greater than ~'s power",
  ],
  rejects: [
    'the number of attacking creatures is at least the number of quest counters on ~',
    'the number of attacking creatures is less than the number of quest counters on ~',
    'the number of attacking creatures is greater than three',
    'the number of attacking creatures is greater than the number of quest counters on ~.',
    'the number of attacking creatures is greater than',
    'the number of attacking creatures is greater than or equal to the number of quest counters on ~',
    'the number of attacking creatures was greater than the number of quest counters on ~',
  ],
  parse: (ctx, pos) => {
    const spent = spanned(
      sequence(literal('the amount of mana spent to cast that spell is greater than '), COUNT),
    )(ctx, pos);
    if (spent.ok) {
      // Only the power of the source is compared with it.
      if (ctx.text.slice(pos, spent.pos).endsWith("greater than ~'s power")) {
        const { span } = spent.value;
        return {
          ok: true,
          value: {
            kind: 'condition',
            test: { kind: 'manaSpentMoreThanSourcePower' },
            span,
            rule: ID,
          },
          pos: spent.pos,
        };
      }
    }
    const r = spanned(sequence(COUNT, literal(' is greater than '), COUNT))(ctx, pos);
    if (!r.ok) return r;
    const [amount, , than] = r.value.value;
    // Both sides are counts introduced by "the number of": a number, "X" or a stat are other comparisons.
    const text = ctx.text.slice(pos, r.pos);
    if (!text.startsWith('the number of ') || !/ is greater than the number of /u.test(text)) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountGreaterThan', amount, than },
        span: r.value.span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const AMOUNT_GREATER_CONDITION_RULES = [CONDITION_NUMBER_GREATER_THAN_NUMBER];
