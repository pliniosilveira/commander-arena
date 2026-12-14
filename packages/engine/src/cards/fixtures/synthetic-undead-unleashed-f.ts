/**
 * SYNTHETIC CARDS FOR GROUP 10 OF THE UNDEAD UNLEASHED DECK. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control" (`moveToZone` to the battlefield of
 * a `choose` with `eachGraveyard`: one card required from each graveyard, all entering together, CR 608.2d, 404.1, 400.7, 110.2a) and, for group 13, of "As an additional cost to cast
 * this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for each card exiled this way" (`Cost` `exileAnyFromGraveyard`, CR 118.8, 601.2b,
 * 601.2f, 607.2a). Names start with "SYNTHETIC "; oracleId is null. The
 * text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const moved = { kind: 'moved' } as const;

/** "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control." */
const returnOneFromEach: Effect = {
  kind: 'moveToZone',
  objects: {
    kind: 'choose',
    filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
    eachGraveyard: true,
  },
  to: 'battlefield',
  controller: 'you',
};

export const SYNTHETIC_UNDEAD_UNLEASHED_F_LIST: readonly CardDefinition[] = [
  // The return alone.
  singleFace({
    name: 'SYNTHETIC Each Grave Return',
    manaCost: ['3', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control.",
    spell: { effect: returnOneFromEach },
  }),
  // "..., They're black Zombies in addition to their other colors and types and they gain decayed."
  singleFace({
    name: 'SYNTHETIC Each Grave Decayed',
    manaCost: ['3', 'B', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control. They're black Zombies in addition to their other colors and types and they gain decayed.",
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          returnOneFromEach,
          {
            kind: 'setColors',
            objects: moved,
            colors: ['B'],
            additive: true,
            duration: 'permanent',
          },
          {
            kind: 'setTypes',
            objects: moved,
            subtypes: ['Zombie'],
            additive: true,
            duration: 'permanent',
          },
          {
            kind: 'grantKeyword',
            objects: moved,
            keyword: { kind: 'decayed' },
            duration: 'permanent',
          },
        ],
      },
    },
  }),
  // "As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for each card exiled this way."
  singleFace({
    name: 'SYNTHETIC Tomb Turtle',
    manaCost: ['6', 'B', 'B'],
    types: ['creature'],
    subtypes: ['Zombie', 'Turtle'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 4,
    toughness: 4,
    oracleText:
      'As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for each card exiled this way.',
    additionalCosts: [
      {
        kind: 'exileAnyFromGraveyard',
        filter: { types: ['creature'] },
        linked: true,
      },
    ],
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: { kind: 'this' },
          amount: { kind: 'multiple', factor: 2, of: { kind: 'exiledAsCost' } },
        },
      },
    ],
  }),
];
