/**
 * `condition.mana-values-among`: "there are five or more mana values among cards in your graveyard" (Tainted Indulgence: "Then discard a card unless there are five or more mana
 * values among cards in your graveyard.", CR 202.3, 608.2c): how many different mana values the cards of a zone have between them, each once however many cards have it, compared
 * with a number. The engine's `amountIs` of `differentManaValuesAmong` (the same count as "for each different mana value among"). Not read: no number, a number with no "or more",
 * "different mana values" (a different sentence), "among permanents you control", "among cards on the battlefield", "among the cards", "you have".
 */
import { fail, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCondition } from '../../ir/types';
import { counted } from '../amount/count';
import { quantity } from '../amount/index';
import { defineRule } from '../registry';

export const CONDITION_MANA_VALUES_AMONG = defineRule<IrCondition>({
  id: 'condition.mana-values-among',
  family: 'condition',
  leading: ['there'],
  cites: ['CR 202.3 (Mana Value)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'there are five or more mana values among cards in your graveyard',
    'there are 3 or more mana values among cards in your graveyard',
    'there are two or fewer mana values among cards in your graveyard',
  ],
  rejects: [
    'there are five mana values among cards in your graveyard',
    'there are five or more mana values',
    'there are five or more different mana values among cards in your graveyard',
    'there are five or more mana values among permanents you control',
    'there are five or more mana values among cards on the battlefield',
    'there are five or more mana values among the cards in your graveyard',
    'there are zero or more mana values among cards in your graveyard',
    'there is five or more mana values among cards in your graveyard',
    'you have five or more mana values among cards in your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('there are '),
      map(
        sequence(
          satisfy(quantity, (n) => n >= 1),
          pattern(/ or (more|greater|less|fewer)(?![\p{L}\p{N}])/iu),
        ),
        ([value, word]) => ({
          cmp: ['more', 'greater'].includes((word[1] ?? '').toLowerCase())
            ? ('atLeast' as const)
            : ('atMost' as const),
          value,
        }),
      ),
      literal(' mana values among '),
      counted('condition.mana-values-among', true),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, compare, , of] = r.value;
    // Only cards in a zone other than the battlefield (the count phrase also reads permanents).
    if (of.filter.card !== true) return fail(ctx, pos);
    const amount: IrAmount = { kind: 'differentManaValuesAmong', of, span: of.span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare },
        span: { start: pos, end: r.pos },
        rule: 'condition.mana-values-among',
      },
      pos: r.pos,
    };
  },
});

export const GRAVEYARD_MANA_VALUES_CONDITION_RULES = [CONDITION_MANA_VALUES_AMONG];
