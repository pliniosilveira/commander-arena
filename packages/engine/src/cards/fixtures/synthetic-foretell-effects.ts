/**
 * SYNTHETIC CARDS FOR THE EFFECTS THAT MAKE A CARD FORETOLD AND THE THINGS THAT READ FORETELL. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `becomeForetold` (CR 702.143d), `ObjectFilter.foretold` and `hasForetell` (CR 702.143a, 702.143c), `ManaAbility.spendOnly.foretell` (CR 106.6) and the static
 * ability `firstForetellFree` (CR 702.143a, 116.2h). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is
 * the definition of a real card.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const FORETOLD_YOURS = { zone: 'exile', foretold: true, ownedByYou: true } as const;

/** "Draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}." */
const DRAW_EXILE_FORETOLD: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'draw', player: { kind: 'you' }, count: 1 },
    {
      kind: 'moveToZone',
      objects: { kind: 'choose', filter: { zone: 'hand', controller: 'you' } },
      to: 'exile',
    },
    { kind: 'becomeForetold', objects: { kind: 'moved' }, costReduction: 2 },
  ],
};

export const SYNTHETIC_FORETELL_EFFECTS_LIST: readonly CardDefinition[] = [
  // "When this creature enters, draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}."
  singleFace({
    name: 'SYNTHETIC Foretelling Spirit',
    manaCost: ['4', 'W', 'U'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W', 'U'],
    colorIdentity: ['W', 'U'],
    power: 4,
    toughness: 4,
    oracleText:
      'When this creature enters, draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: DRAW_EXILE_FORETOLD,
      },
    ],
  }),
  // "The first card you foretell each turn costs {0} to foretell."
  singleFace({
    name: 'SYNTHETIC Foretelling Watcher',
    manaCost: ['2', 'W', 'U'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W', 'U'],
    colorIdentity: ['W', 'U'],
    power: 2,
    toughness: 3,
    oracleText: 'The first card you foretell each turn costs {0} to foretell.',
    abilities: [{ kind: 'static', static: { kind: 'firstForetellFree' } }],
  }),
  // "Add {W}{U}. Spend this mana only to foretell cards or cast spells that have foretell."
  singleFace({
    name: 'SYNTHETIC Foretelling Ritual',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W', 'U'],
    oracleText:
      'Add {W}{U}. Spend this mana only to foretell cards or cast spells that have foretell.',
    spell: {
      effect: {
        kind: 'addMana',
        mana: { kind: 'fixed', mana: ['W', 'U'], spendOnly: { foretell: true } },
      },
    },
  }),
  // "You gain 2 life for each foretold card you own in exile."
  singleFace({
    name: 'SYNTHETIC Foretold Tithe',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'You gain 2 life for each foretold card you own in exile.',
    spell: {
      effect: {
        kind: 'gainLife',
        player: { kind: 'you' },
        amount: { kind: 'multiple', factor: 2, of: { kind: 'countOf', filter: FORETOLD_YOURS } },
      },
    },
  }),
  // "Return target card with foretell from your graveyard to your hand."
  singleFace({
    name: 'SYNTHETIC Foretell Recall',
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Return target card with foretell from your graveyard to your hand.',
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', controller: 'you', hasForetell: true },
          },
        },
      ],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'hand',
      },
    },
  }),
];
