/**
 * Effect rules of group 5 of the Gisa deck (issue 41, D-478 to D-483): "have target player lose life equal to ..." (Gempalm Polluter), the words after "you may" of
 * "you may have target player lose life equal to the number of Zombies on the battlefield".
 */
import { chain, literal, map, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import type { Clauses } from './operands';
import { discardAction, lifeAction, millAction } from './player';

/**
 * `effect.have-player-life`: "have target player lose life equal to the number of Zombies on the battlefield", "have each opponent lose 2 life", "have target opponent gain 3
 * life" (CR 119.3, 608.2d): the instruction of a player that another player's ability makes them follow; it is the life instruction `effect.player` reads with "have" before
 * the player and the plain verb after it. The "you may" before it is the sentence's (the controller of the ability chooses). One player noun of the player family, one
 * life instruction, nothing else of "have": "have ~ ..." and the other verbs after "have" are other rules.
 */
export const EFFECT_HAVE_PLAYER_LIFE = defineRule<Clauses>({
  id: 'effect.have-player-life',
  family: 'effect',
  leading: ['have'],
  cites: ['CR 119.3 (Life)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 115.1 (Targets)'],
  examples: [
    'have target player lose life equal to the number of Zombies on the battlefield',
    'have target opponent lose 2 life',
    'have each opponent lose 1 life',
    'have target player gain 3 life',
    'have target player lose life equal to the number of creatures you control',
  ],
  rejects: [
    'have target player loses 2 life',
    'have target player lose life',
    'have target player lose 2',
    'have you lose 2 life',
    'have target creature lose 2 life',
    'have target player lose 2 life and draw a card',
    'have lose 2 life',
    'target player lose 2 life',
    'have target player draw a card',
  ],
  parse: map(
    chain(
      sequence(
        literal('have '),
        // A player other than "you": "have you lose 2 life" is not a thing a card says.
        satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det !== 'you'),
        literal(' '),
      ),
      ([, subject]) => lifeAction(subject, true, 'effect.have-player-life'),
    ),
    (clause): Clauses => [clause],
  ),
});

/**
 * `effect.have-player-mill`: "have target player mill two cards" (Extractor Demon), "have each opponent mill X cards" (CR 701.17a, 608.2d): the mill instruction of a player
 * that another player's ability makes them follow, read like the life instruction of `effect.have-player-life`; the "you may" before it is the sentence's. One player noun other
 * than "you", one mill in the base form, nothing else of "have".
 */
export const EFFECT_HAVE_PLAYER_MILL = defineRule<Clauses>({
  id: 'effect.have-player-mill',
  family: 'effect',
  leading: ['have'],
  cites: ['CR 701.17 (Mill)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 115.1 (Targets)'],
  examples: [
    'have target player mill two cards',
    'have target opponent mill three cards',
    'have each opponent mill a card',
    'have target player mill X cards',
  ],
  rejects: [
    'have target player mills two cards',
    'have target player mill',
    'have target player mill cards',
    'have you mill two cards',
    'have target creature mill two cards',
    'have mill two cards',
    'target player mill two cards',
    'have target player draw a card',
  ],
  parse: map(
    chain(
      sequence(
        literal('have '),
        satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det !== 'you'),
        literal(' '),
      ),
      ([, subject]) => millAction(subject, true, 'effect.have-player-mill'),
    ),
    (clause): Clauses => [clause],
  ),
});

/**
 * `effect.have-player-discard`: "have target opponent discard a card at random" (Nath of the Gilt-Leaf; CR 701.9, 701.9b, 608.2d), the discard instruction of a player that
 * another player's ability makes them follow, read like `effect.have-player-mill`; the "you may" before it is the sentence's. One player noun other than "you", one discard of
 * a number of cards in the base form, at random or by the player's choice. Not read: "their hand", "up to", "unless", "you".
 */
export const EFFECT_HAVE_PLAYER_DISCARD = defineRule<Clauses>({
  id: 'effect.have-player-discard',
  family: 'effect',
  leading: ['have'],
  cites: ['CR 701.9 (Discard)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 115.1 (Targets)'],
  examples: [
    'have target opponent discard a card at random',
    'have target player discard two cards',
    'have each opponent discard a card',
  ],
  rejects: [
    'have target player discards a card',
    'have target player discard',
    'have you discard a card',
    'have target creature discard a card',
    'have target player discard their hand',
    'have target player discard up to two cards',
    'have target player discard a card unless they discard a land card',
    'target player discard a card',
  ],
  parse: map(
    chain(
      sequence(
        literal('have '),
        satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det !== 'you'),
        literal(' '),
      ),
      ([, subject]) =>
        satisfy(discardAction(subject, true, 'effect.have-player-discard'), (clause) =>
          Object.keys(clause.args).every((k) => ['player', 'amount', 'random'].includes(k)),
        ),
    ),
    (clause): Clauses => [clause],
  ),
});

export const GISA_G5_EFFECT_RULES = [
  EFFECT_HAVE_PLAYER_LIFE,
  EFFECT_HAVE_PLAYER_MILL,
  EFFECT_HAVE_PLAYER_DISCARD,
];
