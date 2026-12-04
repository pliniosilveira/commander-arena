/**
 * Effect rules of the rows of a die results table (Dungeons of Death deck, Revivify; CR 706.3): an instruction of one row that names the cards another row named.
 */
import { pattern } from '../../combinators';
import type { IrFlag } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.return-those-cards-again`: "return those cards from your graveyard to the battlefield" in the row of a results table after a row that returned all the cards of a kind from
 * the graveyard ("1—14 | Return all creature cards in your graveyard that were put there from the battlefield this turn to your hand. 15+ | Return those cards from your graveyard to the
 * battlefield", Revivify; CR 706.3, 608.2c, 110.2a). Only one row of the table runs, so "those cards" are the cards the other row describes, selected again as this one runs; they enter
 * under the control of the player who returns them. The lowering accepts it only in such a row. Not read: "to your hand", another zone than your graveyard, "them", "that card".
 */
export const EFFECT_RETURN_THOSE_CARDS_AGAIN = defineRule<Clauses>({
  id: 'effect.return-those-cards-again',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 706.3 (Rolling a Die)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: ['return those cards from your graveyard to the battlefield'],
  rejects: [
    'return those cards to the battlefield',
    'return those cards from your graveyard to your hand',
    "return those cards from an opponent's graveyard to the battlefield",
    'return them from your graveyard to the battlefield',
    'return those cards from your graveyard to the battlefield tapped',
    'return that card from your graveyard to the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `return those cards from your graveyard to the battlefield${BOUNDARY}(?! tapped\\b| under\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const battlefield: IrFlag = {
      kind: 'flag',
      value: true,
      span,
      rule: 'effect.return-those-cards-again',
    };
    return {
      ok: true,
      value: [
        makeClause('effect.return-those-cards-again', 'returnRowGroup', { battlefield }, span),
      ],
      pos: r.pos,
    };
  },
});

export const DICE_TABLE_EFFECT_RULES = [EFFECT_RETURN_THOSE_CARDS_AGAIN].map(quietly);
