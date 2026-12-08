// "This spell costs {1} less to cast if an opponent controls no basic lands" (Hagra Mauling): the condition `opponentControlsNone`.
// Pins: CR 109.4 (a permanent is controlled by one player), CR 601.2f (the cost is determined as the spell is cast), CR 118.7a
// (only generic mana is reduced), CR 205.4 (basic is a supertype). With several opponents one opponent without a basic land is enough.
// The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getView } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const MAULING = singleFace({
  name: 'SYNTHETIC Basicless Mauling',
  manaCost: ['2', 'B', 'B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'This spell costs {1} less to cast if an opponent controls no basic lands.',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 1 },
      condition: {
        kind: 'opponentControlsNone',
        filter: { types: ['land'], supertypes: ['basic'] },
      },
    },
  ],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const costOf = (g: ScenarioGame): readonly string[] | undefined =>
  (getView(g.state, 0).seats[0]?.hand ?? []).find((o) => o.name === MAULING.name)?.castCost;

describe('an opponent controls no basic lands', () => {
  test('a two-player game: the opponent has none, so the cost is reduced', () => {
    const g = scenario()
      .define(MAULING)
      .seat(0)
      .hand(MAULING.name)
      .battlefield('Swamp', { count: 4 })
      .seat(1)
      .build();
    expect(costOf(g)).toEqual(['1', 'B', 'B']);
  });

  test('the opponent controls a basic land: full cost; a nonbasic land does not count', () => {
    const basic = scenario()
      .define(MAULING)
      .seat(0)
      .hand(MAULING.name)
      .battlefield('Swamp', { count: 4 })
      .seat(1)
      .battlefield('Forest')
      .build();
    expect(costOf(basic)).toEqual(['2', 'B', 'B']);
    const nonbasic = scenario()
      .define(MAULING)
      .seat(0)
      .hand(MAULING.name)
      .battlefield('Swamp', { count: 4 })
      .seat(1)
      .battlefield('Command Tower')
      .build();
    expect(costOf(nonbasic)).toEqual(['1', 'B', 'B']);
  });

  test('three seats: one opponent without a basic land is enough, whatever the other has', () => {
    const g = scenario({ seats: 3 })
      .define(MAULING)
      .seat(0)
      .hand(MAULING.name)
      .battlefield('Swamp', { count: 4 })
      .seat(1)
      .battlefield('Forest')
      .seat(2)
      .build();
    expect(costOf(g)).toEqual(['1', 'B', 'B']);
  });

  test('three seats: every opponent has a basic land, full cost', () => {
    const g = scenario({ seats: 3 })
      .define(MAULING)
      .seat(0)
      .hand(MAULING.name)
      .battlefield('Swamp', { count: 4 })
      .seat(1)
      .battlefield('Forest')
      .seat(2)
      .battlefield('Island')
      .build();
    expect(costOf(g)).toEqual(['2', 'B', 'B']);
  });

  test('the reduced cost is what is paid', () => {
    const g = scenario()
      .define(MAULING)
      .seat(0)
      .hand(MAULING.name)
      .battlefield('Swamp', { count: 3 })
      .seat(1)
      .build();
    g.expect.legal(0, { cast: MAULING.name });
    g.act(0).cast(MAULING.name);
    expect(g.state.casting?.totalCost).toEqual(['1', 'B', 'B']);
  });
});
