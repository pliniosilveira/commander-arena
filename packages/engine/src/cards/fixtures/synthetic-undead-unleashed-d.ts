/**
 * SYNTHETIC CARDS FOR GROUPS 7 AND 8 OF THE UNDEAD UNLEASHED DECK. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "Each player mills three cards. Exile up to two creature cards put into graveyards this way" (`ChooseSelector.fromMoved` with `fromAnyGraveyard` of a
 * `moveToZone` into exile, CR 608.2c, 400.7j) and "Create an X/X token, where X is the total power of the cards exiled this way" (`Amount` `movedTotal`, CR 208.1, 608.2h). Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Effect, TokenDefinition } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const mills: Effect = { kind: 'mill', player: { kind: 'eachPlayer' }, count: 3 };

/** "Exile <up to N | a> creature card(s) from among the cards put into graveyards this way": from every graveyard, none up to `count`. */
const exileMilledCreatures = (count: number): Effect => ({
  kind: 'moveToZone',
  objects: {
    kind: 'choose',
    filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
    count,
    optional: true,
    fromMoved: true,
    fromAnyGraveyard: true,
  },
  to: 'exile',
});

const ZOMBIE: TokenDefinition = {
  name: 'Zombie',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['U'],
  power: 0,
  toughness: 0,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

export const SYNTHETIC_UNDEAD_UNLEASHED_D_LIST: readonly CardDefinition[] = [
  // "Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way."
  singleFace({
    name: 'SYNTHETIC Mill Exile Total',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          mills,
          exileMilledCreatures(2),
          {
            kind: 'createToken',
            token: {
              kind: 'custom',
              definition: ZOMBIE,
              ptAmount: { kind: 'movedTotal', stat: 'power' },
            },
            count: 1,
          },
        ],
      },
    },
  }),
  // "Each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, you gain 3 life."
  singleFace({
    name: 'SYNTHETIC Mill Exile One',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, you gain 3 life.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          mills,
          exileMilledCreatures(1),
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
          },
        ],
      },
    },
  }),
];
