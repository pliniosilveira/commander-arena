/**
 * SYNTHETIC CARDS FOR GROUP 9 OF THE UNDEAD UNLEASHED DECK. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, ~ becomes a copy of
 * that card, except it has this ability" (`becomeCopy` of `moved`, for good, with `withThisAbility`; CR 707.2, 707.9b, 613.2a, 400.7j). Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and none of these is the definition of a real card. The creature has a printed keyword the card it copies lacks, so a test can see the
 * copy replace the printed values (CR 707.2) and keep only the ability that was named.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, ~ becomes a copy of that card, except it has this ability." */
export const MILL_COPY_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'upkeep', whose: 'you' },
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'mill', player: { kind: 'eachPlayer' }, count: 3 },
      {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
          optional: true,
          fromMoved: true,
          fromAnyGraveyard: true,
        },
        to: 'exile',
      },
      {
        kind: 'conditional',
        condition: { kind: 'didPrevious' },
        effect: {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: { kind: 'moved' },
          duration: 'permanent',
          withThisAbility: true,
        },
      },
    ],
  },
};

export const SYNTHETIC_UNDEAD_UNLEASHED_E_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Mill Shifter',
    manaCost: ['3', 'U'],
    types: ['creature'],
    subtypes: ['Shapeshifter'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText:
      'Flying. At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, this creature becomes a copy of that card, except it has this ability.',
    abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }, MILL_COPY_ABILITY],
  }),
];
