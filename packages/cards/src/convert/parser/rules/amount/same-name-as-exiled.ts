/**
 * Amount of the permanents named as the card exiled with the source (Strata Scythe): "for each land on the battlefield with the same name as the exiled card". The engine's
 * `linkedExileNameCount` (CR 201.2, 607.2a, 613.4c).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-same-name-as-exiled`: every land on the battlefield, whoever controls it, whose name is that of the card the permanent exiled with its linked ability
 * (CR 607.2a). Read only by a static ability's "gets +N/+N for each" (`static.pt-count`). Not read: other card types, "you control", "the exiled cards".
 */
export const AMOUNT_FOR_EACH_SAME_NAME_AS_EXILED = defineRule<IrAmount>({
  id: 'amount.for-each-same-name-as-exiled',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 201.2 (Name)',
    'CR 607.2a (Linked Abilities)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: ['for each land on the battlefield with the same name as the exiled card'],
  rejects: [
    'for each land with the same name as the exiled card',
    'for each land you control with the same name as the exiled card',
    'for each creature on the battlefield with the same name as the exiled card',
    'for each land on the battlefield with the same name as the exiled cards',
    'for each land on the battlefield with the same name as ~',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each land on the battlefield with the same name as the exiled card(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'linkedExileNameCount', cardType: 'land', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const SAME_NAME_AS_EXILED_AMOUNT_RULES = [AMOUNT_FOR_EACH_SAME_NAME_AS_EXILED];
