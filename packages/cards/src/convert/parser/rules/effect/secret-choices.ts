/**
 * Effect rules of the secret choice and secret vote cards that reward or punish the players for what they chose (Mob Verdict, Prisoner's Dilemma; CR 701.38, 101.4): "for each vote an
 * opponent received, ~ deals 2 damage to that player and each creature that player controls", "for each vote you received, draw a card", "~ deals 4 damage to each of them" and "~ deals 12
 * damage to each opponent who chose silence". Each phrase is one template, written whole: the engine's `forEachPlayer`, `repeat` and `dealDamage` of `votesReceived` and
 * `eachPlayerWhoChose` (`lower/secret-choices.ts`). The choice and the vote themselves are `effect.each-player-chooses-words` and `effect.secret-vote`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNameArg, Span } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { VOTE_OPTION } from '../vote-words';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, single } from './operands';

const WORD_END = '(?![\\p{L}\\p{N}-])';

/**
 * `effect.damage-per-opponent-vote`: "for each vote an opponent received, ~ deals 2 damage to that player and each creature that player controls" (CR 701.38a, 120.3, 608.2c: each opponent
 * is dealt the damage once for each vote for them, and so is each creature they control). The engine's `forEachPlayer` over the opponents, running as each, of a `repeat` of `votesReceived`
 * of a `dealDamage` to that player and one to each creature that player controls. Not read: "each player", "you received", another recipient, "that much".
 */
export const EFFECT_DAMAGE_PER_OPPONENT_VOTE = defineRule<Clauses>({
  id: 'effect.damage-per-opponent-vote',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 701.38a (Vote)',
    'CR 120.3 (Damage)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'for each vote an opponent received, ~ deals 2 damage to that player and each creature that player controls',
    'For each vote an opponent received, ~ deals 3 damage to that player and each creature that player controls',
  ],
  rejects: [
    'for each vote a player received, ~ deals 2 damage to that player and each creature that player controls',
    'for each vote you received, ~ deals 2 damage to that player and each creature that player controls',
    'for each vote an opponent received, ~ deals 2 damage to that player',
    'for each vote an opponent received, ~ deals 2 damage to each creature that player controls',
    'for each vote an opponent received, ~ deals 2 damage to that player and each creature they control',
    'for each vote an opponent received, ~ deals 2 damage to that player and each creature that player controls and',
    'for each vote an opponent received, you draw a card',
  ],
  parse: single(
    'effect.damage-per-opponent-vote',
    sequence(
      pattern(/for each vote an opponent received, ~ deals /iu),
      DAMAGE_AMOUNT,
      pattern(new RegExp(` to that player and each creature that player controls${WORD_END}`, 'u')),
    ),
    ([, amount]: [unknown, IrAmount, unknown]) => ({
      verb: 'damagePerOpponentVote',
      args: { amount },
    }),
  ),
});

/**
 * `effect.draw-per-vote-received`: "for each vote you received, draw a card" (CR 701.38a, 121.1, 608.2c: you draw one card for each vote that was for you). The engine's `draw` of
 * `votesReceived`. Not read: another number of cards, "each player", "an opponent received".
 */
export const EFFECT_DRAW_PER_VOTE_RECEIVED = defineRule<Clauses>({
  id: 'effect.draw-per-vote-received',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 701.38a (Vote)', 'CR 121.1 (Draw)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['for each vote you received, draw a card'],
  rejects: [
    'for each vote you received, draw two cards',
    'for each vote an opponent received, draw a card',
    'for each vote they received, draw a card',
    'for each vote you received, draw a card and',
    'for each vote you received, each player draws a card',
    'for each vote, draw a card',
  ],
  parse: single(
    'effect.draw-per-vote-received',
    pattern(new RegExp(`for each vote you received, draw a card${WORD_END}`, 'iu')),
    () => ({ verb: 'drawPerVoteReceived', args: {} }),
  ),
});

/**
 * `effect.damage-each-of-them`: "~ deals 4 damage to each of them" (CR 120.3, 608.2c): "them" is the opponents the "if each opponent chose ..." before it names, so it is every opponent. The
 * engine's `dealDamage` to each opponent. Not read: another recipient, "each of those", "each opponent" (that is a noun phrase of its own).
 */
export const EFFECT_DAMAGE_EACH_OF_THEM = defineRule<Clauses>({
  id: 'effect.damage-each-of-them',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.3 (Damage)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['~ deals 4 damage to each of them', '~ deals 8 damage to each of them'],
  rejects: [
    '~ deals 4 damage to each of those',
    '~ deals 4 damage to each of them and',
    '~ deals 4 damage to each of the opponents',
    '~ deals 4 damage to them',
    'it deals 4 damage to each of them',
  ],
  parse: single(
    'effect.damage-each-of-them',
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      pattern(new RegExp(` to each of them${WORD_END}`, 'u')),
    ),
    ([, amount]: [string, IrAmount, unknown]) => ({ verb: 'damageEachOpponent', args: { amount } }),
  ),
});

function nameArg(name: string, span: Span, rule: string): IrNameArg {
  return { kind: 'name', name, span, rule };
}

/**
 * `effect.damage-opponents-who-chose`: "~ deals 12 damage to each opponent who chose silence" (CR 120.3, 101.4, 608.2d: the opponents whose choice, in the choice earlier in the same text,
 * was that word). The engine's `dealDamage` to `eachPlayerWhoChose`; `validateCard` refuses a word the choice before it does not offer. Not read: "each player who chose", a
 * word that is an article or a count, another recipient.
 */
export const EFFECT_DAMAGE_OPPONENTS_WHO_CHOSE = defineRule<Clauses>({
  id: 'effect.damage-opponents-who-chose',
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    '~ deals 12 damage to each opponent who chose silence',
    '~ deals 2 damage to each opponent who chose fame',
  ],
  rejects: [
    '~ deals 12 damage to each opponent who chose',
    '~ deals 12 damage to each player who chose silence',
    '~ deals 12 damage to each opponent who chose silence and',
    '~ deals 12 damage to each opponent who voted silence',
    '~ deals 12 damage to each opponent who chose a',
  ],
  parse: single(
    'effect.damage-opponents-who-chose',
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      literal(' to each opponent who chose '),
      spanned(
        pattern(
          new RegExp(`(?!(?:a|an|the|each|any|no|all)${WORD_END})(${VOTE_OPTION})${WORD_END}`, 'u'),
        ),
      ),
    ),
    ([, amount, , chosen]) => ({
      verb: 'damageOpponentsWhoChose',
      args: {
        amount,
        option: nameArg(chosen.value[0], chosen.span, 'effect.damage-opponents-who-chose'),
      },
    }),
  ),
});

export const SECRET_CHOICES_EFFECT_RULES = [
  EFFECT_DAMAGE_PER_OPPONENT_VOTE,
  EFFECT_DRAW_PER_VOTE_RECEIVED,
  EFFECT_DAMAGE_EACH_OF_THEM,
  EFFECT_DAMAGE_OPPONENTS_WHO_CHOSE,
];
