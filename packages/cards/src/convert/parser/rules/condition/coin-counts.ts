/**
 * `condition.you-win-all-the-flips`: "you win all the flips" (Squee's Revenge; CR 705.2): the controller won every coin the text flipped before it. The engine's `coinFlipsAllWon`;
 * the lowering reads it only after flipped coins. Not read: "you win the flip", "you won all the flips", "you lose all the flips", more words.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';

export const CONDITION_YOU_WIN_ALL_THE_FLIPS = defineRule<IrCondition>({
  id: 'condition.you-win-all-the-flips',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 705.2 (Flipping a Coin)'],
  examples: ['you win all the flips'],
  rejects: [
    'you win the flip',
    'you won all the flips',
    'you lose all the flips',
    'you win all the flips and',
    'you win all flips',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/you win all the flips(?![\p{L}\p{N}])(?! and\b)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'coinFlipsAllWon' },
        span: r.value.span,
        rule: 'condition.you-win-all-the-flips',
      },
      pos: r.pos,
    };
  },
});

export const COIN_COUNT_CONDITION_RULES = [CONDITION_YOU_WIN_ALL_THE_FLIPS].map(quietly);
