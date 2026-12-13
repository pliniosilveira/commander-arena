/**
 * Effect rule of Canoptek Wraith (issue 162, deck Necron Dynasties): "Choose a land you control. Then search your library for up to two basic land cards which have the same name as the
 * chosen land, put them onto the battlefield tapped, then shuffle." The lowering is in `lower/choose-land-search-same-name.ts`.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.choose-land-search-same-name';

/**
 * `effect.choose-land-search-same-name`: "choose a land you control. Then search your library for up to two basic land cards which have the same name as the chosen land, put them onto
 * the battlefield tapped, then shuffle" (Canoptek Wraith; CR 608.2d: the controller chooses as the instruction resolves, not a target; CR 201.2: the cards found have the name of the
 * land chosen; CR 701.23: Search; CR 701.24: Shuffle). The engine's `chooseObjects` of a land the controller controls, then a `search` of basic land cards with `sameNameAs` that choice,
 * onto the battlefield tapped, with a shuffle. Not read: another number of cards, another kind of land or card, a land that is not yours, another destination, no shuffle, no "then".
 */
export const EFFECT_CHOOSE_LAND_SEARCH_SAME_NAME = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 201.2 (Name)',
    'CR 701.23 (Search)',
    'CR 701.24 (Shuffle)',
  ],
  examples: [
    'choose a land you control. then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle',
  ],
  rejects: [
    'choose a land you control',
    'choose a land you control. then search your library for up to three basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle',
    'choose a land an opponent controls. then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle',
    'choose a land you control. then search your library for up to two basic land cards which have the same name as the chosen land, put them into your hand, then shuffle',
    'choose a land you control. then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield, then shuffle',
    'choose a land you control. then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped',
    'choose a land you control. then search your library for up to two land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle',
  ],
  parse: single(
    RULE,
    pattern(
      /choose a land you control\. then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'chooseLandSearchSameName', args: {} }),
  ),
});

/** Quiet: a line this rule does not read ("Choose a creature you control") must stop where it always did. */
export const CHOOSE_LAND_SEARCH_SAME_NAME_EFFECT_RULES = [
  quietly(EFFECT_CHOOSE_LAND_SEARCH_SAME_NAME),
];
