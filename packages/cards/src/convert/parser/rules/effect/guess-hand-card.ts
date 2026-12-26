/**
 * Effect rule of The Seventh Doctor: a card of the hand is chosen, the defending player guesses its mana value, and the controller investigates unless they cast it.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.guess-artifacts-cast';

/**
 * `effect.guess-artifacts-cast`: "choose a card in your hand. Defending player guesses whether that card's mana value is greater than the number of artifacts you control. If they
 * guessed wrong, you may cast it without paying its mana cost. If you don't cast a spell this way, investigate." (The Seventh Doctor; CR 608.2d, 202.3, 608.2g, 701.16a): four
 * sentences that the segmenter keeps together. Not read: another number or quality guessed, another guesser.
 */
export const EFFECT_GUESS_ARTIFACTS_CAST = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 608.2g (Resolving Spells and Abilities)',
  ],
  examples: [
    "choose a card in your hand. Defending player guesses whether that card's mana value is greater than the number of artifacts you control. If they guessed wrong, you may cast it without paying its mana cost. If you don't cast a spell this way, investigate",
  ],
  rejects: [
    "choose a card in your hand. Defending player guesses whether that card's mana value is greater than the number of creatures you control. If they guessed wrong, you may cast it without paying its mana cost. If you don't cast a spell this way, investigate",
    "choose a card in your hand. Defending player guesses whether that card's mana value is greater than the number of artifacts you control. If they guessed wrong, you may cast it without paying its mana cost",
  ],
  parse: single(
    ID,
    pattern(
      /choose a card in your hand\. defending player guesses whether that card['’]s mana value is greater than the number of artifacts you control\. if they guessed wrong, you may cast it without paying its mana cost\. if you don['’]t cast a spell this way, investigate(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'guessArtifactsCast', args: {} }),
  ),
});

export const GUESS_HAND_CARD_EFFECT_RULES = [EFFECT_GUESS_ARTIFACTS_CAST];
