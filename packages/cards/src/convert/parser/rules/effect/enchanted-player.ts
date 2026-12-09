/**
 * Effect rule of issue 160 (D-629): "Each opponent attacking that player untaps all nonland permanents they control." (Curse of Bounty, CR 701.26a, 508.1): in the body
 * of "Whenever enchanted player is attacked", the opponent who declared the attackers untaps their nonland permanents. The engine's `untap` of the nonland permanents
 * controlled by `triggerPlayer`, which is the player of the attack event; the lowering reads it only in that trigger.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.opponent-attacking-untaps';

export const EFFECT_OPPONENT_ATTACKING_UNTAPS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.26a (Tap and Untap)',
    'CR 508.1 (Declare Attackers Step)',
    'CR 303.4m (Enchantments)',
  ],
  examples: ['each opponent attacking that player untaps all nonland permanents they control'],
  rejects: [
    'each opponent attacking that player untaps all permanents they control',
    'each opponent attacking that player untaps all nonland permanents you control',
    'each opponent attacking you untaps all nonland permanents they control',
    'each opponent untaps all nonland permanents they control',
    'each player attacking that player untaps all nonland permanents they control',
    'each opponent attacking that player untap all nonland permanents they control',
  ],
  parse: single(
    ID,
    pattern(
      /each opponent attacking that player untaps all nonland permanents they control(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'untapAttackingOpponents', args: {} }),
  ),
});

const DAMAGE_RESULT_ID = 'effect.damage-that-player-result';

/**
 * Maddening Hex (CR 120.2, 706.2, 608.2c): "~ deals damage to that player equal to the result": the damage of the natural result of the die the same ability rolled, to the player the
 * trigger is about. The engine's `dealDamage` of `dieResult` to `triggerPlayer`; the lowering reads "that player" in a trigger about a player and "the result" after a roll of the same
 * text. Not read: another recipient, another amount, a number, "each", "its".
 */
export const EFFECT_DAMAGE_THAT_PLAYER_RESULT = defineRule<Clauses>({
  id: DAMAGE_RESULT_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 120.2 (Damage)',
    'CR 706.2 (Roll a Die)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['~ deals damage to that player equal to the result'],
  rejects: [
    '~ deals damage to that player equal to the results',
    '~ deals damage to that player equal to the other result',
    '~ deals damage to that player equal to that result and',
    '~ deals damage to each player equal to the result',
    '~ deals damage to that creature equal to the result',
    '~ deals damage to that players equal to the result',
    '~ deals 2 damage to that player equal to the result',
    '~ deals damage to that player',
    'it deals damage to that player equal to the result',
  ],
  parse: single(
    DAMAGE_RESULT_ID,
    sequence(
      literal('~ deals damage to '),
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      spanned(pattern(/ equal to the result(?![\p{L}\p{N}'’])/iu)),
    ),
    ([, to, result]) => {
      const amount: IrAmount = { kind: 'dieResult', span: result.span };
      return { verb: 'dealDamage', args: { amount, to } };
    },
  ),
});

const ATTACH_RANDOM_ID = 'effect.attach-random-other-opponent';

/**
 * Maddening Hex (CR 303.4m, 701.3, 101.4): "attach ~ to another one of your opponents chosen at random": the Aura with the ability moves to one of its controller's opponents, picked
 * by the game's seeded generator, other than the one it enchants. The engine's `attachToRandomOpponent` with `other`. Not read: another object, "each", a choice that is not random,
 * "an opponent" (that could be the same one), a count.
 */
export const EFFECT_ATTACH_RANDOM_OTHER_OPPONENT = defineRule<Clauses>({
  id: ATTACH_RANDOM_ID,
  family: 'effect',
  leading: ['attach'],
  cites: ['CR 303.4m (Enchantments)', 'CR 701.3 (Attach)', 'CR 101.4 (The Starting Player)'],
  examples: ['attach ~ to another one of your opponents chosen at random'],
  rejects: [
    'attach ~ to an opponent chosen at random',
    'attach ~ to another one of your opponents',
    'attach ~ to another one of your opponents chosen at random.',
    'attach ~ to another one of your opponent chosen at random',
    'attach ~ to another one of your opponents chosen at random and draw a card',
    'attach it to another one of your opponents chosen at random',
    'attach ~ to each of your opponents chosen at random',
    'attach ~ to another one of their opponents chosen at random',
  ],
  parse: single(
    ATTACH_RANDOM_ID,
    sequence(
      literal('attach '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      pattern(/ to another one of your opponents chosen at random(?![\p{L}\p{N}'’])/iu),
    ),
    ([, object]) => ({ verb: 'attachToRandomOpponent', args: { object } }),
  ),
});

const ATTACH_THAT_PLAYER_ID = 'effect.attach-to-that-player';

/**
 * Archnemesis (CR 303.4m, 701.3): "attach ~ to that player": the Aura with the ability moves to the player of the trigger ("that player", bound by the lowering), when it could enchant them.
 * The engine's `attachToPlayer`. Not read: another object, another player ("target player", "an opponent"), "each", more words.
 */
export const EFFECT_ATTACH_TO_THAT_PLAYER = defineRule<Clauses>({
  id: ATTACH_THAT_PLAYER_ID,
  family: 'effect',
  leading: ['attach'],
  cites: ['CR 303.4m (Enchantments)', 'CR 701.3 (Attach)'],
  examples: ['attach ~ to that player'],
  rejects: [
    'attach ~ to that creature',
    'attach ~ to target player',
    'attach ~ to that players',
    'attach ~ to each player',
    'attach it to that player',
    'attach ~ to that player and draw a card',
    'attach ~ to that player.',
  ],
  parse: single(
    ATTACH_THAT_PLAYER_ID,
    sequence(
      literal('attach '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' to '),
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
    ),
    ([, object, , player]) => ({ verb: 'attachToThatPlayer', args: { object, player } }),
  ),
});

export const ENCHANTED_PLAYER_EFFECT_RULES = [
  EFFECT_ATTACH_TO_THAT_PLAYER,
  EFFECT_OPPONENT_ATTACKING_UNTAPS,
  EFFECT_DAMAGE_THAT_PLAYER_RESULT,
  EFFECT_ATTACH_RANDOM_OTHER_OPPONENT,
].map(quietly);
