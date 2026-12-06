// Group 4 of the Draconic Rage deck: mana in any combination of colors that carries a spend restriction.
// 1. "{T}, Remove X storage counters from this land: Add X mana in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons." (Crucible of
//    the Spirit Dragon): a mana ability whose X is the number of counters the activation removes (`removeCountersAnyNumber` with `anyCombinationRemoved`). Pins: CR 107.1b, 118.3,
//    122.1, 106.1b (each mana is a color of the five chosen on its own), 106.6 (the restriction), 605.3b (no stack, so X is named as it is activated), CR 605.3a (mana of it is not
//    spent on a spell it may not pay).
// 2. "Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn,
//    you don't lose this mana as steps and phases end." (Klauth, Unrivaled Ancient): a triggered ability, so it uses the stack (CR 605.1b: not a mana ability), whose mana is
//    restricted to spells (`anySpell`) and stays until the turn ends (CR 500.5, 106.4). The 3-seat tests show that only the controller's pool receives the mana.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-crucible-g4.ts) or the real fixtures named.
import { describe, expect, test } from 'vitest';
import {
  getLegalActions,
  type SeatId,
  syntheticCard,
  validateAbility,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const CRUCIBLE = 'SYNTHETIC Storage Crucible';
const WYRM = 'SYNTHETIC Wyrm of Plenty';
const DRAKE = 'SYNTHETIC Plain Drake'; // {3}{R} Dragon creature
const PINGER = 'SYNTHETIC Pinger'; // {1}{R}, a creature that is not a Dragon
const BREATHER = 'SYNTHETIC Firebreather Drake'; // a Dragon with "{R}: +1/+0"
const SINK = 'SYNTHETIC Mana Sink'; // an artifact with an ability that is not a Dragon's
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 12 }, () => 'Plains');
/** The second ability of the Crucible: the one that removes counters. */
const REMOVE = 1;

const base = (seats: 2 | 3 | 4 = 2) => {
  let b = scenario({ seats })
    .seat(0)
    .library(...LIB);
  for (let s = 1; s < seats; s += 1) b = b.seat(s as SeatId).library(...LIB);
  return b.seat(0);
};

const crucibleOptions = (g: ScenarioGame, seat: SeatId = 0) =>
  getLegalActions(g.state, seat).filter(
    (a) => a.kind === 'activateAbility' && a.source === g.id(CRUCIBLE) && a.abilityIndex === REMOVE,
  );

describe('Crucible: the card is valid, and the pairing is checked', () => {
  test('the Crucible is valid', () => {
    expect(validateCard(syntheticCard(CRUCIBLE))).toEqual([]);
  });

  const face = () => {
    const f = syntheticCard(CRUCIBLE).faces[0];
    if (f === undefined) throw new Error('no face');
    return f;
  };
  const withAbility = (ability: unknown) =>
    ({ ...syntheticCard(CRUCIBLE), faces: [{ ...face(), abilities: [ability] }] }) as never;
  const remove = { kind: 'removeCountersAnyNumber', counter: 'storage' };
  const makes = { kind: 'anyCombinationRemoved', counter: 'storage' };

  test('the cost and the production go together, of the same kind of counter', () => {
    const refused = [
      // the production with no cost, the cost with another production
      { kind: 'mana', cost: [{ kind: 'tap' }], production: makes },
      { kind: 'mana', cost: [{ kind: 'tap' }, remove], production: { kind: 'fixed', mana: ['C'] } },
      // two costs
      { kind: 'mana', cost: [{ kind: 'tap' }, remove, remove], production: makes },
      // another kind of counter
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, remove],
        production: { ...makes, counter: 'charge' },
      },
      // a cost that touches other counters, or gives up a permanent
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, remove, { kind: 'removeCounters', counter: 'storage', count: 1 }],
        production: makes,
      },
      { kind: 'mana', cost: [{ kind: 'tap' }, remove], production: { ...makes, counter: '' } },
    ];
    for (const ability of refused) {
      expect(validateCard(withAbility(ability)).length, JSON.stringify(ability)).toBeGreaterThan(0);
    }
    expect(
      validateCard(
        withAbility({ kind: 'mana', cost: [{ kind: 'tap' }, remove], production: makes }),
      ),
    ).toEqual([]);
  });
});

describe('Crucible: activated by hand (CR 107.1b, 122.1, 106.1b)', () => {
  const crucible = (counters: number, seats: 2 | 3 | 4 = 2) =>
    base(seats)
      .battlefield(CRUCIBLE, { counters: { storage: counters } })
      .at('precombatMain')
      .build();

  test.each([
    [1, 'R'],
    [2, 'UB'],
    [3, 'WRR'],
    [5, 'WUBRG'],
  ])(
    'removing %i of five counters for %s: that many come off and that much mana is made',
    (n, mana) => {
      const g = crucible(5);
      g.act(0).tapForMana(CRUCIBLE, { ability: REMOVE, removed: n, combination: mana });
      g.expect.counters(CRUCIBLE, { storage: 5 - n });
      g.expect.pool(0, mana);
      g.expect.tapped(CRUCIBLE);
      g.expect.stack([]);
    },
  );

  test('a combination of another size than the counters removed is refused and changes nothing', () => {
    const g = crucible(5);
    for (const [removed, combination] of [
      [2, 'R'],
      [2, 'RRR'],
      [3, ''],
    ] as const) {
      const r = g.act(0).try.tapForMana(CRUCIBLE, { ability: REMOVE, removed, combination });
      expect(r.ok, `${removed} ${combination}`).toBe(false);
    }
    g.expect.counters(CRUCIBLE, { storage: 5 });
    g.expect.tapped(CRUCIBLE, false);
    g.expect.pool(0, '');
  });

  test('colorless is not a color of a combination, and a color is needed', () => {
    const g = crucible(5);
    expect(
      g.act(0).try.tapForMana(CRUCIBLE, { ability: REMOVE, removed: 2, combination: 'CR' }).ok,
    ).toBe(false);
    expect(g.act(0).try.tapForMana(CRUCIBLE, { ability: REMOVE, removed: 1, color: 'R' }).ok).toBe(
      false,
    );
  });

  test('more counters than it has, or none, is refused', () => {
    const g = crucible(2);
    expect(
      g.act(0).try.tapForMana(CRUCIBLE, { ability: REMOVE, removed: 3, combination: 'RRR' }).ok,
    ).toBe(false);
    expect(
      g.act(0).try.tapForMana(CRUCIBLE, { ability: REMOVE, removed: 0, combination: '' }).ok,
    ).toBe(false);
    g.expect.counters(CRUCIBLE, { storage: 2 });
  });

  test('with no counters it cannot be activated, and the plain tap still can', () => {
    const g = crucible(0);
    expect(
      g.act(0).try.tapForMana(CRUCIBLE, { ability: REMOVE, removed: 1, combination: 'R' }).ok,
    ).toBe(false);
    expect(crucibleOptions(g)).toEqual([]);
    g.act(0).tapForMana(CRUCIBLE, { ability: 0 });
    g.expect.pool(0, 'C');
  });

  test('the options hold a few combinations for each number of counters, and each is accepted', () => {
    const g = crucible(3);
    const options = crucibleOptions(g);
    const sizes = new Set(options.map((a) => (a.kind === 'activateAbility' ? a.removed : -1)));
    expect([...sizes].sort()).toEqual([1, 2, 3]);
    for (const a of options) {
      if (a.kind !== 'activateAbility') throw new Error('not an activation');
      expect(a.combination?.length).toBe(a.removed);
    }
    const first = options[0];
    if (first === undefined) throw new Error('no options');
    g.choose(0, first);
    g.expect.tapped(CRUCIBLE);
  });

  test('every seat has its own Crucible: only the controller activates it and only their pool gets the mana (3 and 4 seats)', () => {
    for (const seats of [3, 4] as const) {
      const g = crucible(2, seats);
      expect(crucibleOptions(g, 1)).toEqual([]);
      g.act(0).tapForMana(CRUCIBLE, { ability: REMOVE, removed: 2, combination: 'GG' });
      g.expect.pool(0, 'GG');
      for (let s = 1; s < seats; s += 1) g.expect.pool(s as SeatId, '');
    }
  });
});

describe('Crucible: the mana is spent only on Dragon spells and abilities of Dragons (CR 106.6)', () => {
  test('it pays for a Dragon spell: {3}{R} from four mana of the Crucible', () => {
    const g = base()
      .hand(DRAKE)
      .battlefield(CRUCIBLE, { counters: { storage: 4 } })
      .at('precombatMain')
      .build();
    g.act(0).tapForMana(CRUCIBLE, { ability: REMOVE, removed: 4, combination: 'RGWU' });
    g.act(0).cast(DRAKE, { pay: true });
    g.passAll();
    g.expect.zone(DRAKE, 'battlefield', { seat: 0 });
    g.expect.pool(0, '');
  });

  test('it does not pay for a spell that is not a Dragon', () => {
    const g = base()
      .hand(PINGER)
      .battlefield(CRUCIBLE, { counters: { storage: 4 } })
      .at('precombatMain')
      .build();
    g.act(0).tapForMana(CRUCIBLE, { ability: REMOVE, removed: 2, combination: 'RR' });
    g.expect.illegal(0, { cast: PINGER });
    g.expect.pool(0, 'RR');
  });

  test('it pays for an activated ability of a Dragon and not for one of another permanent', () => {
    const g = base()
      .battlefield(CRUCIBLE, { counters: { storage: 4 } })
      .battlefield(BREATHER, SINK)
      .at('precombatMain')
      .build();
    g.act(0).tapForMana(CRUCIBLE, { ability: REMOVE, removed: 3, combination: 'RRR' });
    g.expect.legal(0, { activate: BREATHER });
    g.expect.illegal(0, { activate: SINK });
    g.act(0).activate(BREATHER, { pay: true });
    g.passAll();
    g.expect.pt(BREATHER, 3, 2);
    g.expect.pool(0, 'RR');
  });
});

/** A game of `seats` seats where seat 0 has the Wyrm (and the stuff to try its mana on) and is in its main phase; seat 1 has a Bears to put in the way. */
const wyrmGame = (seats: 2 | 3 | 4 = 2) => {
  let b = base(seats)
    .battlefield(WYRM, BEARS)
    .hand(DRAKE, PINGER, BREATHER)
    .battlefield(SINK)
    .at('precombatMain');
  for (let s = 1; s < seats; s += 1) b = b.seat(s as SeatId).battlefield(BEARS);
  return b.build();
};

const split = (g: ScenarioGame, ...counts: number[]) => {
  for (const n of counts) g.act(0).chooseX(n);
};

describe('Klauth: "add X mana in any combination of colors, where X is the total power of attacking creatures"', () => {
  test('the effect is valid', () => {
    expect(validateCard(syntheticCard(WYRM))).toEqual([]);
    const bad = (e: unknown) =>
      validateAbility({
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: e,
      } as never);
    const colors = ['W', 'U', 'B', 'R', 'G'];
    const amount = { kind: 'x' };
    expect(
      bad({
        kind: 'addManaCombination',
        colors,
        amount,
        spendOnly: { anySpell: true, types: ['creature'] },
      }).length,
    ).toBeGreaterThan(0);
    expect(
      bad({ kind: 'addManaCombination', colors, amount, spendOnly: { subtypes: ['Dragon'] } })
        .length,
    ).toBeGreaterThan(0);
  });

  test('the trigger uses the stack: the total power of the attackers is read as it resolves, the controller picks the colors', () => {
    const g = wyrmGame();
    g.advanceTo('declareAttackers');
    g.act(0).attack([WYRM, BEARS], { player: 1 });
    expect(g.state.stack).toHaveLength(1);
    g.expect.pool(0, '');
    g.passAll();
    // X = 4 + 2 = 6: how many {W}, {U}, {B}, {R}, then the rest are {G}.
    split(g, 1, 1, 0, 3);
    g.expect.pool(0, 'WURRRG');
  });

  test('a creature that attacks alone: X is its own power', () => {
    const g = wyrmGame();
    g.advanceTo('declareAttackers');
    g.act(0).attack(WYRM, { player: 1 });
    g.passAll();
    split(g, 0, 0, 0, 0);
    g.expect.pool(0, 'GGGG');
  });

  test('the mana stays through the steps and phases of the turn, and empties as the turn ends (CR 500.5, 106.4)', () => {
    const g = wyrmGame();
    g.advanceTo('declareAttackers');
    g.act(0).attack(WYRM, { player: 1 });
    g.passAll();
    split(g, 4);
    g.expect.pool(0, 'WWWW');
    g.advanceTo('postcombatMain');
    g.expect.pool(0, 'WWWW');
    g.advanceTo('end');
    g.expect.pool(0, 'WWWW');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pool(0, '');
  });

  test('it pays for any spell, and for no ability', () => {
    const g = wyrmGame();
    g.advanceTo('declareAttackers');
    g.act(0).attack(WYRM, { player: 1 });
    g.passAll();
    split(g, 0, 0, 0, 4); // {R}{R}{R}{R}
    g.advanceTo('postcombatMain');
    // {R}: the Dragon's pump is an ability: the restricted mana does not pay it. {2}: the Sink's neither.
    g.expect.illegal(0, { activate: SINK });
    // {1}{R} Pinger: any spell, not only a Dragon, and the mana of any color pays a generic cost and, as {R}, the colored one
    g.expect.legal(0, { cast: PINGER });
    g.act(0).cast(PINGER, { pay: true });
    g.passAll();
    g.expect.zone(PINGER, 'battlefield', { seat: 0 });
    g.expect.pool(0, 'RR');
  });

  test('3 and 4 seats: the attackers of the turn are counted and only the controller gets the mana', () => {
    for (const seats of [3, 4] as const) {
      const g = wyrmGame(seats);
      g.advanceTo('declareAttackers');
      g.act(0).attack([WYRM, BEARS], { player: 1 });
      g.passAll();
      split(g, 0, 0, 0, 0);
      g.expect.pool(0, 'GGGGGG');
      for (let s = 1; s < seats; s += 1) g.expect.pool(s as SeatId, '');
    }
  });
});
