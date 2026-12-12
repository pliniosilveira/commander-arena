/**
 * SYNTHETIC CARD FOR A CREATURE THAT EXILES CARDS WITH A COUNTER AND HAS THEIR ACTIVATED ABILITIES. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of what the real card of that shape needs from the engine: an activated ability paid with energy that exiles a creature card from any graveyard and puts a
 * counter on the exiled card, and a static ability that gives its permanent every activated ability of all cards in exile (whoever owns them) with a counter of that kind on them.
 * The name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_BRAIN_COUNTERS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Brain Hound',
    manaCost: ['1', 'W', 'U'],
    types: ['artifact', 'creature'],
    subtypes: ['Robot', 'Dog'],
    colors: ['W', 'U'],
    colorIdentity: ['W', 'U'],
    power: 2,
    toughness: 2,
    oracleText:
      'Pay {E}{E}: Choose target creature card in a graveyard. Exile it with a brain counter on it. Activate only as a sorcery. This has all activated abilities of all cards in exile with brain counters on them.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'energy', count: 2 }],
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { types: ['creature'], zone: 'graveyard' } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'target', id: 't1' } },
            { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'brain', count: 1 },
          ],
        },
        timing: 'sorcery',
      },
      {
        kind: 'static',
        static: {
          kind: 'grantActivatedAbilitiesOfLinkedExile',
          subject: { kind: 'this' },
          from: {},
          withCounter: 'brain',
        },
      },
    ],
  }),
];
