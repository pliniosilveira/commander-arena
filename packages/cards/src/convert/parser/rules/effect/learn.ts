/**
 * Effect rule of the keyword action "Learn" (CR 701.48a): "You may discard a card. If you do, draw a card." plus the choice of a Lesson from outside the game.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.learn';

/**
 * `effect.learn`: "learn" (CR 701.48a). A game of this engine has no cards outside the game, so the Lesson half of the action never has a card to take, and the action is
 * its first half: "You may discard a card. If you do, draw a card." Not read: "learn twice", "learning", "learns", "learn about it", and "if you would learn" (a replacement).
 */
export const EFFECT_LEARN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['learn'],
  cites: ['CR 701.48a (Learn)', 'CR 400.1 (General)'],
  examples: ['learn', 'Learn'],
  rejects: [
    'learn twice',
    'learning',
    'learns',
    'learn about it',
    'learn a lesson',
    'learn X times',
  ],
  parse: single(
    ID,
    pattern(/learn(?![\p{L}\p{N}])(?! (?:twice|about|a |x |it\b|that\b|\d))/iu),
    () => ({ verb: 'learn', args: {} }),
  ),
});

export const LEARN_EFFECT_RULES = [EFFECT_LEARN].map(quietly);
