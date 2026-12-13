/**
 * Amount rule of the Aura of Courage deck (issue 182, Song of Inspiration): "equal to their total mana value", the mana values of the cards the spell targeted, added up (CR 202.3,
 * 608.2c).
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/** The plural anaphor the amount adds the mana values of: the targets of the spell ("those cards", "their"). */
export function thoseCardsNoun(start: number, end: number): IrNoun {
  return {
    kind: 'noun',
    rule: 'noun.those-cards',
    det: 'anaphor',
    filter: { raw: 'those cards' },
    upTo: false,
    plural: true,
    other: false,
    span: { start, end },
  };
}

/**
 * `amount.their-total-mana-value`: "equal to their total mana value" (CR 202.3, 608.2c): the mana values of all the cards the instruction named before it, added up. Not read:
 * "equal to their mana value" (no "total"), "equal to its total mana value", "their total power", "equal to their total mana values", "their total mana value" without "equal to".
 */
export const AMOUNT_THEIR_TOTAL_MANA_VALUE = defineRule<IrAmount>({
  id: 'amount.their-total-mana-value',
  family: 'amount',
  leading: ['equal'],
  cites: ['CR 202.3 (Mana Value)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['equal to their total mana value'],
  rejects: [
    'equal to their mana value',
    'equal to its total mana value',
    'equal to their total power',
    'equal to their total mana values',
    'their total mana value',
    'equal to their total mana value plus 1',
  ],
  parse: (ctx, pos) => {
    const m = pattern(/equal to their total mana value(?![\p{L}\p{N}])(?!\s+plus\b)/iu)(ctx, pos);
    if (!m.ok) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'manaValueOf',
        of: thoseCardsNoun(pos, m.pos),
        span: { start: pos, end: m.pos },
        total: true,
      },
      pos: m.pos,
    };
  },
});

export const THOSE_CARDS_VALUE_AMOUNT_RULES = [AMOUNT_THEIR_TOTAL_MANA_VALUE];
