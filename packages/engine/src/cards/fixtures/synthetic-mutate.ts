/**
 * SYNTHETIC MUTATE CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Mutate (CR 702.140) and merging with permanents (CR 730). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not
 * Oracle text. The mutate cost is data on the face (`alternativeCosts`); the merge, the over or under choice and the leaving rules are the engine's (`rules/mutate.ts`,
 * `rules/copiable.ts`, `rules/zones.ts`), so the cards write only their own abilities.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const mana = (...symbols: string[]) => [{ kind: 'mana', symbols }] as const;
const enters = (effect: Extract<Ability, { kind: 'triggered' }>['effect']): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect,
});
const dies = (effect: Extract<Ability, { kind: 'triggered' }>['effect']): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'dies', what: { kind: 'this' } },
  effect,
});

export const SYNTHETIC_MUTATE_LIST: readonly CardDefinition[] = [
  // Mutate {2}{U}{U}, flying, "Whenever this creature mutates, draw a card." A 4/4, so over or under changes the body of a merged permanent.
  singleFace({
    name: 'SYNTHETIC Mutate Drake',
    manaCost: ['4', 'U', 'U'],
    types: ['creature'],
    subtypes: ['Drake'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 4,
    toughness: 4,
    oracleText: 'Mutate {2}{U}{U}. Flying. Whenever this creature mutates, draw a card.',
    alternativeCosts: [{ kind: 'mutate', cost: mana('2', 'U', 'U') }],
    abilities: [
      { kind: 'keyword', keyword: { kind: 'flying' } },
      {
        kind: 'triggered',
        trigger: { kind: 'mutates', what: { kind: 'this' } },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
    ],
  }),
  // Mutate {1}{G}, "When this creature enters, you gain 1 life." and "When this creature dies, you gain 3 life." A 2/2 with trample.
  singleFace({
    name: 'SYNTHETIC Mutate Wolf',
    manaCost: ['2', 'G'],
    types: ['creature'],
    subtypes: ['Wolf'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText:
      'Mutate {1}{G}. Trample. When this creature enters, you gain 1 life. When this creature dies, you gain 3 life.',
    alternativeCosts: [{ kind: 'mutate', cost: mana('1', 'G') }],
    abilities: [
      { kind: 'keyword', keyword: { kind: 'trample' } },
      enters({ kind: 'gainLife', player: { kind: 'you' }, amount: 1 }),
      dies({ kind: 'gainLife', player: { kind: 'you' }, amount: 3 }),
    ],
  }),
  // Mutate {R}: a 1/1 with haste, a cheap way to put a third card in a merged permanent.
  singleFace({
    name: 'SYNTHETIC Mutate Imp',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Imp'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: 'Mutate {R}. Haste.',
    alternativeCosts: [{ kind: 'mutate', cost: mana('R') }],
    abilities: [{ kind: 'keyword', keyword: { kind: 'haste' } }],
  }),
  // A legendary creature card with mutate, for the commander rules (CR 903.3c, 903.9c) and the legend rule.
  singleFace({
    name: 'SYNTHETIC Mutate Legend',
    manaCost: ['2', 'G', 'G'],
    supertypes: ['legendary'],
    types: ['creature'],
    subtypes: ['Beast'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 3,
    toughness: 3,
    oracleText: 'Mutate {1}{G}.',
    alternativeCosts: [{ kind: 'mutate', cost: mana('1', 'G') }],
  }),
  // A creature that is a Human: a mutating creature spell can not target it (CR 702.140a).
  singleFace({
    name: 'SYNTHETIC Mutate Human',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Human', 'Soldier'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: '',
  }),
  // A creature with a static ability, to see that an under component's abilities are there (CR 702.140e): "Other creatures you control get +1/+1."
  singleFace({
    name: 'SYNTHETIC Mutate Lord',
    manaCost: ['2', 'W'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 3,
    oracleText: 'Other creatures you control get +1/+1.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: {
            kind: 'filter',
            filter: { types: ['creature'], controller: 'you' },
            other: true,
          },
          power: 1,
          toughness: 1,
        },
      },
    ],
  }),
];
