/**
 * `condition.you-win-all-the-flips`: "you win all the flips" (Squee's Revenge; CR 705.2): the controller won every coin the text flipped before it. The engine's `coinFlipsAllWon`;
 * the lowering reads it only after flipped coins. Not read: "you win the flip", "you won all the flips", "you lose all the flips", more words.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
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

/**
 * `condition.you-won-n-flips`: "you won five flips this way" (Yusri; CR 705.2): at least that many of the coins the text flipped were won. The lowering reads it only after flipped coins.
 * Not read: "all the flips", "you lost", a digit, a count of one or more than ten, other words after "flips".
 */
export const CONDITION_YOU_WON_N_FLIPS = defineRule<IrCondition>({
  id: 'condition.you-won-n-flips',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 705.2 (Flipping a Coin)'],
  examples: ['you won five flips this way', 'you won two flips this way'],
  rejects: [
    'you won all the flips',
    'you lost five flips this way',
    'you won five flips',
    'you won 5 flips this way',
    'you won one flips this way',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `you won (${NUMBER_WORDS.slice(1, 10).join('|')}) flips this way(?![\\p{L}\\p{N}])`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = NUMBER_WORDS.indexOf((r.value.value[1] ?? '').toLowerCase() as never) + 1;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'coinFlipsWonAtLeast', count },
        span: r.value.span,
        rule: 'condition.you-won-n-flips',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.you-win-n-or-more-flips`: "you win two or more flips" (Fiery Gambit; CR 705.2): at least that many of the coins the text flipped were won. The lowering reads it only after
 * flipped coins. Not read: "you won", "the flips", a digit, "or fewer", more than ten.
 */
export const CONDITION_YOU_WIN_N_OR_MORE_FLIPS = defineRule<IrCondition>({
  id: 'condition.you-win-n-or-more-flips',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 705.2 (Flipping a Coin)'],
  examples: [
    'you win one or more flips',
    'you win two or more flips',
    'you win three or more flips',
  ],
  rejects: [
    'you won two or more flips',
    'you win two or fewer flips',
    'you win 2 or more flips',
    'you win two or more flips and',
    'you win all the flips',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `you win (${NUMBER_WORDS.slice(0, 10).join('|')}) or more flips(?![\\p{L}\\p{N}])(?! and\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = NUMBER_WORDS.indexOf((r.value.value[1] ?? '').toLowerCase() as never) + 1;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'coinFlipsWonAtLeast', count },
        span: r.value.span,
        rule: 'condition.you-win-n-or-more-flips',
      },
      pos: r.pos,
    };
  },
});

export const COIN_COUNT_CONDITION_RULES = [
  CONDITION_YOU_WIN_ALL_THE_FLIPS,
  CONDITION_YOU_WON_N_FLIPS,
  CONDITION_YOU_WIN_N_OR_MORE_FLIPS,
].map(quietly);
