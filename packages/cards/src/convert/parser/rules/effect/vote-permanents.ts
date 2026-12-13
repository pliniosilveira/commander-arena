/**
 * Effect rules of Council's Judgment (CR 701.38): a vote for permanents and the exile of the permanents with the most votes. Each phrase is one template of that card, written whole: the
 * engine's `voteFor` of the nonland permanents the controller does not control, and an `exile` of `mostVotedObjects` (`lower/vote-permanents.ts`). The votes of words are `effect.vote`,
 * the secret votes `effect.secret-vote`.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import type { Clauses } from './operands';
import { single } from './operands';

const WORD_END = '(?![\\p{L}\\p{N}-])';

/**
 * `effect.vote-for-nonland-permanent`: "starting with you, each player votes for a nonland permanent you don't control" (CR 701.38a: each player, starting with the controller and
 * proceeding in turn order, chooses one of the choices; CR 701.38b: the choices may be objects, here the nonland permanents on the battlefield the controller does not control, and
 * none of them is targeted). The engine's `voteFor` of objects, a public vote. Not read: another starting player, "secretly", another kind of permanent, "an additional time", words after.
 */
export const EFFECT_VOTE_FOR_NONLAND_PERMANENT = defineRule<Clauses>({
  id: 'effect.vote-for-nonland-permanent',
  family: 'effect',
  leading: ['starting'],
  cites: [
    'CR 701.38a (Vote)',
    'CR 701.38b (Vote)',
    'CR 701.38c (Vote)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ["starting with you, each player votes for a nonland permanent you don't control"],
  rejects: [
    "starting with you, each player votes for a permanent you don't control",
    'starting with you, each player votes for a nonland permanent an opponent controls',
    'starting with you, each player votes for a nonland permanent',
    "starting with the player to your left, each player votes for a nonland permanent you don't control",
    "starting with you, each player secretly votes for a nonland permanent you don't control",
    "starting with you, each player votes for a nonland permanent you don't control an additional time",
    "starting with you, each player votes for a nonland permanent you don't control, then draw a card",
    "starting with you, each opponent votes for a nonland permanent you don't control",
  ],
  parse: single(
    'effect.vote-for-nonland-permanent',
    pattern(
      new RegExp(
        `starting with you, each player votes for a nonland permanent you don['’]t control${WORD_END}`,
        'iu',
      ),
    ),
    () => ({ verb: 'voteForNonlandPermanent', args: {} }),
  ),
});

/**
 * `effect.exile-most-voted`: "exile each permanent with the most votes or tied for most votes" (CR 701.38a, 406.1: the permanents with the greatest number of votes, every one of a tie,
 * are exiled; with no votes, nothing). The engine's `exile` of `mostVotedObjects`. Not read: another action, "target", another reading of the votes.
 */
export const EFFECT_EXILE_MOST_VOTED = defineRule<Clauses>({
  id: 'effect.exile-most-voted',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.38a (Vote)', 'CR 406.1 (Exile)'],
  examples: ['exile each permanent with the most votes or tied for most votes'],
  rejects: [
    'destroy each permanent with the most votes or tied for most votes',
    'exile each creature with the most votes or tied for most votes',
    'exile each permanent with the most votes',
    'exile target permanent with the most votes or tied for most votes',
    'exile each permanent with the most votes or tied for most votes and',
    'exile each permanent with the fewest votes or tied for fewest votes',
  ],
  parse: single(
    'effect.exile-most-voted',
    pattern(
      new RegExp(
        `exile each permanent with the most votes or tied for most votes${WORD_END}`,
        'iu',
      ),
    ),
    () => ({ verb: 'exileMostVoted', args: {} }),
  ),
});

/**
 * `effect.vote-for-graveyard-card`: "starting with you, each player votes for an artifact, creature, or enchantment card in your graveyard" (CR 701.38a, 701.38b: the choices are the
 * cards of the controller's graveyard of those types, none of them targeted; CR 404.1). The engine's `voteFor` of objects of the zone `graveyard`. Not read: another list of types, another
 * graveyard, another starting player, "secretly", words after.
 */
export const EFFECT_VOTE_FOR_GRAVEYARD_CARD = defineRule<Clauses>({
  id: 'effect.vote-for-graveyard-card',
  family: 'effect',
  leading: ['starting'],
  cites: [
    'CR 701.38a (Vote)',
    'CR 701.38b (Vote)',
    'CR 404.1 (Graveyard)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'starting with you, each player votes for an artifact, creature, or enchantment card in your graveyard',
  ],
  rejects: [
    'starting with you, each player votes for an artifact, creature, or enchantment card in a graveyard',
    'starting with you, each player votes for a creature card in your graveyard',
    'starting with you, each player secretly votes for an artifact, creature, or enchantment card in your graveyard',
    'starting with the player to your left, each player votes for an artifact, creature, or enchantment card in your graveyard',
    'starting with you, each player votes for an artifact, creature, or enchantment card in your graveyard, then draw a card',
  ],
  parse: single(
    'effect.vote-for-graveyard-card',
    pattern(
      new RegExp(
        `starting with you, each player votes for an artifact, creature, or enchantment card in your graveyard${WORD_END}`,
        'iu',
      ),
    ),
    () => ({ verb: 'voteForGraveyardCard', args: {} }),
  ),
});

/**
 * `effect.return-most-voted-to-hand`: "return each card with the most votes or tied for most votes to your hand" (CR 701.38a, 400.3: the cards with the greatest number of votes, every
 * one of a tie, go to their owner's hand; with no votes, nothing). The engine's `moveToZone` of `mostVotedObjects` to the hand. Not read: another zone, "target", another reading of the
 * votes.
 */
export const EFFECT_RETURN_MOST_VOTED_TO_HAND = defineRule<Clauses>({
  id: 'effect.return-most-voted-to-hand',
  family: 'effect',
  leading: ['return'],
  cites: ['CR 701.38a (Vote)', 'CR 400.3 (General)'],
  examples: ['return each card with the most votes or tied for most votes to your hand'],
  rejects: [
    'return each card with the most votes or tied for most votes to the battlefield',
    'return each card with the most votes to your hand',
    'return target card with the most votes or tied for most votes to your hand',
    'return each card with the fewest votes or tied for fewest votes to your hand',
    'return each card with the most votes or tied for most votes to your hand and',
  ],
  parse: single(
    'effect.return-most-voted-to-hand',
    pattern(
      new RegExp(
        `return each card with the most votes or tied for most votes to your hand${WORD_END}`,
        'iu',
      ),
    ),
    () => ({ verb: 'returnMostVotedToHand', args: {} }),
  ),
});

export const VOTE_PERMANENTS_EFFECT_RULES = [
  EFFECT_VOTE_FOR_NONLAND_PERMANENT,
  EFFECT_EXILE_MOST_VOTED,
  EFFECT_VOTE_FOR_GRAVEYARD_CARD,
  EFFECT_RETURN_MOST_VOTED_TO_HAND,
];
