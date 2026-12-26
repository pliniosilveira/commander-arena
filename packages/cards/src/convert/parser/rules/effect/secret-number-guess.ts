/**
 * "Secretly choose a number between 1 and 5 that hasn't been chosen. If you do, an opponent guesses which number you chose, then you reveal the number you chose. If they guessed wrong,
 * they lose life equal to the number they guessed and you draw a card. If they guessed right, sacrifice ~." (The Toymaker's Trap; CR 608.2c-d). The whole paragraph is one instruction:
 * each sentence reads the one before.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const TEXT =
  'secretly choose a number between 1 and 5 that hasn’t been chosen. if you do, an opponent guesses which number you chose, then you reveal the number you chose. if they guessed wrong, they lose life equal to the number they guessed and you draw a card. if they guessed right, sacrifice ~';

export const EFFECT_SECRET_NUMBER_GUESS = defineRule<Clauses>({
  id: 'effect.secret-number-guess',
  family: 'effect',
  leading: ['secretly'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [TEXT, TEXT.replace('’', "'")],
  rejects: [
    'secretly choose a number between 1 and 5',
    TEXT.replace('1 and 5', '1 and 6'),
    TEXT.replace(' and you draw a card', ''),
    TEXT.replace('. if they guessed right, sacrifice ~', ''),
    TEXT.replace('an opponent guesses', 'each opponent guesses'),
    `${TEXT} and draw a card`,
  ],
  parse: single(
    'effect.secret-number-guess',
    pattern(
      new RegExp(
        `${TEXT.replaceAll('.', '\\.').replace('’', "['’]")}${BOUNDARY}(?!\\s+and\\b)`,
        'iu',
      ),
    ),
    () => ({ verb: 'secretNumberGuess', args: {} }),
  ),
});
