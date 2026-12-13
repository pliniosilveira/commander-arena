/**
 * The amount "equal to the exiled card's mana value" (Living Lore, CR 607.2a, 202.3, 604.3): the card the permanent exiled with its linked ability (the "As ~ enters, exile ..." of the same
 * card). It is no anaphor to a card an earlier instruction named: the card is the permanent's own link, so the noun is the `linkedExile` one, which the lowering reads in a
 * characteristic-defining ability only.
 */
import { pattern } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';

/**
 * `amount.exiled-card-mana-value`: "equal to the exiled card's mana value". Not read: another object's mana value ("its", "that card's"), the words of a count, a total of several cards
 * ("the total mana value of the exiled cards"), a sum with a number ("plus 1").
 */
export const AMOUNT_EXILED_CARD_MANA_VALUE = defineRule<IrAmount>({
  id: 'amount.exiled-card-mana-value',
  family: 'amount',
  leading: ['equal'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: ["equal to the exiled card's mana value", 'equal to the exiled card’s mana value'],
  rejects: [
    "equal to the exiled card's mana",
    "equal to the exiled cards' mana value",
    "equal to the exiled card's power",
    "equal to that card's mana value",
    "equal to the exiled card's mana value plus 1",
    'equal to the mana value of the exiled card',
  ],
  parse: (ctx, pos) => {
    const m = pattern(/equal to the exiled card['’]s mana value(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!m.ok) return m;
    const of: IrNoun = {
      kind: 'noun',
      det: 'linkedExile',
      filter: { raw: 'the exiled card' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: m.pos },
      rule: 'amount.exiled-card-mana-value',
    };
    return {
      ok: true,
      value: { kind: 'manaValueOf', of, span: { start: pos, end: m.pos } },
      pos: m.pos,
    };
  },
});

/** Quiet: a line this rule does not read must stop where it always did, with the diagnostics of the other amount rules. */
export const EXILED_CARD_MANA_VALUE_AMOUNT_RULES = [quietly(AMOUNT_EXILED_CARD_MANA_VALUE)];
