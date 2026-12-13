/**
 * Effect rules of the "pay life or put it back" choice (Sylvan Library): the controller chooses cards of their hand that they drew this turn, and for each of them pays life or puts it on top
 * of their library. The lowerings are in `lower/pay-or-top.ts`.
 */
import { choice, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { makeClause } from './operands';

const CHOOSE_ID = 'effect.choose-cards-in-your-hand-drawn-this-turn';

/**
 * `effect.choose-cards-in-your-hand-drawn-this-turn`: "choose two cards in your hand drawn this turn" (Sylvan Library; CR 608.2d, 121.1): the controller chooses that many of the cards of their
 * hand that they drew this turn (all of them when they drew no more), and the cards stay in the hand and are what "those cards" names afterwards. The engine's `handCards` with `count` and the
 * filter `drawnThisTurn`. Not read: another player, a number of one in the plural, another place, a card drawn "last turn", a trailing instruction in the same clause.
 */
export const EFFECT_CHOOSE_CARDS_IN_HAND_DRAWN_THIS_TURN = defineRule<
  ReturnType<typeof makeClause>[]
>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 121.1 (Drawing a Card)',
    'CR 400.7 (Objects and Zones)',
  ],
  examples: [
    'choose two cards in your hand drawn this turn',
    'choose three cards in your hand drawn this turn',
    'choose a card in your hand drawn this turn',
  ],
  rejects: [
    'choose one cards in your hand drawn this turn',
    'choose cards in your hand drawn this turn',
    'choose two cards in their hand drawn this turn',
    'choose two cards in your graveyard drawn this turn',
    'choose two cards in your hand drawn last turn',
    'choose two cards in your hand',
    'choose two cards in your hand drawn this turn and discard them',
    'choose two cards in your hand drawn this turn, then',
    'choose a card in your hand drawn this turn.',
    'choose two cards in your hand that you drew this turn',
  ],
  parse: (ctx, pos) => {
    const head = literal('choose ')(ctx, pos);
    if (!head.ok) return head;
    const counted = spanned(
      choice<number>(
        map(literal('a card'), () => 1),
        map(
          sequence(
            satisfy(quantity, (n) => n >= 2),
            literal(' cards'),
          ),
          ([n]) => n,
        ),
      ),
    )(ctx, head.pos);
    if (!counted.ok) return counted;
    const tail = pattern(
      new RegExp(` in your hand drawn this turn${BOUNDARY}(?!,| and\\b| then\\b)(?!\\.\\S)`, 'iu'),
    )(ctx, counted.pos);
    if (!tail.ok) return tail;
    const { value, span } = counted.value;
    const count: IrAmount = { kind: 'number', value, span };
    return {
      ok: true,
      value: [
        makeClause(CHOOSE_ID, 'chooseDrawnCardsInHand', { count }, { start: pos, end: tail.pos }),
      ],
      pos: tail.pos,
    };
  },
});

const PAY_ID = 'effect.for-each-of-those-cards-pay-life-or-put-on-top';

/**
 * `effect.for-each-of-those-cards-pay-life-or-put-on-top`: "for each of those cards, pay 4 life or put the card on top of your library" (Sylvan Library; CR 118.1, 119.4, 401.4, 608.2d): for
 * each card the instruction before chose, the controller pays that much life, or the card is put on top of its owner's library (one that cannot pay puts it there). The engine's
 * `payLifeOrPutOnTop`. Not read: a number of life that is not a fixed whole number, another place than the top, "of their library", another cost, "each of the cards", a trailing instruction.
 */
export const EFFECT_FOR_EACH_OF_THOSE_CARDS_PAY_LIFE_OR_PUT_ON_TOP = defineRule<
  ReturnType<typeof makeClause>[]
>({
  id: PAY_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 118.1 (Costs)',
    'CR 119.4 (Life)',
    'CR 401.4 (Library)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each of those cards, pay 4 life or put the card on top of your library',
    'for each of those cards, pay 2 life or put the card on top of your library',
  ],
  rejects: [
    'for each of those cards, pay 0 life or put the card on top of your library',
    'for each of those cards, pay X life or put the card on top of your library',
    'for each of those cards, pay 4 life or put the card on the bottom of your library',
    'for each of those cards, pay 4 life or put the card on top of their library',
    'for each of those cards, pay 4 life or put it on top of your library',
    'for each of those cards, pay 4 life',
    'for each of those cards, pay 4 life or put the card on top of your library and draw a card',
    'for each of those cards, pay {2} or put the card on top of your library',
    'for each of those creatures, pay 4 life or put the card on top of your library',
    'for each of those cards, pay 4 life or put the card on top of your library.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('for each of those cards, pay '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(
        new RegExp(
          ` life or put the card on top of your library${BOUNDARY}(?!,| and\\b| then\\b)(?!\\.\\S)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, life, tail] = r.value;
    const span = { start: pos, end: r.pos };
    void tail;
    const amount: IrAmount = { kind: 'number', value: life.value, span: life.span };
    return {
      ok: true,
      value: [makeClause(PAY_ID, 'payLifeOrPutOnTop', { life: amount }, span)],
      pos: r.pos,
    };
  },
});

export const PAY_OR_TOP_EFFECT_RULES = [
  EFFECT_CHOOSE_CARDS_IN_HAND_DRAWN_THIS_TURN,
  EFFECT_FOR_EACH_OF_THOSE_CARDS_PAY_LIFE_OR_PUT_ON_TOP,
];
