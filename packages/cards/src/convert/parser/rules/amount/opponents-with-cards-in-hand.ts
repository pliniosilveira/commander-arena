/**
 * Amounts of the opponents whose hand holds a number of cards (Bandit's Talent: "draw an additional card for each opponent who has one or fewer cards in hand"). The engine's `playerCount`
 * of a `playersWithCardsInHand` selector (CR 402.1, 102.2, 608.2c).
 */
import type { Parser } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { playersWithCardsInHand } from '../noun/players-with-cards-in-hand';
import { defineRule } from '../registry';

const ID = 'amount.for-each-opponent-with-cards-in-hand';
const noun = playersWithCardsInHand(ID, [{ words: 'for each opponent', group: 'eachOpponent' }]);

/**
 * "the number of your opponents with four or more cards in hand" (Wolfcaller's Howl; CR 402.1, 102.2, 608.2c): the opponents still in the game whose hand meets the comparison, counted
 * as the instruction runs. Read as a value of `amount.where-x` and `amount.equal-to`. Not read: "the number of players", "who has", an exact count.
 */
export const NUMBER_OF_OPPONENTS_WITH_CARDS_IN_HAND: Parser<IrAmount> = (ctx, pos) => {
  const r = playersWithCardsInHand('amount.number-of-opponents-with-cards-in-hand', [
    { words: 'the number of your opponents', group: 'eachOpponent', plural: true },
    { words: 'the number of opponents', group: 'eachOpponent', plural: true },
  ])(ctx, pos);
  return r.ok
    ? {
        ok: true,
        value: { kind: 'playerCount', of: r.value, span: { start: pos, end: r.pos } },
        pos: r.pos,
      }
    : r;
};

/**
 * `amount.for-each-opponent-with-cards-in-hand`: "for each opponent who has one or fewer cards in hand", "for each opponent with no cards in hand" (CR 402.1, 102.2, 608.2c): the opponents
 * still in the game whose hand meets the comparison, counted as the instruction runs. Not read: "for each player who has", "one or more cards", an exact count, "in their hand".
 */
export const AMOUNT_FOR_EACH_OPPONENT_WITH_CARDS_IN_HAND = defineRule<IrAmount>({
  id: ID,
  family: 'amount',
  leading: ['for'],
  cites: ['CR 402.1 (Hand)', 'CR 102.2 (Players)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each opponent who has one or fewer cards in hand',
    'for each opponent with no cards in hand',
    'for each opponent who has 4 or more cards in hand',
  ],
  rejects: [
    'for each opponent who has one or more cards in hand',
    'for each opponent who has two cards in hand',
    'for each opponent who has one or fewer cards in their hand',
    'for each player who has one or fewer cards in hand',
    'for each opponents who have one or fewer cards in hand',
  ],
  parse: (ctx, pos) => {
    const r = noun(ctx, pos);
    return r.ok
      ? {
          ok: true,
          value: { kind: 'playerCount', of: r.value, span: { start: pos, end: r.pos } },
          pos: r.pos,
        }
      : r;
  },
});

export const OPPONENTS_WITH_CARDS_IN_HAND_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_OPPONENT_WITH_CARDS_IN_HAND,
];
