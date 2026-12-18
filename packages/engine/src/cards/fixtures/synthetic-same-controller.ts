/**
 * SYNTHETIC CARDS FOR "ANOTHER TARGET ... THAT PLAYER CONTROLS". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `TargetSpec.sameControllerAs` (CR 115.1, 115.3, 109.4, 608.2b), the shape of Breaking of the Fellowship ("Target creature an opponent controls deals damage equal
 * to its power to another target creature that player controls."). Names start with "SYNTHETIC "; oracleId is null; the text describes what the AST does and is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_SAME_CONTROLLER_LIST: readonly CardDefinition[] = [
  // The shape of Goblin Welder (CR 115.1, 608.2b, 701.21a): "{T}: Choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are
  // still legal as this ability resolves, that player sacrifices the artifact and returns the artifact card to the battlefield."
  singleFace({
    name: 'SYNTHETIC Scrap Swapper',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Goblin'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText:
      "{T}: Choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are still legal as this ability resolves, that player sacrifices the artifact and returns the artifact card to the battlefield.",
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } },
          },
          {
            id: 't2',
            what: { kind: 'object', filter: { zone: 'graveyard', types: ['artifact'] } },
            sameControllerAs: 't1',
          },
        ],
        effect: {
          kind: 'conditional',
          condition: { kind: 'allTargetsLegal' },
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'sacrifice', objects: { kind: 'target', id: 't1' }, byController: true },
              {
                kind: 'moveToZone',
                objects: { kind: 'target', id: 't2' },
                to: 'battlefield',
                controller: 'owner',
              },
            ],
          },
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Pit Strike',
    manaCost: ['1', 'R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Target creature an opponent controls deals damage equal to its power to another target creature that player controls.',
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
        },
        {
          id: 't2',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          differentFrom: 't1',
          sameControllerAs: 't1',
        },
      ],
      effect: {
        kind: 'dealDamage',
        amount: { kind: 'powerOf', of: { kind: 'target', id: 't1' } },
        to: { kind: 'target', id: 't2' },
        from: { kind: 'target', id: 't1' },
      },
    },
  }),
  // The shape of Volcanic Offering (CR 601.2c, 115.1, 109.4): "Destroy target creature you don't control and target creature of an opponent's choice you don't control."
  singleFace({
    name: 'SYNTHETIC Grim Offering',
    manaCost: ['1', 'B'],
    types: ['instant'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      "Destroy target creature you don't control and target creature of an opponent's choice you don't control.",
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
        },
        {
          id: 't2',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
          chosenByAnOpponent: true,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
          { kind: 'destroy', objects: { kind: 'target', id: 't2' } },
        ],
      },
    },
  }),
];
