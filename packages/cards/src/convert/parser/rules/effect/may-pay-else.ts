/**
 * Effect rule of the top 500 trigger cards (Smothering Tithe): "that player may pay {2}. If the player doesn't, you create a Treasure token."
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses } from './operands';

const ID = 'effect.that-player-may-pay-else-create-token';

/**
 * `effect.that-player-may-pay-else-create-token`: "that player may pay {2}. If the player doesn't, you create a Treasure token" (CR 118.12a, 111.2): the player the trigger is about is asked
 * whether to pay; for each time they do not, the controller creates the token. The same instruction as "you create a Treasure token unless that player pays {2}": the engine's `unlessPays`
 * of the trigger's player. Only a mana cost and a lone token the controller creates. Not read: "you" or another player as the payer, a payment of life, "if you don't", another effect.
 */
export const EFFECT_THAT_PLAYER_MAY_PAY_ELSE_CREATE_TOKEN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 118.12a (Costs)',
    'CR 111.2 (Tokens)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "that player may pay {2}. If the player doesn't, you create a Treasure token",
    'that player may pay {1}. If they don’t, you create a Treasure token',
  ],
  rejects: [
    "that player may pay {2}. If the player doesn't, you draw a card",
    "that player may pay {2}. If you don't, you create a Treasure token",
    "that player may pay {2}. If the player doesn't, that player creates a Treasure token",
    "that player may pay {X}. If the player doesn't, you create a Treasure token",
    "that player may pay {2}. If the player does, you create a Treasure token",
    "that player may pay {2}. If the player doesn't, you create two Treasure tokens and draw a card",
    "you may pay {2}. If you don't, you create a Treasure token",
    "that opponent may pay {2}. If the player doesn't, you create a Treasure token",
  ],
  parse: (ctx, pos) => {
    const lead = sequence(
      spanned(literal('that player')),
      literal(' may pay '),
      family<IrCost>('cost', { only: ['cost.mana'] }),
      pattern(/\. if (?:the player|they|that player) (?:doesn['’]t|don['’]t), you /iu),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const [who, , cost] = lead.value;
    const inner = family<Clauses>('effect', { only: ['effect.create-token'] })(ctx, lead.pos);
    if (!inner.ok) return fail(ctx, pos);
    const [only, ...more] = inner.value;
    if (only === undefined || more.length > 0 || only.condition !== undefined) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: inner.pos };
    const payer: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that player' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        {
          ...only,
          span,
          rule: ID,
          condition: {
            kind: 'condition',
            test: { kind: 'unlessPays', who: payer, cost: [cost] },
            span,
            rule: ID,
          },
        },
      ],
      pos: inner.pos,
    };
  },
});

export const MAY_PAY_ELSE_EFFECT_RULES = [EFFECT_THAT_PLAYER_MAY_PAY_ELSE_CREATE_TOKEN].map(quietly);
