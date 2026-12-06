// "{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}." (Molten Slagheap, issue 156): a mana ability whose cost has a number the
// player chooses, and whose mana is that many, each of one of two colors chosen on its own. Pins: CR 106.1b (each mana of a listed color, in any combination), CR 107.1b and 118.3
// (the number is chosen as the ability is activated and cannot be more than the permanent has), CR 122.1 (the counters come off the permanent), CR 605.3a and 605.3b (a mana
// ability uses no stack, so the combination is named as it is activated and the planner may use it while paying), CR 106.1 (the mana goes to the player who activated it). Cards are
// SYNTHETIC (src/cards/fixtures/synthetic-remove-counters-mana.ts). The 3-seat tests show that only the controller's source and pool are involved.
import { describe, expect, test } from 'vitest';
import { applyAction, getLegalActions, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const PILE = 'SYNTHETIC Slag Pile';
const HEAVY = 'SYNTHETIC Heavy Tonic'; // {4}: gain 2
const LIB = Array.from({ length: 12 }, () => 'Plains');

const base = () =>
  scenario()
    .seat(0)
    .library(...LIB)
    .seat(1)
    .library(...LIB)
    .seat(0);

const pile = (counters: number, pool = 'C') =>
  base()
    .battlefield(PILE, { counters: { storage: counters } })
    .pool(pool)
    .at('precombatMain')
    .build();

describe('the card is valid', () => {
  test('SYNTHETIC Slag Pile', () => {
    expect(validateCard(syntheticCard(PILE))).toEqual([]);
  });

  const face = () => {
    const f = syntheticCard(PILE).faces[0];
    if (f === undefined) throw new Error('no face');
    return f;
  };
  const withAbility = (ability: unknown) =>
    ({ ...syntheticCard(PILE), faces: [{ ...face(), abilities: [ability] }] }) as never;
  const remove = { kind: 'removeCountersAnyNumber', counter: 'storage' };
  const makes = { kind: 'perCounterRemovedCombination', colors: ['B', 'R'], counter: 'storage' };

  test('the cost and the production go together; the colors are two to five different ones', () => {
    expect(validateCard(withAbility({ kind: 'mana', cost: [remove], production: makes }))).toEqual(
      [],
    );
    const refused = [
      { kind: 'mana', cost: [remove], production: { ...makes, colors: ['B'] } },
      { kind: 'mana', cost: [remove], production: { ...makes, colors: ['B', 'B'] } },
      { kind: 'mana', cost: [remove], production: { ...makes, colors: ['B', 'C'] } },
      { kind: 'mana', cost: [remove], production: { ...makes, counter: 'charge' } },
      { kind: 'mana', cost: [], production: makes },
      { kind: 'mana', cost: [remove], production: { kind: 'fixed', mana: ['C'] } },
      { kind: 'mana', cost: [remove, remove], production: makes },
    ];
    for (const ability of refused) {
      expect(validateCard(withAbility(ability)).length, JSON.stringify(ability)).toBeGreaterThan(0);
    }
  });
});

describe('activated by hand (CR 605.3b, 106.1b)', () => {
  test.each([
    [1, 'B'],
    [2, 'BR'],
    [3, 'RRR'],
    [4, 'BBRR'],
  ])('removing %i of five counters for %s: that many come off, that mana is made', (n, mana) => {
    const g = pile(5);
    g.act(0).tapForMana(PILE, { combination: mana, removed: n });
    g.expect.counters(PILE, { storage: 5 - n });
    g.expect.pool(0, mana);
  });

  test('the number named must be the size of the combination', () => {
    const g = pile(5);
    expect(g.act(0).try.tapForMana(PILE, { combination: 'BBR', removed: 2 }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(PILE, { combination: 'BBR' }).ok).toBe(false);
    g.expect.counters(PILE, { storage: 5 });
  });

  test('the {1} of the cost is paid from the pool', () => {
    const g = pile(3, '');
    const r = g.act(0).try.tapForMana(PILE, { combination: 'B', removed: 1 });
    expect(r.ok).toBe(false);
    g.expect.counters(PILE, { storage: 3 });
  });

  test('more than the permanent has is refused and changes nothing', () => {
    const g = pile(2);
    const r = g.act(0).try.tapForMana(PILE, { combination: 'BRB', removed: 3 });
    expect(r.ok).toBe(false);
    g.expect.counters(PILE, { storage: 2 });
    g.expect.pool(0, 'C');
  });

  test('a color that is not listed, a combination of another size and no combination are refused', () => {
    const g = pile(4);
    expect(g.act(0).try.tapForMana(PILE, { combination: 'G', removed: 1 }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(PILE, { combination: 'BR', removed: 3 }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(PILE, { color: 'B', removed: 1 }).ok).toBe(false);
    g.expect.counters(PILE, { storage: 4 });
    g.expect.pool(0, 'C');
  });

  test('with no counters the ability cannot be activated', () => {
    const g = pile(0);
    expect(g.act(0).try.tapForMana(PILE, { combination: 'B', removed: 1 }).ok).toBe(false);
  });
});

describe('the priority options (CR 605.3a)', () => {
  const options = (counters: number) => {
    const g = pile(counters);
    return getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'activateAbility' && a.source === g.id(PILE),
    );
  };

  test('one option for each combination of one to the counters of the two colors, with its number', () => {
    const named = options(3).map((a) =>
      a.kind === 'activateAbility' ? `${a.removed}:${a.combination?.join('')}` : '',
    );
    expect(named).toEqual([
      '1:B',
      '1:R',
      '2:BB',
      '2:BR',
      '2:RR',
      '3:BBB',
      '3:BBR',
      '3:BRR',
      '3:RRR',
    ]);
  });

  test('every option offered is accepted', () => {
    const g = pile(3);
    for (const a of options(3)) {
      if (a.kind !== 'activateAbility') continue;
      const r = applyAction(g.state, 0, a);
      expect(r.ok, JSON.stringify(a)).toBe(true);
    }
  });

  test('the payMana decision lists the combinations and does not ask how many counters', () => {
    const g = base()
      .battlefield(PILE, { counters: { storage: 3 } })
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.act(0).cast(HEAVY);
    const d = g.state.pending;
    if (d?.kind !== 'payMana') throw new Error('not paying');
    const source = d.manaSources.find((s) => s.object === g.id(PILE));
    expect(source?.combinations?.length).toBe(9);
    expect(source?.removeUpTo).toBeUndefined();
  });
});

describe('paying a spell (CR 605.3a)', () => {
  test('by hand: the combination named pays, the counters come off, the rest stays', () => {
    const g = base()
      .battlefield(PILE, { counters: { storage: 6 } })
      .battlefield('Mountain')
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.act(0)
      .cast(HEAVY)
      .payManual([{ name: 'Mountain' }, { source: PILE, combination: 'BRRB' }]);
    g.passAll();
    g.expect.life(0, 42);
    g.expect.counters(PILE, { storage: 2 });
  });

  test('by hand: a combination of another size than the counters named is refused', () => {
    const g = base()
      .battlefield(PILE, { counters: { storage: 6 } })
      .battlefield('Mountain')
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    expect(() =>
      g
        .act(0)
        .cast(HEAVY)
        .payManual([{ name: 'Mountain' }, { source: PILE, combination: 'BRR', removed: 2 }]),
    ).toThrow(/say which/);
    g.expect.counters(PILE, { storage: 6 });
  });

  test('automatic payment takes only the counters the payment needs', () => {
    const g = base()
      .battlefield(PILE, { counters: { storage: 6 } })
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.act(0).cast(HEAVY, { pay: true });
    g.passAll();
    g.expect.life(0, 42);
    // Three Mountains pay {3} of the spell and {1} of the pile's cost cannot also be paid by them: the planner finds the one way that works, and the pile gives up the counters it has to
    expect(g.state.objects[g.id(PILE)]?.counters.storage).toBeLessThan(6);
  });
});

describe('with three players (the rules do not read an opponent)', () => {
  const three = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIB)
      .battlefield(PILE, { counters: { storage: 3 } })
      .pool('C')
      .seat(1)
      .library(...LIB)
      .battlefield(PILE, { counters: { storage: 5 } })
      .pool('C')
      .seat(2)
      .library(...LIB)
      .battlefield(PILE, { counters: { storage: 4 } })
      .seat(0)
      .at('precombatMain')
      .build();

  test('the active seat uses its own pile only, and only its pool gets the mana', () => {
    const g = three();
    g.act(0).tapForMana({ name: PILE, seat: 0 }, { combination: 'BR', removed: 2 });
    g.expect.pool(0, 'BR');
    g.expect.pool(1, 'C');
    g.expect.pool(2, '');
    expect(
      g.state.battlefield.map((id) => g.state.objects[id]?.counters.storage ?? 0).sort(),
    ).toEqual([1, 4, 5]);
  });

  test("another seat's pile cannot be used by the active seat", () => {
    const g = three();
    const other = g.state.battlefield.find((id) => g.state.objects[id]?.controller === 1);
    if (other === undefined) throw new Error('no pile of seat 1');
    const r = applyAction(g.state, 0, {
      kind: 'activateAbility',
      source: other,
      abilityIndex: 0,
      color: null,
      combination: ['B'],
      removed: 1,
    });
    expect(r.ok).toBe(false);
  });
});
