/**
 * Effect rule of Mr. House, President and CEO: "Create a 3/3 colorless Robot artifact creature token. If you rolled 6 or higher, instead create that token and a Treasure token." (CR 706.2,
 * 111.2, 608.2c, 614.1a).
 */
import { pattern, satisfy, sequence } from '../../combinators';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.create-token-instead-with-treasure-on-roll';

/**
 * `effect.create-token-instead-with-treasure-on-roll`: "Create a 3/3 colorless Robot artifact creature token. If you rolled 6 or higher, instead create that token and a Treasure token."
 * (CR 706.2: the result of the die that triggered the ability; CR 608.2c: the second sentence replaces what the first would do; CR 111.10: a Treasure). The two sentences are one instruction,
 * joined by `segment.ts`: the engine's `conditional` on `rolledAtLeast` that creates the token and a Treasure, or the token alone. Not read: another token in the second sentence, "that
 * token and" something other than a Treasure token, a number below 2, either sentence missing.
 */
export const EFFECT_CREATE_TOKEN_INSTEAD_WITH_TREASURE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['create'],
  cites: [
    'CR 706.2 (Rolling a Die)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 111.10 (Tokens)',
  ],
  examples: [
    'create a 3/3 colorless Robot artifact creature token. if you rolled 6 or higher, instead create that token and a Treasure token',
    'Create a 2/2 colorless Golem artifact creature token. If you rolled 5 or higher, instead create that token and a Treasure token',
  ],
  rejects: [
    'create a 3/3 colorless Robot artifact creature token',
    'create a 3/3 colorless Robot artifact creature token. if you rolled 6 or higher, instead create that token and a Food token',
    'create a 3/3 colorless Robot artifact creature token. if you rolled 6 or higher, instead create that token',
    'create a 3/3 colorless Robot artifact creature token. if you rolled 1 or higher, instead create that token and a Treasure token',
    'create a 3/3 colorless Robot artifact creature token. if you rolled 6 or lower, instead create that token and a Treasure token',
    'create a 3/3 colorless Robot artifact creature token. if you rolled 6 or higher, instead create that token and two Treasure tokens',
  ],
  parse: single(
    ID,
    satisfy(
      sequence(
        family<Clauses>('effect', { only: ['effect.create-token'] }),
        pattern(
          /\. if you rolled (\d+) or higher, instead create that token and a Treasure token(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([made, tail]) => made.length === 1 && Number(tail[1]) >= 2,
    ),
    ([made, tail]) => {
      const inner = made[0];
      return {
        verb: 'createTokenInsteadWithTreasure',
        args: {
          ...(inner?.args ?? {}),
          min: {
            kind: 'number',
            value: Number(tail[1]),
            span: inner?.span ?? { start: 0, end: 0 },
          },
        },
      };
    },
  ),
});

export const TOKEN_INSTEAD_WITH_TREASURE_EFFECT_RULES = [EFFECT_CREATE_TOKEN_INSTEAD_WITH_TREASURE];
