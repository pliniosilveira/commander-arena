/**
 * The count phrase of Kaima, the Fractured Calm: "for each creature goaded this way" ("Put a +1/+1 counter on Kaima for each creature goaded this way"). A "for each" count read after
 * the instruction that goads (`amount.for-each-this-way` reads the other verbs).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-goaded-this-way`: "for each creature goaded this way" (CR 701.15a, 701.15d, 608.2c: the creatures the goad instructions before it in the same text goaded; a creature
 * the controller had goaded already is not goaded again, so it is not counted). The engine's `thisWay` `goadedCount`. Read only where the lowering finds a `goad` of the same text
 * before it. Not read: another verb ("exiled this way"), a plural, a type ("each Dragon goaded"), no "this way", "for every".
 */
export const AMOUNT_FOR_EACH_GOADED_THIS_WAY = defineRule<IrAmount>({
  id: 'amount.for-each-goaded-this-way',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 701.15a (Goad)', 'CR 701.15d (Goad)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['for each creature goaded this way'],
  rejects: [
    'for each creature goaded',
    'for each creatures goaded this way',
    'for each creature exiled this way',
    'for each creature goaded this turn',
    'for every creature goaded this way',
    'for each Dragon goaded this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each creature goaded this way(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return r;
    const value: IrAmount = {
      kind: 'thisWay',
      what: 'goadedCount',
      words: ['creature'],
      span: { start: pos, end: r.pos },
    };
    return { ok: true, value, pos: r.pos };
  },
});

export const GOADED_COUNT_AMOUNT_RULES = [AMOUNT_FOR_EACH_GOADED_THIS_WAY];
