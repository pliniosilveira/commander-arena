// "Prevent all damage that sources of the color of your choice would deal this turn." (Prismatic Strands, the Mystic Intellect deck): a `chooseColor` of the resolution, then a
// `preventDamage` shield whose `byFilter` is `chosenColor`: the color chosen is fixed as the spell resolves, and the colors of each source are read as its damage would be dealt.
// Pins: CR 608.2d (a choice made as the spell resolves), CR 615.1 (a prevention effect watches each damage event), CR 609.7a (damage from a source), CR 611.2c (a prevention effect changes
// the rules of the game: a source that is that color later is covered), CR 105.1 (the five colors), CR 514.2 (this turn).
// The cards are SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const STRANDS = 'SYNTHETIC Color Fog'; // instant: prevent all damage that sources of the color of your choice would deal this turn
const RED = 'SYNTHETIC Red 2/2';
const BEARS = 'Grizzly Bears'; // green 2/2
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const SHIELD: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'chooseColor' },
    {
      kind: 'preventDamage',
      scope: 'all',
      amount: 'all',
      to: { kind: 'any' },
      byFilter: { chosenColor: true },
      duration: 'untilEndOfTurn',
    },
  ],
};

const strands: CardDefinition = singleFaceCard({
  name: STRANDS,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC',
  spell: { effect: SHIELD },
});
const red: CardDefinition = singleFaceCard({
  name: RED,
  manaCost: ['1', 'R'],
  types: ['creature'],
  subtypes: ['Goblin'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText: '',
});

/** Seat 1 attacks with a red and a green creature and holds a Bolt; seat 0 holds the shield and a red creature to cast later. */
const table = (): ScenarioGame =>
  scenario()
    .define(strands)
    .define(red)
    .seat(0)
    .library(...LIBRARY)
    .hand(STRANDS, BOLT)
    .battlefield('Plains', 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .hand(BOLT, RED)
    .battlefield('Mountain', 'Mountain', 'Mountain', RED, BEARS)
    .at('precombatMain', { active: 1 })
    .build();

const cast = (g: ScenarioGame, color: string): void => {
  g.act(1).pass();
  g.act(0).cast(STRANDS, { pay: true });
  g.passAll();
  g.expect.pending('chooseOption', 0);
  g.act(0).chooseOption(color);
};

describe('the card', () => {
  test('is valid', () => {
    expect(validateCard(strands)).toEqual([]);
  });

  test('the color is asked as the spell resolves, not as it is cast', () => {
    const g = table();
    g.act(1).pass();
    g.act(0).cast(STRANDS, { pay: true });
    g.expect.pending('priority', 0);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected a color question, got ${d?.kind}`);
    expect(d.purpose).toBe('resolvingColor');
  });
});

describe('red chosen', () => {
  test('a red spell cast after it resolved deals no damage (CR 611.2c: read as the damage would be dealt)', () => {
    const g = table();
    cast(g, 'R');
    const life = g.state.seats[0]?.life ?? 0;
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, life);
  });

  test('my own red source is stopped too: every source of that color', () => {
    const g = table();
    cast(g, 'R');
    const life = g.state.seats[1]?.life ?? 0;
    g.act(1).pass();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, life);
  });

  test('in combat the red attacker deals nothing and the green one deals its damage', () => {
    const g = table();
    cast(g, 'R');
    const life = g.state.seats[0]?.life ?? 0;
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: RED, target: { player: 0 } },
      { attacker: BEARS, target: { player: 0 } },
    ]);
    g.advanceTo('combatDamage');
    g.expect.life(0, life - 2);
  });

  test('it ends with the turn: the next turn a red spell deals its damage', () => {
    const g = table();
    cast(g, 'R');
    g.advanceTo('upkeep', { turn: g.state.turn.number + 1 });
    const life = g.state.seats[1]?.life ?? 0;
    g.passAll();
    g.advanceTo('precombatMain');
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, life - 3);
  });
});

test('green chosen: the green attacker is stopped and the red one is not; the shield holds plain green', () => {
  const g = table();
  cast(g, 'G');
  const shield = g.state.continuousEffects.find((e) => e.change.kind === 'preventDamage');
  expect(shield?.change).toMatchObject({ sourceFilter: { filter: { colors: ['G'] } } });
  const life = g.state.seats[0]?.life ?? 0;
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([
    { attacker: RED, target: { player: 0 } },
    { attacker: BEARS, target: { player: 0 } },
  ]);
  g.advanceTo('combatDamage');
  g.expect.life(0, life - 2);
});
