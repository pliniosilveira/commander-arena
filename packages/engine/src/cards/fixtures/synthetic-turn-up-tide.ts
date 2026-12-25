/**
 * SYNTHETIC CARDS FOR SKIPPED UNTAP STEPS, A MORPH COST THAT RETURNS LANDS, A CHOICE OF PUMPS AND A SUSPENDED CARD THAT WATCHES SPELLS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of CR 614.10 ("skips their next untap step"), CR 702.37e with a return cost, CR 608.2d (one of two changes of power and toughness) and CR 702.62b (a suspended
 * card that reacts to spells). Names start with "SYNTHETIC ", oracleId is null and the text describes what the AST does; none of this is Oracle text.
 */
import type { Ability, Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const turnedUp = (effect: Effect, extra: object = {}): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'turnedFaceUp', what: { kind: 'this' } },
  effect,
  ...extra,
});

const creature = (
  name: string,
  extra: Partial<Parameters<typeof singleFace>[0]> & { readonly oracleText: string },
): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1', 'U'],
    types: ['creature'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 3,
    ...extra,
  });

const pump = (power: number, toughness: number): Effect => ({
  kind: 'modifyPt',
  objects: { kind: 'target', id: 't1' },
  power,
  toughness,
  duration: 'untilEndOfTurn',
});

export const SYNTHETIC_TURN_UP_TIDE_LIST: readonly CardDefinition[] = [
  creature('SYNTHETIC Morph Tide Elemental', {
    oracleText: 'Morph {1}{U}\nWhen turned face up, each opponent skips their next untap step.',
    abilities: [turnedUp({ kind: 'skipNextUntapStep', player: { kind: 'eachOpponent' } })],
    alternativeCosts: [{ kind: 'morph', cost: [{ kind: 'mana', symbols: ['1', 'U'] }] }],
  }),
  creature('SYNTHETIC Morph Tide Sage', {
    oracleText:
      "Morph—Return two Islands you control to their owner's hand.\nWhen turned face up, draw two cards.",
    abilities: [turnedUp({ kind: 'draw', player: { kind: 'you' }, count: 2 })],
    alternativeCosts: [
      {
        kind: 'morph',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        turnUpReturn: { filter: { subtypes: ['Island'] }, count: 2 },
      },
    ],
  }),
  creature('SYNTHETIC Morph Tide Shaper', {
    oracleText: 'Morph {U}\nWhen turned face up, target creature gets +2/-2 or -2/+2.',
    abilities: [
      turnedUp(
        {
          kind: 'chooseOne',
          options: [
            { label: '+2/-2', effect: pump(2, -2) },
            { label: '-2/+2', effect: pump(-2, 2) },
          ],
        },
        {
          targets: [
            {
              id: 't1',
              what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
            },
          ],
        },
      ),
    ],
    alternativeCosts: [{ kind: 'morph', cost: [{ kind: 'mana', symbols: ['U'] }] }],
  }),
  // A legendary creature that is an Island, to be a commander a return cost returns (CR 903.9b).
  creature('SYNTHETIC Tide Island Dryad', {
    supertypes: ['legendary'],
    types: ['land', 'creature'],
    manaCost: null,
    colors: [],
    colorIdentity: ['U'],
    subtypes: ['Island', 'Dryad'],
    oracleText: '',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Tide Murmur',
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'You gain 1 life.',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
  }),
  creature('SYNTHETIC Suspend Spell Watcher', {
    manaCost: ['7', 'U', 'U', 'U'],
    oracleText:
      'Suspend 2—{U}\nWhenever an opponent casts a spell, if this card is suspended, remove a time counter from it.',
    abilities: [
      {
        kind: 'keyword',
        keyword: { kind: 'suspend', count: 2, cost: [{ kind: 'mana', symbols: ['U'] }] },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'opponent' },
        interveningIf: { kind: 'thisSuspended' },
        functionsIn: 'exile',
        effect: { kind: 'removeCounters', objects: { kind: 'this' }, counter: 'time', count: 1 },
      },
    ],
  }),
];
