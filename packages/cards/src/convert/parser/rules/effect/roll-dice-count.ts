/**
 * Effect rule of Luck Bobblehead: "Roll X six-sided dice, where X is the number of Bobbleheads you control. Create a tapped Treasure token for each even result. If you rolled 6 exactly seven
 * times, you win the game." (CR 706.1, 706.2, 111.10, 104.2b).
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.roll-dice-treasure-per-even-win';

/** The sizes of the dice a text names ("six-sided"). */
const SIDES: Readonly<Record<string, number>> = {
  four: 4,
  six: 6,
  eight: 8,
  ten: 10,
  twelve: 12,
  twenty: 20,
};

/** The number words of a count of times ("seven times"). */
const TIMES: Readonly<Record<string, number>> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

const lookup = (table: Readonly<Record<string, number>>, word: string | undefined) =>
  word === undefined ? undefined : table[word.toLowerCase()];

/**
 * `effect.roll-dice-treasure-per-even-win`: "Roll X six-sided dice, where X is the number of Bobbleheads you control. Create a tapped Treasure token for each even result. If you rolled 6
 * exactly seven times, you win the game." (CR 706.1: the dice are rolled together; CR 706.2: each shows a result; CR 111.10: a Treasure; CR 104.2b: an effect may state that a player wins the
 * game). The three sentences are one instruction, joined by `segment.ts`: the engine's `rollDie` with `dice`, a `createToken` for the `diceResultCount` of even results and a `conditional` on
 * the count of one result. Not read: another token, odd results, another outcome than winning the game, a number that is not a number word or a digit, either sentence missing.
 */
export const EFFECT_ROLL_DICE_TREASURE_PER_EVEN_WIN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['roll'],
  cites: [
    'CR 706.1 (Dice)',
    'CR 706.2 (Dice)',
    'CR 111.10 (Tokens)',
    'CR 104.2b (Ending the Game)',
    'CR 107.3c (Variables)',
  ],
  examples: [
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a tapped Treasure token for each even result. if you rolled 6 exactly seven times, you win the game',
    'Roll X six-sided dice, where X is the number of artifacts you control. Create a tapped Treasure token for each even result. If you rolled 6 exactly seven times, you win the game',
  ],
  rejects: [
    'roll X six-sided dice, where X is the number of Bobbleheads you control',
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a tapped Treasure token for each even result',
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a tapped Treasure token for each odd result. if you rolled 6 exactly seven times, you win the game',
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a tapped Food token for each even result. if you rolled 6 exactly seven times, you win the game',
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a Treasure token for each even result. if you rolled 6 exactly seven times, you win the game',
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a tapped Treasure token for each even result. if you rolled 6 exactly seven times, you lose the game',
    'roll X six-sided dice, where X is the number of Bobbleheads you control. create a tapped Treasure token for each even result. if you rolled 6 exactly lots times, you win the game',
    'roll X seven-sided dice, where X is the number of Bobbleheads you control. create a tapped Treasure token for each even result. if you rolled 6 exactly seven times, you win the game',
  ],
  parse: single(
    ID,
    satisfy(
      sequence(
        pattern(/roll X ([a-z]+)-sided dice, where X is /iu),
        family<IrAmount>('amount', { only: ['amount.number-of'] }),
        pattern(
          /\. create a tapped Treasure token for each even result\. if you rolled (\d+) exactly ([a-z]+) times, you win the game(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([head, , tail]) =>
        lookup(SIDES, head[1]) !== undefined &&
        lookup(TIMES, tail[2]) !== undefined &&
        Number(tail[1]) >= 1 &&
        Number(tail[1]) <= (lookup(SIDES, head[1]) ?? 0),
    ),
    ([head, amount, tail]) => {
      const num = (value: number): IrAmount => ({ kind: 'number', value, span: amount.span });
      return {
        verb: 'rollDiceTreasureWin',
        args: {
          dice: amount,
          sides: num(lookup(SIDES, head[1]) ?? 0),
          face: num(Number(tail[1])),
          times: num(lookup(TIMES, tail[2]) ?? 0),
        },
      };
    },
  ),
});

export const ROLL_DICE_COUNT_EFFECT_RULES = [EFFECT_ROLL_DICE_TREASURE_PER_EVEN_WIN];
