/**
 * Effect rule of Zaffai, Thunder Conductor (Prismari Performance deck): "~ deals 10 damage to an opponent chosen at random" (CR 101.4, 120.3). Nobody chooses and nothing is targeted: the
 * game picks one of the opponents still in the game with its seeded generator as the effect resolves (the engine's `dealDamage` with `randomOpponent`).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, single } from './operands';

const ID = 'effect.damage-opponent-chosen-at-random';

/**
 * `effect.damage-opponent-chosen-at-random`: "~ deals 10 damage to an opponent chosen at random" (CR 101.4 (APNAP), 120.3 (Damage); Zaffai, Thunder Conductor). One opponent of the
 * controller, picked by the game, at a table of any size. Not read: a target ("target opponent chosen at random" is the target noun rule's), a group ("each opponent"), "a random opponent"
 * without the words, a player who is not an opponent, "from among", a creature or another recipient added after it.
 */
export const EFFECT_DAMAGE_OPPONENT_CHOSEN_AT_RANDOM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 101.4 (APNAP)', 'CR 120.3 (Damage)'],
  examples: [
    '~ deals 10 damage to an opponent chosen at random',
    '~ deals X damage to an opponent chosen at random',
  ],
  rejects: [
    '~ deals 10 damage to target opponent chosen at random',
    '~ deals 10 damage to each opponent chosen at random',
    '~ deals 10 damage to a player chosen at random',
    '~ deals 10 damage to an opponent chosen at random and each creature they control',
    '~ deals 10 damage to an opponent chosen at random from among your opponents',
    '~ deals 10 damage to an opponent',
  ],
  parse: single(
    ID,
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      // A word after it ("... at random and ...", "... at random from among ...") is another reading.
      pattern(/ to an opponent chosen at random(?![\p{L}\p{N}])(?! (?:and|from)\b)/iu),
    ),
    ([, amount]: [string, IrAmount, RegExpExecArray]) => ({
      verb: 'damageOpponentChosenAtRandom',
      args: { amount },
    }),
  ),
});

export const DAMAGE_RANDOM_OPPONENT_EFFECT_RULES = [EFFECT_DAMAGE_OPPONENT_CHOSEN_AT_RANDOM];
