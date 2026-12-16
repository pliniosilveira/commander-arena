/**
 * SYNTHETIC CAST-RESTRICTION CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `playersCantCastSpells` (CR 101.2, 601.2, 604.1, 614.12): a permanent that chooses a card type as it enters (`asEntersChoose` of `cardType`
 * among listed `options`, CR 205.2a) and then stops every player from casting spells of the chosen type (`ObjectFilter.chosenCardType`, CR 607.2d). Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

/** "As this creature enters, choose artifact, enchantment, instant, sorcery, or planeswalker." */
const CHOOSE_FIVE: Ability = {
  kind: 'replacement',
  replacement: {
    kind: 'asEntersChoose',
    what: 'cardType',
    options: ['artifact', 'enchantment', 'instant', 'sorcery', 'planeswalker'],
  },
};

/** "Players can't cast spells of the chosen type." */
const PLAYERS_CANT_CAST_CHOSEN: Ability = {
  kind: 'static',
  static: { kind: 'playersCantCastSpells', spells: { chosenCardType: true } },
};

export const SYNTHETIC_CAST_CHOSEN_TYPE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Archon of Quiet',
    manaCost: ['4', 'G', 'W'],
    types: ['creature'],
    subtypes: ['Archon'],
    colors: ['W', 'G'],
    colorIdentity: ['W', 'G'],
    power: 5,
    toughness: 6,
    oracleText:
      "Flying, vigilance, trample. As this creature enters, choose artifact, enchantment, instant, sorcery, or planeswalker. Players can't cast spells of the chosen type.",
    abilities: [
      kw('flying'),
      kw('vigilance'),
      kw('trample'),
      CHOOSE_FIVE,
      PLAYERS_CANT_CAST_CHOSEN,
    ],
  }),
];
