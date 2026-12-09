/**
 * Amounts of the opponents with a number of poison counters (corrupted; Glissa's Retriever): "the number of opponents who have three or more poison counters", "for each opponent with three
 * or more poison counters". The engine's `playerCount` of a `playersWithPoison` selector (CR 122.1, 102.2, 608.2c).
 */
import type { Parser } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { playersWithPoison } from '../noun/players-with-poison';
import { defineRule } from '../registry';

/** The count of the players the phrase names, as `playerCount` of the noun the phrase makes. */
function opponentsWithPoison(
  heads: readonly { readonly words: string; readonly plural?: boolean }[],
  rule: string,
): Parser<IrAmount> {
  const noun = playersWithPoison(
    rule,
    heads.map((h) => ({ ...h, group: 'eachOpponent' as const })),
  );
  return (ctx, pos) => {
    const r = noun(ctx, pos);
    return r.ok
      ? {
          ok: true,
          value: { kind: 'playerCount', of: r.value, span: { start: pos, end: r.pos } },
          pos: r.pos,
        }
      : r;
  };
}

/**
 * "the number of opponents who have three or more poison counters" (Glissa's Retriever; CR 122.1, 102.2, 608.2c): the opponents still in the game with at least that many poison counters,
 * counted as the instruction runs. Read as a value of `amount.where-x` and `amount.equal-to`. Not read: "the number of players who have" (the controller is one), "or fewer", a singular
 * "opponent who have", no "or more".
 */
export const NUMBER_OF_OPPONENTS_WITH_POISON: Parser<IrAmount> = opponentsWithPoison(
  [{ words: 'the number of opponents', plural: true }],
  'amount.number-of-opponents-with-poison',
);

/**
 * `amount.for-each-opponent-with-poison`: "for each opponent who has three or more poison counters", "for each opponent with three or more poison counters" (CR 122.1, 102.2, 608.2c): the same
 * count, as the "for each" of an instruction. Not read: "for each player who has", "or fewer", an exact count ("who has three poison counters"), counters of another kind.
 */
export const AMOUNT_FOR_EACH_OPPONENT_WITH_POISON = defineRule<IrAmount>({
  id: 'amount.for-each-opponent-with-poison',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 102.2 (Players)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each opponent who has three or more poison counters',
    'for each opponent with three or more poison counters',
    'for each opponent with 5 or more poison counters',
  ],
  rejects: [
    'for each opponent who has three or fewer poison counters',
    'for each opponent who has three poison counters',
    'for each opponent with three or more energy counters',
    'for each player with three or more poison counters',
    'for each opponents who have three or more poison counters',
    'for each opponent with zero or more poison counters',
  ],
  parse: opponentsWithPoison(
    [{ words: 'for each opponent' }],
    'amount.for-each-opponent-with-poison',
  ),
});

export const OPPONENTS_WITH_POISON_AMOUNT_RULES = [AMOUNT_FOR_EACH_OPPONENT_WITH_POISON];
