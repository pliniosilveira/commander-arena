// "Choose any number of creatures with different powers" (Sigarda's Vanguard, Sigardian Zealot), "For each different power among creatures on the battlefield, choose a creature with that
// power. Destroy each creature not chosen this way." (Celestial Judgment) and "Search your library for up to X basic land cards, where X is the number of different powers among creatures
// you control" (Celebrate the Harvest): `chooseObjects.differentPowers` and the amount `differentPowersAmong`.
// Pins: CR 208.1 (power, read through the layers), CR 608.2d (the choices are made as the effect resolves, not targets), CR 608.2c (X is read as it resolves), CR 101.4 (every
// opponent's creatures are among the candidates). Cards: SYNTHETIC, defined here, written as the parser reads the real cards, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const PER_POWER = 'perPower';
const CHOSEN = 'm1';

const JUDGMENT = 'SYNTHETIC Judgment';
const judgment: CardDefinition = singleFace({
  name: JUDGMENT,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'test',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: PER_POWER,
          filter: { types: ['creature'] },
          count: 1,
          exactly: true,
          differentPowers: true,
        },
        {
          kind: 'destroy',
          objects: {
            kind: 'each',
            filter: { types: ['creature'] },
            except: { kind: 'chosen', id: PER_POWER },
          },
        },
      ],
    },
  },
});

const CHOOSE_ANY: Effect = {
  kind: 'chooseObjects',
  id: CHOSEN,
  filter: { types: ['creature'] },
  count: 1,
  anyNumber: true,
  differentPowers: true,
};

const VANGUARD = 'SYNTHETIC Vanguard';
const vanguard: CardDefinition = singleFace({
  name: VANGUARD,
  manaCost: ['W'],
  types: ['creature'],
  subtypes: ['Angel'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 3,
  toughness: 3,
  oracleText: 'test',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flash' } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          CHOOSE_ANY,
          {
            kind: 'grantKeyword',
            objects: { kind: 'chosen', id: CHOSEN },
            keyword: { kind: 'doubleStrike' },
            duration: 'untilEndOfTurn',
          },
        ],
      },
    } as Ability,
  ],
});

const ZEALOT = 'SYNTHETIC Zealot';
const zealot: CardDefinition = singleFace({
  name: ZEALOT,
  manaCost: ['G'],
  types: ['creature'],
  subtypes: ['Human', 'Cleric'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 3,
  oracleText: 'test',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          CHOOSE_ANY,
          {
            kind: 'modifyPt',
            objects: { kind: 'chosen', id: CHOSEN },
            power: { kind: 'powerOf', of: { kind: 'this' } },
            toughness: { kind: 'powerOf', of: { kind: 'this' } },
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'grantKeyword',
            objects: { kind: 'chosen', id: CHOSEN },
            keyword: { kind: 'vigilance' },
            duration: 'untilEndOfTurn',
          },
        ],
      },
    } as Ability,
  ],
});

const HARVEST = 'SYNTHETIC Harvest';
const harvest: CardDefinition = singleFace({
  name: HARVEST,
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'test',
  spell: {
    effect: {
      kind: 'search',
      player: { kind: 'you' },
      filter: { types: ['land'], supertypes: ['basic'] },
      max: 1,
      maxAmount: {
        kind: 'differentPowersAmong',
        filter: { types: ['creature'], controller: 'you' },
      },
      destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
      reveal: false,
      shuffle: true,
    },
  },
});

const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const ISAMARU = 'Isamaru, Hound of Konda'; // 2/2
const YARGLE = 'Yargle, Glutton of Urborg'; // 9/3
const SERRA = 'Serra Angel'; // 4/4
const RATS = 'Typhoid Rats'; // 1/1
const SPIDER = 'Giant Spider'; // 2/4
const WALL = 'Wall of Stone'; // 0/8
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

describe('the cards are valid', () => {
  test.each([judgment, vanguard, zealot, harvest])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
  test('differentPowers needs anyNumber or exactly, and not both', () => {
    const bad = (effect: Effect): CardDefinition =>
      singleFace({
        name: 'SYNTHETIC Bad Powers',
        manaCost: ['W'],
        types: ['sorcery'],
        colors: ['W'],
        colorIdentity: ['W'],
        oracleText: 'test',
        spell: { effect },
      });
    const base = { kind: 'chooseObjects', id: 'x', filter: { types: ['creature'] }, count: 1 };
    expect(validateCard(bad({ ...base, differentPowers: true } as Effect))).not.toEqual([]);
    expect(
      validateCard(
        bad({ ...base, differentPowers: true, anyNumber: true, exactly: true } as Effect),
      ),
    ).not.toEqual([]);
    expect(
      validateCard(
        bad({ ...base, differentPowers: true, anyNumber: true, differentNames: true } as Effect),
      ),
    ).not.toEqual([]);
  });
});

describe('Celestial Judgment: a creature for each different power, the rest are destroyed', () => {
  const table = (seats: 2 | 3 | 4) => {
    const b = scenario({ seats })
      .define(judgment)
      .seat(0)
      .library(...FILLER)
      .hand(JUDGMENT)
      .battlefield('Plains', BEARS, ELVES)
      .seat(1)
      .library(...FILLER)
      .battlefield(ISAMARU, SERRA);
    if (seats >= 3)
      b.seat(2)
        .library(...FILLER)
        .battlefield(RATS, WALL);
    if (seats === 4)
      b.seat(3)
        .library(...FILLER)
        .battlefield(YARGLE, SPIDER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('four seats: every creature of every controller is a candidate, one of each power is kept, the others die together', () => {
    const g = table(4);
    g.act(0).cast(JUDGMENT, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected a choice');
    // Powers on the battlefield: 0, 1, 2, 4 and 9, so five creatures out of eight candidates.
    expect(d.legal).toHaveLength(8);
    expect(d.min).toBe(5);
    expect(d.max).toBe(5);
    // Two of the same power, and too few, are refused.
    expect(() =>
      g
        .act(0)
        .choosePermanents(
          BEARS,
          { name: ISAMARU, seat: 1 },
          ELVES,
          { name: SERRA, seat: 1 },
          { name: WALL, seat: 2 },
        ),
    ).toThrow();
    expect(() => g.act(0).choosePermanents(BEARS, ELVES)).toThrow();
    g.act(0).choosePermanents(
      BEARS,
      ELVES,
      { name: SERRA, seat: 1 },
      { name: WALL, seat: 2 },
      { name: YARGLE, seat: 3 },
    );
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(SERRA, 'battlefield', { seat: 1 });
    g.expect.zone(WALL, 'battlefield', { seat: 2 });
    g.expect.zone(YARGLE, 'battlefield', { seat: 3 });
    g.expect.zone(ISAMARU, 'graveyard', { seat: 1 });
    g.expect.zone(RATS, 'graveyard', { seat: 2 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 3 });
    g.expect.invariants();
  });

  test('three seats: the creature kept for a power may be an opponent’s', () => {
    const g = table(3);
    g.act(0).cast(JUDGMENT, { pay: true });
    g.passAll();
    // Powers 0, 1, 2 and 4: keep the opponent’s 2-power Isamaru and the controller’s own Elves.
    g.act(0).choosePermanents(
      { name: ISAMARU, seat: 1 },
      ELVES,
      { name: SERRA, seat: 1 },
      { name: WALL, seat: 2 },
    );
    g.expect.zone(ISAMARU, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(RATS, 'graveyard', { seat: 2 });
  });

  test('when every creature has a power of its own nobody is asked and nothing is destroyed', () => {
    const g = scenario({ seats: 3 })
      .define(judgment)
      .seat(0)
      .library(...FILLER)
      .hand(JUDGMENT)
      .battlefield('Plains', BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(SERRA)
      .seat(2)
      .library(...FILLER)
      .battlefield(WALL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(JUDGMENT, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SERRA, 'battlefield', { seat: 1 });
    g.expect.zone(WALL, 'battlefield', { seat: 2 });
  });
});

describe("Sigarda's Vanguard: any number of creatures with different powers gain double strike", () => {
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(vanguard)
      .seat(0)
      .library(...FILLER)
      .hand(VANGUARD)
      .battlefield('Plains', BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(YARGLE, ISAMARU)
      .seat(2)
      .library(...FILLER)
      .battlefield(RATS);
    if (seats === 4)
      b.seat(3)
        .library(...FILLER)
        .battlefield(WALL);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('creatures of any controller, one of each power, gain double strike; the others do not', () => {
    const g = table(4);
    g.act(0).cast(VANGUARD, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected a choice');
    // Optional, any number: the Vanguard itself (3) is among the candidates.
    expect(d.min).toBe(0);
    expect(d.legal).toHaveLength(6);
    // Bears and Isamaru both have power 2.
    expect(() => g.act(0).choosePermanents(BEARS, { name: ISAMARU, seat: 1 })).toThrow();
    g.act(0).choosePermanents(BEARS, { name: YARGLE, seat: 1 }, { name: RATS, seat: 2 }, VANGUARD);
    g.expect.derived(BEARS, { keywords: ['doubleStrike'] });
    g.expect.derived({ name: YARGLE, seat: 1 }, { keywords: ['doubleStrike'] });
    g.expect.derived({ name: RATS, seat: 2 }, { keywords: ['doubleStrike', 'deathtouch'] });
    g.expect.derived({ name: ISAMARU, seat: 1 }, { keywords: [] });
    g.expect.derived({ name: WALL, seat: 3 }, { keywords: ['defender'] });
  });

  test('choosing none is legal', () => {
    const g = table(3);
    g.act(0).cast(VANGUARD, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.derived(BEARS, { keywords: [] });
  });
});

describe("Sigardian Zealot: each creature chosen gets +X/+X and vigilance, X the Zealot's power", () => {
  test('X is the power of the Zealot as the ability resolves; a creature of an opponent may be chosen', () => {
    const g = scenario({ seats: 3 })
      .define(zealot)
      .seat(0)
      .library(...FILLER)
      .battlefield(ZEALOT, BEARS, ELVES)
      .seat(1)
      .library(...FILLER)
      .battlefield(YARGLE, ISAMARU)
      .seat(2)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    // The Zealot (3), Bears (2), Elves (1), Yargle (9); Isamaru shares its power with Bears.
    g.act(0).choosePermanents(ZEALOT, BEARS, ELVES, { name: YARGLE, seat: 1 });
    // The Zealot is one of those chosen, and it gets +3/+3 once (X was read as 3, not again as it grows).
    g.expect.pt(ZEALOT, 6, 6);
    g.expect.pt(BEARS, 5, 5);
    g.expect.pt(ELVES, 4, 4);
    g.expect.pt({ name: YARGLE, seat: 1 }, 12, 6);
    g.expect.pt({ name: ISAMARU, seat: 1 }, 2, 2);
    g.expect.derived(BEARS, { keywords: ['vigilance'] });
    g.expect.derived({ name: ISAMARU, seat: 1 }, { keywords: [] });
  });

  test('it triggers only at the beginning of combat on its controller’s turn', () => {
    const g = scenario({ seats: 3 })
      .define(zealot)
      .seat(0)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .battlefield(ZEALOT, BEARS)
      .seat(2)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat');
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    g.expect.stack([]);
  });
});

describe('Celebrate the Harvest: up to X basic lands, X the number of different powers among your creatures', () => {
  const table = (seats: 3 | 4, creatures: readonly string[]) => {
    const b = scenario({ seats })
      .define(harvest)
      .seat(0)
      .library('Forest', 'Forest', 'Forest', 'Island', 'Plains')
      .hand(HARVEST)
      .battlefield('Forest', ...creatures)
      .seat(1)
      .library(...FILLER)
      .battlefield(SERRA, WALL)
      .seat(2)
      .library(...FILLER);
    if (seats === 4)
      b.seat(3)
        .library(...FILLER)
        .battlefield(YARGLE);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('only your own creatures count, each power once: X is 2 for a 2, a 2 and a 1', () => {
    const g = table(4, [BEARS, ISAMARU, ELVES]);
    g.act(0).cast(HARVEST, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a search');
    expect(d.max).toBe(2);
    expect(d.min).toBe(0);
    // Three cards are more than X.
    expect(() => g.act(0).chooseCards('Forest[1]', 'Forest[2]', 'Island')).toThrow();
    g.act(0).chooseCards('Forest[1]', 'Island');
    g.expect.tapped({ name: 'Island', seat: 0, zone: 'battlefield' }, true);
    g.expect.zone('Island', 'battlefield', { seat: 0 });
  });

  test('with no creature X is 0 and the search finds nothing, but still shuffles', () => {
    const g = table(3, []);
    g.act(0).cast(HARVEST, { pay: true });
    g.passAll();
    expect(g.state.pending === null || g.state.pending.kind !== 'chooseCards').toBe(true);
    g.expect.librarySize(0, 5);
  });
});
