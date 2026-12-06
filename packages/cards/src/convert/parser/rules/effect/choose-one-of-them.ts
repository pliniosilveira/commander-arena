/**
 * Effect rule of the Exit from Exile deck (Tectonic Giant): "Choose one of them." after "Exile the top two cards of your library." (CR 608.2d, 701.13). The controller chooses one of the cards
 * the instruction before it exiled; what "that card" names afterwards is the card chosen.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.choose-one-of-them';

/**
 * `effect.choose-one-of-them`: "Choose one of them" (CR 608.2d: the player chooses as the effect resolves). Only after an instruction that exiled cards, which the lowering requires. Not
 * read: "choose two of them", "choose one of those cards" (another wording), "an opponent chooses", a second instruction in the sentence.
 */
export const EFFECT_CHOOSE_ONE_OF_THEM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.13 (Exile)'],
  examples: ['Choose one of them', 'choose one of them'],
  rejects: [
    'Choose two of them',
    'Choose one of those',
    'Choose one',
    'Choose one of them and draw a card',
    'An opponent chooses one of them',
    'Choose any of them',
  ],
  parse: single(ID, pattern(/choose one of them(?![\p{L}\p{N}])(?! and\b| then\b|,)/iu), () => ({
    verb: 'chooseOneOfThem',
    args: {},
  })),
});

const NONLAND_ID = 'effect.choose-nonland-card-exiled-this-way';

/**
 * `effect.choose-nonland-card-exiled-this-way`: "Choose a nonland card exiled this way" (Author of Shadows; CR 608.2d: the player chooses as the effect resolves). The controller chooses one
 * nonland card the instruction before it exiled; what "that card" names afterwards is the card chosen. Only after an instruction that exiled cards, which the lowering requires. Not read: another
 * kind of card, "target", "up to", two cards, an opponent choosing, a second instruction in the sentence.
 */
export const EFFECT_CHOOSE_NONLAND_CARD_EXILED_THIS_WAY = defineRule<Clauses>({
  id: NONLAND_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.13 (Exile)'],
  examples: ['Choose a nonland card exiled this way', 'choose a nonland card exiled this way'],
  rejects: [
    'Choose a card exiled this way',
    'Choose a land card exiled this way',
    'Choose target nonland card exiled this way',
    'Choose up to one nonland card exiled this way',
    'Choose two nonland cards exiled this way',
    'An opponent chooses a nonland card exiled this way',
    'Choose a nonland card exiled this way and draw a card',
    'Choose a nonland card',
  ],
  parse: single(
    NONLAND_ID,
    pattern(/choose a nonland card exiled this way(?![\p{L}\p{N}])(?! and\b| then\b|,)/iu),
    () => ({ verb: 'chooseNonlandExiled', args: {} }),
  ),
});

export const CHOOSE_ONE_OF_THEM_EFFECT_RULES = [
  EFFECT_CHOOSE_ONE_OF_THEM,
  EFFECT_CHOOSE_NONLAND_CARD_EXILED_THIS_WAY,
];
