/**
 * SYNTHETIC CARDS FOR THE KEYWORD ACTION ASSIMILATE. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `assimilate` (We Are The Borg deck, issue 80): a creature whose enters trigger assimilates a permanent an opponent controls and whose activated ability
 * exiles "the Borg assimilated with this creature" (`assimilatedWithThis`), a sorcery that assimilates a creature card from any graveyard, and a land creature (a Forest Dryad) to show that the
 * other subtypes stay. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_ASSIMILATE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Borg Taker',
    manaCost: ['2', 'U'],
    types: ['creature'],
    subtypes: ['Borg'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature enters, assimilate target nonartifact creature an opponent controls. {U}: Exile the Borg assimilated with this creature.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: {
                zone: 'battlefield',
                types: ['creature'],
                notTypes: ['artifact'],
                controller: 'opponent',
              },
            },
          },
        ],
        effect: { kind: 'assimilate', what: { kind: 'target', id: 't1' } },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['U'] }],
        effect: { kind: 'exile', objects: { kind: 'assimilatedWithThis' } },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Borg Beam',
    manaCost: ['1', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Assimilate target creature card from a graveyard.',
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'graveyard', types: ['creature'] } },
        },
      ],
      effect: { kind: 'assimilate', what: { kind: 'target', id: 't1' } },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Dryad Arbor',
    manaCost: null,
    types: ['land', 'creature'],
    subtypes: ['Forest', 'Dryad'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '(Dryad Arbor is a green creature land. Forest Dryad.)',
  }),
];
