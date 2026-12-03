// "Sacrifice any number of creatures each with base power or toughness 1 or less" (the Eldrazi Incursion deck, issue 115, group F: Angelic Aberration's filter).
// Pins: CR 208.4b (base power and toughness are what layer 7b leaves, before counters and "+N/+N" effects), CR 613.4b-c (an effect that sets base values changes what matches),
// CR 701.21a (the player chooses among the permanents they control). The filter is refused where `derive` matches filters (a static ability's subject or count).
// Cards are SYNTHETIC, built here.
import { describe, expect, test } from 'vitest';
import type { ObjectFilter } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const CULL = 'SYNTHETIC Cull the Small';
const SHRINK = 'SYNTHETIC Shrink Ray';
const BEARS = 'Grizzly Bears'; // 2/2
const GOBLIN = 'Raging Goblin'; // 1/1
const WALL = 'Wall of Stone'; // 0/8
const CANNON = 'SYNTHETIC Glass Cannon'; // 4/1

const SMALL: ObjectFilter = { types: ['creature'], basePowerOrToughnessAtMost: 1 };

const cull = singleFace({
  name: CULL,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    'Sacrifice any number of creatures each with base power or toughness 1 or less, then draw that many cards.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'sacrifice', objects: { kind: 'choose', filter: SMALL, anyNumber: true } },
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: { kind: 'thisWay', what: 'sacrificed' },
        },
      ],
    },
  },
});
const cannon = singleFace({
  name: CANNON,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Goblin'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 4,
  toughness: 1,
  oracleText: '',
});
const shrink = singleFace({
  name: SHRINK,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Target creature has base power and toughness 1/1 until end of turn.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: {
      kind: 'setPt',
      objects: { kind: 'target', id: 't1' },
      power: 1,
      toughness: 1,
      duration: 'untilEndOfTurn',
    },
  },
});

const table = (setup: (b: ReturnType<typeof scenario>) => void) => {
  const b = scenario({ seats: 3 }).define(cull).define(cannon).define(shrink);
  b.seat(0).library('Island', { count: 6 }).hand(CULL).battlefield('Swamp');
  setup(b);
  b.seat(1).library('Island', { count: 4 }).battlefield(GOBLIN);
  b.seat(2).library('Island', { count: 4 });
  return b.at('precombatMain', { active: 0 }).build();
};

const legal = (g: { state: { pending: unknown } }): number => {
  const p = g.state.pending as { kind: string; legal?: readonly unknown[] };
  expect(p.kind).toBe('choosePermanent');
  return p.legal?.length ?? 0;
};

describe('the card is valid', () => {
  test(CULL, () => {
    expect(validateCard(cull)).toEqual([]);
  });
});

describe('"each with base power or toughness 1 or less" (CR 208.4b)', () => {
  test('a base power or a base toughness of 1 or less matches; 2/2 does not; only your own creatures are offered', () => {
    const g = table((b) => {
      b.battlefield(BEARS).battlefield(GOBLIN).battlefield(WALL).battlefield(CANNON);
    });
    g.act(0).cast(CULL, { pay: true });
    g.passAll();
    // Goblin (1/1), Wall (0/8) and Cannon (4/1) match; the Bears (2/2) and the opponent's Goblin do not.
    expect(legal(g)).toBe(3);
    g.act(0).choosePermanents(GOBLIN, WALL);
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
    g.expect.zone(WALL, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(CANNON, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.zone(GOBLIN, 'battlefield', { seat: 1 });
  });

  test('counters do not change a base value: a 1/1 with +1/+1 counters matches, a 2/2 with -1/-1 counters does not', () => {
    const g = table((b) => {
      b.battlefield(GOBLIN, { counters: { '+1/+1': 2 } });
      b.battlefield(BEARS, { counters: { '-1/-1': 1 } });
    });
    g.act(0).cast(CULL, { pay: true });
    g.passAll();
    expect(legal(g)).toBe(1);
    g.act(0).choosePermanents(GOBLIN);
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
  });

  test('an effect that sets base power and toughness (layer 7b) makes a 2/2 match', () => {
    const g = table((b) => {
      b.battlefield(BEARS, { label: 'bears' }).battlefield('Island').hand(SHRINK);
    });
    g.act(0).cast(SHRINK, { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).cast(CULL, { pay: true });
    g.passAll();
    expect(legal(g)).toBe(1);
    g.act(0).choosePermanents('bears');
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('choosing none sacrifices nothing and draws nothing', () => {
    const g = table((b) => {
      b.battlefield(GOBLIN);
    });
    g.act(0).cast(CULL, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone(GOBLIN, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
  });
});

describe('where the engine refuses the filter', () => {
  test('in the count of a static ability (derive cannot read it)', () => {
    const card = singleFace({
      name: 'SYNTHETIC Refused Count',
      manaCost: ['2'],
      types: ['creature'],
      subtypes: ['Elf'],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'modifyPt',
            subject: { kind: 'this' },
            power: { kind: 'countOf', filter: SMALL },
            toughness: 0,
          },
        },
      ],
    });
    expect(validateCard(card).length).toBeGreaterThan(0);
  });

  test('a number that is not whole', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Bad Cull',
      manaCost: ['B'],
      types: ['sorcery'],
      colors: ['B'],
      colorIdentity: ['B'],
      oracleText: 'test',
      spell: {
        effect: {
          kind: 'sacrifice',
          objects: {
            kind: 'choose',
            filter: { types: ['creature'], basePowerOrToughnessAtMost: 1.5 },
            anyNumber: true,
          },
        },
      },
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});
