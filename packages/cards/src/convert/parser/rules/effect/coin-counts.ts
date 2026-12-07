/**
 * Effect rules of the coin tally (CR 705.2): flips counted as a whole, "Flip five coins. Take an extra turn after this one for each coin that comes up heads." (Ral Zarek) and "Choose a number.
 * Flip a coin that many times or until you lose a flip, whichever comes first. If you win all the flips, draw two cards for each flip." (Squee's Revenge). What the engine can run is the
 * lowering's business (`lower/coin-counts.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const number = (value: number, span: { start: number; end: number }): IrAmount => ({
  kind: 'number',
  value,
  span,
});

/**
 * `effect.choose-a-number-unbounded`: "choose a number" with no bounds (Squee's Revenge; CR 608.2d, 107.1): the engine's `chooseNumber` from 0 to 20 (any number the text allows is read as at most 20).
 * Not read: "between", a number "other than", "choose a number of", more words.
 */
export const EFFECT_CHOOSE_A_NUMBER = defineRule<Clauses>({
  id: 'effect.choose-a-number-unbounded',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 107.1 (Numbers)'],
  examples: ['choose a number', 'Choose a number'],
  rejects: [
    'choose a number between 1 and 5',
    'choose a number of creatures',
    'choose a number other than 3',
    'choose a number and',
    'choose number',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`choose a number${BOUNDARY}(?! between\\b| of\\b| other\\b| and\\b)`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.choose-a-number-unbounded',
          'chooseNumber',
          { min: number(0, span), max: number(20, span) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.flip-coins`: "flip five coins" (CR 705.2: a flip nobody calls is neither won nor lost; its result is heads or tails, which "for each coin that comes up heads" counts). The
 * controller flips that many coins, two to ten. Not read: "a coin", "that many coins", "coins that", "until", another player, the rest of a sentence.
 */
export const EFFECT_FLIP_COINS = defineRule<Clauses>({
  id: 'effect.flip-coins',
  family: 'effect',
  leading: ['flip'],
  cites: ['CR 705.1 (Flipping a Coin)', 'CR 705.2 (Flipping a Coin)'],
  examples: ['flip two coins', 'Flip five coins', 'flip ten coins'],
  rejects: [
    'flip a coin',
    'flip one coin',
    'flip that many coins',
    'flip eleven coins',
    'flip five coin',
    'flip five coins until you lose a flip',
    'flip five coins and',
    'flip coins',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `flip (${NUMBER_WORDS.slice(1, 10).join('|')}) coins${BOUNDARY}(?! and\\b| until\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = NUMBER_WORDS.indexOf((r.value.value[1] ?? '').toLowerCase() as never) + 1;
    if (count < 2) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.flip-coins',
          'flipCoinsNoCall',
          { count: number(count, r.value.span) },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.flip-that-many-coins`: "flip that many coins" (Yusri; CR 705.2, 608.2d): as many coins as the number the text chose before, each called by the controller and won or lost. The
 * lowering reads it only after a chosen number. Not read: "a coin", another count, "until", the rest of a sentence.
 */
export const EFFECT_FLIP_THAT_MANY_COINS = defineRule<Clauses>({
  id: 'effect.flip-that-many-coins',
  family: 'effect',
  leading: ['flip'],
  cites: ['CR 705.2 (Flipping a Coin)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['flip that many coins'],
  rejects: [
    'flip that many',
    'flip that many coin',
    'flip a coin that many times',
    'flip that many coins until you lose a flip',
    'flip that many coins and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`flip that many coins${BOUNDARY}(?! and\\b| until\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.flip-that-many-coins', 'flipThatManyCoins', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.flip-coin-that-many-times-or-lose`: "flip a coin that many times or until you lose a flip, whichever comes first" (Squee's Revenge; CR 705.2, 608.2d): the flips of the number the
 * text chose, stopping after the first lost one. Not read: another stop, "or until you win", the rest of a sentence.
 */
export const EFFECT_FLIP_THAT_MANY_TIMES_OR_LOSE = defineRule<Clauses>({
  id: 'effect.flip-coin-that-many-times-or-lose',
  family: 'effect',
  leading: ['flip'],
  cites: ['CR 705.2 (Flipping a Coin)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['flip a coin that many times or until you lose a flip, whichever comes first'],
  rejects: [
    'flip a coin that many times',
    'flip a coin that many times or until you lose a flip',
    'flip a coin that many times or until you win a flip, whichever comes first',
    'flip a coin that many times or until you lose a flip, whichever comes last',
    'flip a coin until you lose a flip',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `flip a coin that many times or until you lose a flip, whichever comes first${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.flip-coin-that-many-times-or-lose',
          'flipThatManyTimesOrLose',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.extra-turn-per-heads`: "take an extra turn after this one for each coin that comes up heads" (Ral Zarek; CR 500.7, 705.2): one extra turn for each flipped coin that came up
 * heads. The lowering reads it only after flipped coins. Not read: a turn for each tails, "each flip you win", another count.
 */
export const EFFECT_EXTRA_TURN_PER_HEADS = defineRule<Clauses>({
  id: 'effect.extra-turn-per-heads',
  family: 'effect',
  leading: ['take'],
  cites: ['CR 500.7 (Extra Turns)', 'CR 705.2 (Flipping a Coin)'],
  examples: ['take an extra turn after this one for each coin that comes up heads'],
  rejects: [
    'take an extra turn after this one',
    'take an extra turn after this one for each coin that comes up tails',
    'take an extra turn after this one for each flip you win',
    'take an extra turn for each coin that comes up heads',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `take an extra turn after this one for each coin that comes up heads${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.extra-turn-per-heads', 'extraTurnPerHeads', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.draw-two-per-flip`: "draw two cards for each flip" (Squee's Revenge; CR 121.1, 705.2): two cards for every coin the text flipped. The lowering reads it only after flipped coins.
 * Not read: another number of cards, "each flip you win", the rest of a sentence.
 */
export const EFFECT_DRAW_TWO_PER_FLIP = defineRule<Clauses>({
  id: 'effect.draw-two-per-flip',
  family: 'effect',
  leading: ['draw'],
  cites: ['CR 121.1 (Drawing a Card)', 'CR 705.2 (Flipping a Coin)'],
  examples: ['draw two cards for each flip'],
  rejects: [
    'draw a card for each flip',
    'draw three cards for each flip',
    'draw two cards for each flip you win',
    'draw two cards',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`draw two cards for each flip${BOUNDARY}(?! you\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.draw-two-per-flip', 'drawTwoPerFlip', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.draw-per-flip-won`: "for each flip you win, draw a card" (Yusri; CR 121.1, 705.2): one card for every flipped coin the controller won. The lowering reads it only after flipped
 * coins. Not read: "each flip you lose", another number of cards, "each flip" alone, the rest of a sentence.
 */
export const EFFECT_DRAW_PER_FLIP_WON = defineRule<Clauses>({
  id: 'effect.draw-per-flip-won',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 121.1 (Drawing a Card)', 'CR 705.2 (Flipping a Coin)'],
  examples: ['for each flip you win, draw a card'],
  rejects: [
    'for each flip you lose, draw a card',
    'for each flip you win, draw two cards',
    'for each flip, draw a card',
    'for each flip you win, draw a card and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`for each flip you win, draw a card${BOUNDARY}(?! and\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.draw-per-flip-won', 'drawPerFlipWon', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.damage-per-flip-lost`: "for each flip you lose, ~ deals 2 damage to you" (Yusri; CR 120.3, 705.2): 2 damage to the controller for every flipped coin they lost, as one event of the
 * total. The lowering reads it only after flipped coins. Not read: "each flip you win", another amount, damage to another recipient.
 */
export const EFFECT_DAMAGE_PER_FLIP_LOST = defineRule<Clauses>({
  id: 'effect.damage-per-flip-lost',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 120.3 (Damage)', 'CR 705.2 (Flipping a Coin)'],
  examples: ['for each flip you lose, ~ deals 2 damage to you'],
  rejects: [
    'for each flip you win, ~ deals 2 damage to you',
    'for each flip you lose, ~ deals 3 damage to you',
    'for each flip you lose, ~ deals 2 damage to each opponent',
    'for each flip you lose, ~ deals 2 damage to you and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`for each flip you lose, ~ deals 2 damage to you${BOUNDARY}(?! and\\b)`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.damage-per-flip-lost', 'damagePerFlipLost', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.may-cast-hand-free`: "you may cast spells from your hand this turn without paying their mana costs" (Yusri; CR 118.9, 611.2a): the engine's `mayCastHandFree`, a permission for the
 * rest of the turn. The words "you may" are read here or left to the sentence. Not read: another zone, another duration, "a spell", a cost other than the mana cost, more words.
 */
export const EFFECT_MAY_CAST_HAND_FREE = defineRule<Clauses>({
  id: 'effect.may-cast-hand-free',
  family: 'effect',
  leading: ['you', 'cast'],
  cites: ['CR 118.9 (Alternative Costs)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'you may cast spells from your hand this turn without paying their mana costs',
    'cast spells from your hand this turn without paying their mana costs',
  ],
  rejects: [
    'you may cast spells from your graveyard this turn without paying their mana costs',
    'you may cast spells from your hand without paying their mana costs',
    'you may cast a spell from your hand this turn without paying its mana cost',
    'you may cast spells from your hand this turn without paying their mana costs and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:you may )?cast spells from your hand this turn without paying their mana costs${BOUNDARY}(?! and\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.may-cast-hand-free', 'mayCastHandFree', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const COIN_COUNT_EFFECT_RULES = [
  EFFECT_CHOOSE_A_NUMBER,
  EFFECT_FLIP_COINS,
  EFFECT_FLIP_THAT_MANY_COINS,
  EFFECT_FLIP_THAT_MANY_TIMES_OR_LOSE,
  EFFECT_EXTRA_TURN_PER_HEADS,
  EFFECT_DRAW_TWO_PER_FLIP,
  EFFECT_DRAW_PER_FLIP_WON,
  EFFECT_DAMAGE_PER_FLIP_LOST,
  EFFECT_MAY_CAST_HAND_FREE,
].map(quietly);
