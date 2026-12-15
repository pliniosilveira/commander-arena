// "At the beginning of your upkeep, put a night counter on ~. Then if it has eight or more night counters on it, remove all of them and create eight colorless snow artifact tokens named
// Replicated Ring with "{T}: Add one mana of any color."" (Replicating Ring, with the AST the parser lowers it to).
// Pins: CR 603.4 / 608.2c (the count is checked as the ability resolves, after the counter was put), CR 122.1 (counters), CR 111.4 (a token has the name the effect gives it), CR 205.4
// (snow). Cards: a SYNTHETIC artifact defined here and the real Island.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const RING = 'SYNTHETIC Night Ring';
const TOKEN = 'Replicated Ring';

const ring = singleFaceCard({
  name: RING,
  manaCost: ['3'],
  types: ['artifact'],
  supertypes: ['snow'],
  colors: [],
  colorIdentity: [],
  oracleText: 'At the beginning of your upkeep, put a night counter on ~. ...',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'addCounters', objects: { kind: 'this' }, counter: 'night', count: 1 },
          {
            kind: 'conditional',
            condition: {
              kind: 'amountIs',
              amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'night' },
              compare: { cmp: 'atLeast', value: 8 },
            },
            effect: {
              kind: 'sequence',
              effects: [
                { kind: 'removeAllCounters', objects: { kind: 'this' }, counter: 'night' },
                {
                  kind: 'createToken',
                  token: {
                    kind: 'custom',
                    definition: {
                      name: TOKEN,
                      manaCost: null,
                      supertypes: ['snow'],
                      types: ['artifact'],
                      subtypes: [],
                      colors: [],
                      power: null,
                      toughness: null,
                      loyalty: null,
                      defense: null,
                      oracleText: '{T}: Add one mana of any color.',
                      abilities: [
                        { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'anyColor' } },
                      ],
                    },
                  },
                  count: 8,
                },
              ],
            },
          },
        ],
      },
    },
  ],
});

const upkeep = (night: number) => {
  const g = scenario()
    .define(ring)
    .seat(0)
    .battlefield(RING, { counters: { night } })
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island', 'Island')
    .at('end', { active: 1, turn: 2 })
    .build();
  g.advanceTo('upkeep', { turn: 'next' });
  g.passAll();
  return g;
};

const tokens = (g: ReturnType<typeof upkeep>) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.card === null);

describe('put a counter, then at eight or more remove them all and create eight tokens', () => {
  test('the card is valid', () => {
    expect(validateCard(ring)).toEqual([]);
  });

  test('the eighth counter: they are removed and eight named snow tokens appear', () => {
    const g = upkeep(7);
    const ringObject = g.state.objects[g.id(RING)];
    expect(ringObject?.counters.night ?? 0).toBe(0);
    expect(tokens(g)).toHaveLength(8);
    g.expect.invariants();
  });

  test('fewer than eight: the counter stays and no token is created', () => {
    const g = upkeep(3);
    expect(g.state.objects[g.id(RING)]?.counters.night).toBe(4);
    expect(tokens(g)).toHaveLength(0);
  });
});
