// "You may choose not to untap ~ ... {T}: Gain control of target creature for as long as you control ~ and ~ remains tapped." (Rubinia Soulsinger's wording).
// Pins: CR 611.2b (a "for as long as" duration that ends before the effect would begin does nothing), 613.1b, 502.3. All cards are SYNTHETIC or real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { scenario } from '../src/testing/index';

const SINGER = 'SYNTHETIC Lulling Singer';
const SNATCH = 'SYNTHETIC Snatch Creature';
const BEARS = 'Grizzly Bears';

const hold: Ability = {
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  targets: [
    { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
  ],
  effect: {
    kind: 'gainControl',
    objects: { kind: 'target', id: 't1' },
    duration: 'forAsLongAsYouControlThis',
    whileTapped: true,
  },
};

const singer = singleFace({
  name: SINGER,
  manaCost: ['1', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 3,
  oracleText: 'SYNTHETIC',
  abilities: [{ kind: 'static', static: { kind: 'optionalUntap' } }, hold],
});

const untapper = singleFace({
  name: 'SYNTHETIC Alarm',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'untap', objects: { kind: 'target', id: 't1' } },
  },
});

const tapper = singleFace({
  name: 'SYNTHETIC Lull',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'tap', objects: { kind: 'target', id: 't1' } },
  },
});

const reclaim = singleFace({
  name: 'SYNTHETIC Reclaim',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'gainControl', objects: { kind: 'target', id: 't1' }, duration: 'permanent' },
  },
});

const jolt = singleFace({
  name: 'SYNTHETIC Jolt',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'untap', objects: { kind: 'target', id: 't1' } },
        { kind: 'tap', objects: { kind: 'target', id: 't1' } },
      ],
    },
  },
});

const board = () =>
  scenario({ seats: 3 })
    .define(singer)
    .define(untapper)
    .define(tapper)
    .define(reclaim)
    .define(jolt)
    .seat(0)
    .library('Plains', { count: 8 })
    .battlefield(SINGER)
    .battlefield('Island', { count: 4 })
    .hand('SYNTHETIC Alarm', 'SYNTHETIC Lull', 'SYNTHETIC Jolt', 'SYNTHETIC Reclaim')
    .seat(1)
    .library('Plains', { count: 8 })
    .battlefield('Mountain', { count: 2 })
    .battlefield('Island')
    .hand(SNATCH, 'SYNTHETIC Reclaim')
    .seat(2)
    .library('Plains', { count: 8 })
    .battlefield(BEARS)
    .at('precombatMain')
    .build();

type Game = ReturnType<typeof board>;
const holder = (g: Game, name: string) =>
  controllerOf(g.state, g.state.objects[g.id(name)] as never);
const activate = (g: Game) => g.act(0).activate(SINGER, { targets: [{ name: BEARS, seat: 2 }] });

test('the card is valid; whileTapped needs "for as long as you control this"', () => {
  expect(validateCard(singer)).toEqual([]);
  const bad = singleFace({
    ...{ name: 'SYNTHETIC Bad', manaCost: ['G'], types: ['creature'], colors: ['G'] },
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities: [
      { ...hold, effect: { ...hold.effect, duration: 'permanent' } } as unknown as Ability,
    ],
  });
  expect(validateCard(bad)).not.toEqual([]);
});

describe('"for as long as you control this and this remains tapped" (CR 611.2b)', () => {
  test('it takes the creature while the singer stays tapped, in a 3-seat game', () => {
    const g = board();
    activate(g);
    g.passAll();
    expect(holder(g, BEARS)).toBe(0);
    g.expect.invariants();
  });

  test('untapping the singer ends it for good, and tapping it again does not bring it back', () => {
    const g = board();
    activate(g);
    g.passAll();
    g.act(0).cast('SYNTHETIC Alarm', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.passAll();
    expect(holder(g, BEARS)).toBe(2);
    g.act(0).cast('SYNTHETIC Lull', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.passAll();
    expect(holder(g, BEARS)).toBe(2);
  });

  test('untapped in response: it does nothing, even if tapped again before resolving', () => {
    const g = board();
    activate(g);
    g.act(0).cast('SYNTHETIC Alarm', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast('SYNTHETIC Lull', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.passAll();
    g.expect.tapped(SINGER, true);
    expect(holder(g, BEARS)).toBe(2);
  });

  test('untapped in response and left untapped: it does nothing', () => {
    const g = board();
    activate(g);
    g.act(0).cast('SYNTHETIC Alarm', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.passAll();
    expect(holder(g, BEARS)).toBe(2);
  });

  const steal = (g: Game) =>
    g.act(1).cast(SNATCH, { targets: [{ name: SINGER, seat: 0 }], pay: true });

  test('another player taking the singer ends it', () => {
    const g = board();
    activate(g);
    g.passAll();
    g.act(0).pass();
    steal(g);
    g.passAll();
    expect(holder(g, SINGER)).toBe(1);
    expect(holder(g, BEARS)).toBe(2);
  });

  test('control lost and regained before it resolves: it does nothing', () => {
    const g = board();
    activate(g);
    g.act(0).pass();
    // A plain change of control, which (unlike the Snatch) leaves the singer tapped.
    g.act(1).cast('SYNTHETIC Reclaim', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    expect(holder(g, SINGER)).toBe(1);
    g.act(0).cast('SYNTHETIC Reclaim', { targets: [{ name: SINGER, seat: 1 }], pay: true });
    g.passAll();
    g.passAll();
    expect(holder(g, SINGER)).toBe(0);
    expect(holder(g, BEARS)).toBe(2);
  });

  test('untapped and tapped again in one resolution: the hold ends at once', () => {
    const g = board();
    activate(g);
    g.passAll();
    g.act(0).cast('SYNTHETIC Jolt', { targets: [{ name: SINGER, seat: 0 }], pay: true });
    g.passAll();
    g.expect.tapped(SINGER, true);
    expect(holder(g, BEARS)).toBe(2);
  });

  test('the controller may keep the singer tapped in the untap step, and the hold goes on', () => {
    const g = board();
    activate(g);
    g.passAll();
    g.advanceTo('untap', { turn: 4 });
    g.act(0).choose({ kind: 'choosePermanents', objects: [] });
    g.expect.tapped(SINGER, true);
    expect(holder(g, BEARS)).toBe(0);
  });
});
