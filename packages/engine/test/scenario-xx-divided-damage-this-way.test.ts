// "Whenever a creature dealt damage this way dies this turn, ..." (Ghired's Belligerence): the engine's `delayedDies` with `ifDamageDealt`, after a `dealDividedDamage` or a
// `dealDamage`. Pins: CR 120.3 (damage dealt by the spell), CR 615.6 (prevented damage is not dealt), CR 603.7 and 603.7c (a delayed triggered ability about the object that was
// damaged), CR 700.4 (dies), CR 514.2 (it ends with the turn), CR 601.2d (the division is announced as the spell is cast). Cards are defined here, no real card.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Effect, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const DIVIDED = 'SYNTHETIC Divided Reprisal'; // {R} sorcery: 3 divided among any number of target creatures; each creature dealt damage this way dies this turn: you gain 2 life
const SINGLE = 'SYNTHETIC Single Reprisal'; // {R} sorcery: 2 damage to target creature; the creature dealt damage this way dies this turn: you gain 2 life
const SINGLE_TWO = 'SYNTHETIC Single Reprisal Two'; // the same card under another name, to cast it twice
const WALL = 'SYNTHETIC Prevention Wall'; // {1} creature 0/4: prevent all damage that would be dealt to it
const V22 = 'SYNTHETIC Vanilla 2/2';
const V33 = 'SYNTHETIC Vanilla 3/3';

const gain: Effect = { kind: 'gainLife', player: { kind: 'you' }, amount: 2 };

const divided: CardDefinition = singleFace({
  name: DIVIDED,
  manaCost: ['R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: 3 damage divided among any number of target creatures.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { types: ['creature'] } },
        divide: { total: 3 },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'dealDividedDamage', to: { kind: 'target', id: 't1' } },
        {
          kind: 'delayedDies',
          objects: { kind: 'target', id: 't1' },
          ifDamageDealt: true,
          effect: gain,
        },
      ],
    },
  },
});

const single: CardDefinition = singleFace({
  name: SINGLE,
  manaCost: ['R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: 2 damage to target creature.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
        {
          kind: 'delayedDies',
          objects: { kind: 'target', id: 't1' },
          ifDamageDealt: true,
          effect: gain,
        },
      ],
    },
  },
});

const singleTwo: CardDefinition = {
  ...single,
  name: SINGLE_TWO,
  faces: single.faces.map((f) => ({ ...f, name: SINGLE_TWO })),
};

const wall: CardDefinition = singleFace({
  name: WALL,
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 0,
  toughness: 4,
  oracleText: 'SYNTHETIC: prevent all damage that would be dealt to this creature.',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'preventDamageToThis', subject: { kind: 'this' }, scope: 'all' },
    },
  ],
});

function board(): ScenarioGame {
  return scenario({ seats: 3 })
    .define(divided)
    .define(single)
    .define(singleTwo)
    .define(wall)
    .seat(0)
    .life(20)
    .hand(DIVIDED, SINGLE, SINGLE_TWO, 'Murder')
    .battlefield('Mountain', { count: 3 })
    .battlefield('Swamp', { count: 3 })
    .seat(1)
    .battlefield(V22, { label: 'a' })
    .seat(2)
    .battlefield(V33, { label: 'b' })
    .battlefield(WALL, { label: 'wall' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('the cards are valid', () => {
  test.each([divided, single, singleTwo, wall])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('ifDamageDealt must be true when present', () => {
    const bad = JSON.parse(JSON.stringify(single)) as CardDefinition;
    const seq = bad.faces[0]?.spell?.effect as unknown as {
      effects: { ifDamageDealt?: unknown }[];
    };
    const delayed = seq.effects[1];
    if (delayed !== undefined) delayed.ifDamageDealt = false;
    expect(validateCard(bad).some((i) => i.path.endsWith('ifDamageDealt'))).toBe(true);
  });
});

describe('divided damage records the creatures it damaged (CR 120.3)', () => {
  test('each creature the shares were dealt to gets a delayed ability, whoever controls it (3 seats)', () => {
    const g = board();
    g.act(0).cast(DIVIDED, { targets: ['a', 'b'], divide: [1, 2], pay: true });
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(2);
    g.expect.life(0, 20);
    g.act(0).cast('Murder', { targets: ['a'], pay: true });
    g.passAll();
    g.expect.life(0, 22);
    g.expect.zone(V22, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('a damaged creature that survives triggers when it dies later, whatever the cause (CR 603.7c)', () => {
    const g = board();
    // 2 + 1: the 2/2 dies of the damage, the 3/3 survives it.
    g.act(0).cast(DIVIDED, { targets: ['a', 'b'], divide: [2, 1], pay: true });
    g.passAll();
    g.expect.zone(V22, 'graveyard', { seat: 1 });
    g.expect.life(0, 22);
    g.act(0).cast('Murder', { targets: ['b'], pay: true });
    g.passAll();
    g.expect.life(0, 24);
    g.expect.invariants();
  });

  test('a creature that was not damaged triggers nothing when it dies', () => {
    const g = board();
    g.act(0).cast(DIVIDED, { targets: ['a'], divide: [3], pay: true });
    g.passAll();
    g.expect.life(0, 22); // 'a' died of the damage: one trigger
    g.act(0).cast('Murder', { targets: ['b'], pay: true });
    g.passAll();
    g.expect.zone(V33, 'graveyard', { seat: 2 });
    g.expect.life(0, 22);
    expect(g.state.delayedTriggers).toHaveLength(0);
    g.expect.invariants();
  });

  test('a share that was prevented is not damage dealt: that creature gets no ability (CR 615.6)', () => {
    const g = board();
    g.act(0).cast(DIVIDED, { targets: ['wall', 'a'], divide: [2, 1], pay: true });
    g.passAll();
    g.expect.damage('wall', 0);
    g.expect.damage('a', 1);
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.act(0).cast('Murder', { targets: ['wall'], pay: true });
    g.passAll();
    g.expect.zone(WALL, 'graveyard', { seat: 2 });
    g.expect.life(0, 20); // the wall was dealt nothing, so its death triggers nothing
    g.expect.invariants();
  });

  test('the abilities end with the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(DIVIDED, { targets: ['a', 'b'], divide: [1, 2], pay: true });
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(2);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});

describe('a single damage effect records its creature too', () => {
  test('damage that is dealt gives the ability, prevented damage does not', () => {
    const g = board();
    g.act(0).cast(SINGLE, { targets: ['wall'], pay: true });
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(0);
    g.act(0).cast(SINGLE_TWO, { targets: ['b'], pay: true });
    g.passAll();
    g.expect.damage('b', 2);
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.act(0).cast('Murder', { targets: ['b'], pay: true });
    g.passAll();
    g.expect.life(0, 22);
    g.expect.invariants();
  });
});
