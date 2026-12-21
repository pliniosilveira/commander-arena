/**
 * Effect rules of the Yuriko deck (Kaito, Dancing Shadow).
 *
 * - `effect.return-one-of-them`: "return one of them to its owner's hand" (CR 603.2c, 608.2d, 400.7): the controller chooses one of the creatures that dealt the combat damage of the batch
 *   trigger, still the same permanents, and returns it. The engine's `moveToZone` to the hand of a `choose` with `fromTriggerSources`; the lowering reads it only in the ability of such a trigger.
 * - `effect.loyalty-twice-this-turn`: "activate loyalty abilities of ~ twice this turn rather than only once" (CR 606.3), after "you may": a permission for the permanent with the ability, not
 *   an instruction to accept or decline; the lowering reads it only with that "you may". The engine's `loyaltyTimesThisTurn` of 2.
 * - `effect.planeswalkers-loyalty-twice-this-turn`: "activate the loyalty abilities of planeswalkers you control twice this turn rather than only once" (Urza Assembles the Titans, CR 606.3,
 *   611.2c), after "you may": the same permission for every planeswalker the controller controls this turn, including one that comes later (a rule of the game, not a change of objects).
 *   The engine's `yourPlaneswalkersLoyaltyTimesThisTurn` of 2.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const RETURN_ONE_OF_THEM = 'effect.return-one-of-them';
const LOYALTY_TWICE = 'effect.loyalty-twice-this-turn';
const PLANESWALKERS_LOYALTY_TWICE = 'effect.planeswalkers-loyalty-twice-this-turn';

export const EFFECT_RETURN_ONE_OF_THEM = defineRule<Clauses>({
  id: RETURN_ONE_OF_THEM,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.7 (Zones)',
  ],
  examples: ["return one of them to its owner's hand", "Return one of them to its owner's hand"],
  rejects: [
    "return two of them to its owner's hand",
    'return one of them to your hand',
    "return them to their owners' hands",
    "return one of them to its owner's hand and draw a card",
    'return one of them to the battlefield',
    "return one of those creatures to its owner's hand",
  ],
  parse: single(
    RETURN_ONE_OF_THEM,
    pattern(
      new RegExp(
        `return one of them to its owner['’]s hand${BOUNDARY}(?!\\s+and${BOUNDARY}|,)`,
        'iu',
      ),
    ),
    () => ({ verb: 'returnOneOfThem', args: {} }),
  ),
});

export const EFFECT_LOYALTY_TWICE_THIS_TURN = defineRule<Clauses>({
  id: LOYALTY_TWICE,
  family: 'effect',
  leading: ['activate'],
  cites: ['CR 606.3 (Loyalty Abilities)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'activate loyalty abilities of ~ twice this turn rather than only once',
    'Activate loyalty abilities of ~ twice this turn rather than only once',
  ],
  rejects: [
    'activate loyalty abilities of ~ three times this turn rather than only once',
    'activate loyalty abilities of planeswalkers you control twice this turn rather than only once',
    'activate loyalty abilities of ~ twice each turn rather than only once',
    'activate loyalty abilities of ~ twice this turn',
    'activate loyalty abilities of ~ twice this turn rather than only once and draw a card',
    'activate loyalty abilities of each planeswalker twice this turn rather than only once',
  ],
  parse: single(
    LOYALTY_TWICE,
    pattern(
      new RegExp(
        `activate loyalty abilities of ~ twice this turn rather than only once${BOUNDARY}(?!\\s+and${BOUNDARY}|,)`,
        'iu',
      ),
    ),
    () => ({ verb: 'loyaltyTwiceThisTurn', args: {} }),
  ),
});

export const EFFECT_PLANESWALKERS_LOYALTY_TWICE_THIS_TURN = defineRule<Clauses>({
  id: PLANESWALKERS_LOYALTY_TWICE,
  family: 'effect',
  leading: ['activate'],
  cites: ['CR 606.3 (Loyalty Abilities)', 'CR 611.2c (Continuous Effects)'],
  examples: [
    'activate the loyalty abilities of planeswalkers you control twice this turn rather than only once',
    'Activate the loyalty abilities of planeswalkers you control twice this turn rather than only once',
  ],
  rejects: [
    'activate the loyalty abilities of planeswalkers you control three times this turn rather than only once',
    'activate the loyalty abilities of planeswalkers you control twice each turn rather than only once',
    'activate the loyalty abilities of planeswalkers you control twice this turn',
    'activate the loyalty abilities of planeswalkers your opponents control twice this turn rather than only once',
    'activate the loyalty abilities of planeswalkers you control twice this turn rather than only once and draw a card',
    'activate the loyalty abilities of ~ twice this turn rather than only once',
  ],
  parse: single(
    PLANESWALKERS_LOYALTY_TWICE,
    pattern(
      new RegExp(
        `activate the loyalty abilities of planeswalkers you control twice this turn rather than only once${BOUNDARY}(?!\\s+and${BOUNDARY}|,)`,
        'iu',
      ),
    ),
    () => ({ verb: 'planeswalkersLoyaltyTwiceThisTurn', args: {} }),
  ),
});

export const RETURN_ONE_OF_THEM_EFFECT_RULES = [
  EFFECT_RETURN_ONE_OF_THEM,
  EFFECT_LOYALTY_TWICE_THIS_TURN,
  EFFECT_PLANESWALKERS_LOYALTY_TWICE_THIS_TURN,
].map(quietly);
