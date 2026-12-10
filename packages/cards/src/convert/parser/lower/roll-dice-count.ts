/**
 * Lowering of "Roll X six-sided dice, where X is the number of Bobbleheads you control. Create a tapped Treasure token for each even result. If you rolled 6 exactly seven times, you win the
 * game." (Luck Bobblehead; CR 706.1, 706.2, 111.10, 104.2b): the engine's `rollDie` of several dice, a `createToken` counted by `diceResultCount` and a `conditional` on the count of one result.
 */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const numberArg = (clause: IrClause, name: string): number | undefined => {
  const a = arg(clause, name);
  return a?.kind === 'number' ? a.value : undefined;
};

const ROLL_DICE_TREASURE_WIN: Lowering<IrClause, Effects> = {
  head: 'rollDiceTreasureWin',
  id: 'lower.roll-dice-treasure-win',
  needs: [
    'effect:rollDie',
    'effect:createToken',
    'amount:diceResultCount',
    'effect:conditional',
    'condition:diceResultCount',
    'effect:winGame',
  ],
  lower(clause, ctx) {
    const sides = numberArg(clause, 'sides');
    const face = numberArg(clause, 'face');
    const times = numberArg(clause, 'times');
    if (sides === undefined || face === undefined || times === undefined) return failure(clause);
    const dice = amountArg(clause, 'dice', ctx);
    if (!dice.ok) return dice;
    return {
      ok: true,
      value: [
        { kind: 'rollDie', sides, dice: dice.value },
        {
          kind: 'createToken',
          token: { kind: 'preset', preset: 'Treasure' },
          count: { kind: 'diceResultCount', match: { even: true } },
          tapped: true,
        },
        {
          kind: 'conditional',
          condition: {
            kind: 'diceResultCount',
            match: { equals: face },
            compare: { cmp: 'equal', value: times },
          },
          effect: { kind: 'winGame', player: { kind: 'you' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const ROLL_DICE_COUNT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ROLL_DICE_TREASURE_WIN,
];
