// "{0}: ~ deals 1 damage to target player. If ~ has dealt 3 or more damage this turn, you gain 3 life." (the condition of Chandra, Fire of Kaladesh: "If ~ has dealt 3 or more damage this
// turn, exile her, then return her to the battlefield transformed"; CR 120.3, 608.2c; rule numbers unchecked, the CR text was not available): the damage the permanent itself has dealt
// this turn, to players and to permanents, after prevention (damage that was prevented was never dealt), added up over every damage event; it starts again each turn. The card is the
// SYNTHETIC "Test Pinger", written to the AST the parser lowers.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const PINGER = 'SYNTHETIC Test Pinger';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const pinger = singleFaceCard({
  name: PINGER,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    '{0}: ~ deals 1 damage to target player. If ~ has dealt 3 or more damage this turn, you gain 3 life.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
          {
            kind: 'conditional',
            condition: { kind: 'thisDealtDamageThisTurn', atLeast: 3 },
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
          },
        ],
      },
    },
  ],
});

const board = () =>
  scenario({ seats: 3 })
    .seat(0)
    .define(pinger)
    .library(...LIBRARY)
    .battlefield(PINGER)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

const ping = (g: ReturnType<typeof board>, player: number) => {
  g.act(0).activate(PINGER, { ability: 0, targets: [{ player }], pay: true });
  g.passAll();
};

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(pinger)).toEqual([]);
  });

  test('atLeast is a positive whole number', () => {
    const bad = JSON.parse(JSON.stringify(pinger).replace('"atLeast":3', '"atLeast":0'));
    expect(
      validateCard(bad)
        .map((i) => i.message)
        .join('\n'),
    ).toMatch(/atLeast/);
  });
});

describe('"If ~ has dealt 3 or more damage this turn"', () => {
  test('the damage of earlier activations counts, whoever it was dealt to (CR 120.3)', () => {
    const g = board();
    const life = g.state.seats[0]?.life ?? 0;
    ping(g, 1);
    ping(g, 2);
    expect(g.state.seats[0]?.life).toBe(life);
    ping(g, 1);
    expect(g.state.seats[0]?.life).toBe(life + 3);
  });

  test('two damage is not enough', () => {
    const g = board();
    const life = g.state.seats[0]?.life ?? 0;
    ping(g, 1);
    ping(g, 1);
    expect(g.state.seats[0]?.life).toBe(life);
  });

  test('it starts again the next turn', () => {
    const g = board();
    ping(g, 1);
    ping(g, 1);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    const life = g.state.seats[0]?.life ?? 0;
    ping(g, 1);
    expect(g.state.seats[0]?.life).toBe(life);
  });
});
