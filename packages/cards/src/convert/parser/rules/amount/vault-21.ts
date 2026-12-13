/**
 * Amount rule of Vault 21: House Gambit: "for each of those cards that has the same mana value as another card revealed this way".
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, quietly } from '../registry';

/**
 * `amount.for-each-card-sharing-mana-value`: "for each of those cards that has the same mana value as another card revealed this way" (CR 202.3, 608.2c, 701.20a): the cards the
 * instruction before it named (`moved`) that share their mana value with another of them. The engine's `movedCount` with `sharingManaValue`. The lowering reads it only after a reveal
 * from the hand. Not read: "each card", another place than "revealed this way", the plural "cards that have".
 */
export const AMOUNT_FOR_EACH_CARD_SHARING_MANA_VALUE = defineRule<IrAmount>({
  id: 'amount.for-each-card-sharing-mana-value',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
  ],
  examples: [
    'for each of those cards that has the same mana value as another card revealed this way',
  ],
  rejects: [
    'for each of those cards that has the same mana value as another card exiled this way',
    'for each of those cards that has the same mana value as another card revealed',
    'for each of those cards that have the same mana value as another card revealed this way',
    'for each card that has the same mana value as another card revealed this way',
    'for each of those cards that has the same mana value as another card revealed this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each of those cards that has the same mana value as another card revealed this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'sharingManaValueRevealed', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const VAULT_21_AMOUNT_RULES = [AMOUNT_FOR_EACH_CARD_SHARING_MANA_VALUE].map(quietly);
