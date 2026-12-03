// "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." (Mage-Ring Network, issue 130): a mana ability whose cost has a
// number the player chooses, and whose mana is that number. Pins: CR 107.1b (any number includes the most the permanent has, and a player cannot choose more), CR 118.3 (a cost
// that cannot be paid cannot be activated: no counters, no activation), CR 122.1 (counters are removed from the permanent), CR 601.2b and 605.3b (a mana ability uses no stack to
// announce an X: the number is chosen as it is activated), CR 106.1 (the mana is added to the pool of the player who activated it), CR 605.3a (a mana ability may be activated while
// paying a cost: the planner chooses the number then, and takes only what the payment needs). Cards are SYNTHETIC (src/cards/fixtures/synthetic-remove-counters-mana.ts). The
// 3-seat tests show that only the controller's ring is used and only the controller's pool receives the mana; the rules do not read an opponent.
import { describe, expect, test } from 'vitest';
import {
  applyAction,
  getLegalActions,
  type SeatId,
  syntheticCard,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const RING = 'SYNTHETIC Storage Ring';
const VAULT = 'SYNTHETIC Charge Vault';
const HEAVY = 'SYNTHETIC Heavy Tonic'; // {4}: gain 2
const LIGHT = 'SYNTHETIC Light Tonic'; // {2}: gain 2
const LIB = Array.from({ length: 12 }, () => 'Plains');
/** The second ability of the ring: the one that removes counters. */
const REMOVE = 1;

const base = () =>
  scenario()
    .seat(0)
    .library(...LIB)
    .seat(1)
    .library(...LIB)
    .seat(0);

const ringOptions = (g: ScenarioGame, seat: SeatId = 0) =>
  getLegalActions(g.state, seat).filter(
    (a) => a.kind === 'activateAbility' && a.source === g.id(RING) && a.abilityIndex === REMOVE,
  );

describe('the cards are valid', () => {
  test.each([RING, VAULT, HEAVY, LIGHT])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  const face = () => {
    const f = syntheticCard(RING).faces[0];
    if (f === undefined) throw new Error('no face');
    return f;
  };
  const withAbility = (ability: unknown) =>
    ({ ...syntheticCard(RING), faces: [{ ...face(), abilities: [ability] }] }) as never;
  const remove = { kind: 'removeCountersAnyNumber', counter: 'storage' };
  const makes = { kind: 'perCounterRemoved', mana: 'C', counter: 'storage' };

  test('the cost and the production go together, once, with no other choice', () => {
    expect(
      validateCard(
        withAbility({ kind: 'mana', cost: [{ kind: 'tap' }, remove], production: makes }),
      ),
    ).toEqual([]);
    const refused = [
      // the cost with another production, and the production with no cost
      { kind: 'mana', cost: [{ kind: 'tap' }, remove], production: { kind: 'fixed', mana: ['C'] } },
      { kind: 'mana', cost: [{ kind: 'tap' }], production: makes },
      // two such costs
      { kind: 'mana', cost: [{ kind: 'tap' }, remove, remove], production: makes },
      // the counters of another kind than the cost removes
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, remove],
        production: { ...makes, counter: 'charge' },
      },
      // another cost that touches counters or gives up a permanent
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, remove, { kind: 'removeCounters', counter: 'storage', count: 1 }],
        production: makes,
      },
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, remove, { kind: 'sacrifice', what: { types: ['artifact'] } }],
        production: makes,
      },
      // an empty name of a kind of counter, an unknown mana
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: '' }],
        production: { ...makes, counter: '' },
      },
      { kind: 'mana', cost: [{ kind: 'tap' }, remove], production: { ...makes, mana: 'Q' } },
    ];
    for (const ability of refused) {
      expect(validateCard(withAbility(ability)).length, JSON.stringify(ability)).toBeGreaterThan(0);
    }
  });

  test('it is not a cost of an ordinary activated ability', () => {
    const ordinary = {
      kind: 'activated',
      cost: [{ kind: 'tap' }, remove],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    };
    expect(validateCard(withAbility(ordinary)).length).toBeGreaterThan(0);
  });
});

describe('activated by hand (CR 605.3b, 122.1)', () => {
  const ring = (counters: number) =>
    base()
      .battlefield(RING, { counters: { storage: counters } })
      .at('precombatMain')
      .build();

  test.each([1, 2, 4, 5])(
    'removing %i of five counters: that many come off, that much mana is made',
    (n) => {
      const g = ring(5);
      g.act(0).tapForMana(RING, { ability: REMOVE, removed: n });
      g.expect.counters(RING, { storage: 5 - n });
      g.expect.pool(0, 'C'.repeat(n));
      g.expect.tapped(RING);
    },
  );

  test('all the counters may be removed', () => {
    const g = ring(3);
    g.act(0).tapForMana(RING, { ability: REMOVE, removed: 3 });
    g.expect.counters(RING, { storage: 0 });
    g.expect.pool(0, 'CCC');
  });

  test('more than the permanent has is refused and changes nothing', () => {
    const g = ring(3);
    const r = g.act(0).try.tapForMana(RING, { ability: REMOVE, removed: 4 });
    expect(r.ok).toBe(false);
    g.expect.counters(RING, { storage: 3 });
    g.expect.tapped(RING, false);
    g.expect.pool(0, '');
  });

  test.each([0, -1, 1.5])('a number that is not 1 or more is refused: %s', (n) => {
    const g = ring(3);
    const r = g.act(0).try.tapForMana(RING, { ability: REMOVE, removed: n });
    expect(r.ok).toBe(false);
    g.expect.counters(RING, { storage: 3 });
  });

  test('with no counters the ability cannot be activated, and the plain tap still can', () => {
    const g = ring(0);
    expect(g.act(0).try.tapForMana(RING, { ability: REMOVE, removed: 1 }).ok).toBe(false);
    expect(ringOptions(g)).toEqual([]);
    g.act(0).tapForMana(RING, { ability: 0 });
    g.expect.pool(0, 'C');
  });

  test('a number given to an ability that removes no counters is refused', () => {
    const g = ring(3);
    expect(g.act(0).try.tapForMana(RING, { ability: 0, removed: 1 }).ok).toBe(false);
    g.expect.counters(RING, { storage: 3 });
  });

  test('a number left out removes one counter', () => {
    const g = ring(3);
    const r = applyAction(g.state, 0, {
      kind: 'activateAbility',
      source: g.id(RING),
      abilityIndex: REMOVE,
      color: null,
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.objects[g.id(RING)]?.counters.storage).toBe(2);
    expect(r.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['C']);
  });

  test('the counters of another kind stay', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 2, charge: 3 } })
      .at('precombatMain')
      .build();
    g.act(0).tapForMana(RING, { ability: REMOVE, removed: 2 });
    g.expect.counters(RING, { storage: 0, charge: 3 });
  });
});

describe('the priority options (CR 605.3a)', () => {
  test('one option for each number from 1 up to the counters on it, each with its number', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 4 } })
      .at('precombatMain')
      .build();
    const numbers = ringOptions(g).map((a) => (a.kind === 'activateAbility' ? a.removed : -1));
    expect(numbers).toEqual([1, 2, 3, 4]);
  });

  test('every option offered is accepted, and a number above the counters is not on offer', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 3 } })
      .at('precombatMain')
      .build();
    for (const a of ringOptions(g)) {
      expect(a.kind === 'activateAbility' && a.removed).toBeGreaterThan(0);
    }
    expect(ringOptions(g)).toHaveLength(3);
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('the payMana decision says the most the source may remove', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 3 } })
      .hand(LIGHT)
      .at('precombatMain')
      .build();
    g.act(0).cast(LIGHT);
    const d = g.state.pending;
    if (d?.kind !== 'payMana') throw new Error('not paying');
    const source = d.manaSources.find((s) => s.object === g.id(RING) && s.abilityIndex === REMOVE);
    expect(source?.removeUpTo).toBe(3);
    const plain = d.manaSources.find((s) => s.object === g.id(RING) && s.abilityIndex === 0);
    expect(plain?.removeUpTo).toBeUndefined();
  });
});

describe('paying a spell by hand (CR 605.3a)', () => {
  test('the player names the number in the tap: the mana pays the cost and the rest stays', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 6 } })
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.act(0)
      .cast(HEAVY)
      .payManual([{ source: RING, ability: REMOVE, removed: 4 }]);
    g.passAll();
    g.expect.life(0, 42);
    g.expect.counters(RING, { storage: 2 });
  });

  test('a tap that names no number removes one counter', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 6 } })
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.act(0)
      .cast(HEAVY)
      .payManual([
        { name: 'Mountain', nth: 0 },
        { name: 'Mountain', nth: 1 },
        { name: 'Mountain', nth: 2 },
        { source: RING, ability: REMOVE },
      ]);
    g.expect.counters(RING, { storage: 5 });
  });
});

describe('automatic payment takes only the counters the payment needs', () => {
  test('a {4} spell removes four of six counters', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 6 } })
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.expect.legal(0, { cast: HEAVY });
    g.act(0).cast(HEAVY, { pay: true });
    g.passAll();
    g.expect.life(0, 42);
    g.expect.counters(RING, { storage: 2 });
    g.expect.pool(0, '');
  });

  test('with exactly the counters the cost needs, all are removed', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 4 } })
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.act(0).cast(HEAVY, { pay: true });
    g.expect.counters(RING, { storage: 0 });
  });

  test('with too few counters the spell cannot be paid with the ring alone', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 3 } })
      .hand(HEAVY)
      .at('precombatMain')
      .build();
    g.expect.illegal(0, { cast: HEAVY });
    g.expect.counters(RING, { storage: 3 });
  });

  test('another land pays what it can and the ring takes only the rest', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 6 } })
      .battlefield('Mountain', 'Mountain')
      .hand(LIGHT)
      .at('precombatMain')
      .build();
    g.act(0).cast(LIGHT, { pay: true });
    g.passAll();
    g.expect.life(0, 42);
    // two Mountains pay {2}, or the plain tap and a Mountain do: the counters are not needed for it
    g.expect.counters(RING, { storage: 6 });
  });

  test('a source that only removes counters is used for exactly the mana the cost asks of it', () => {
    const g = base()
      .battlefield(VAULT, { counters: { charge: 5 } })
      .battlefield('Forest')
      .hand(LIGHT)
      .at('precombatMain')
      .build();
    g.act(0).cast(LIGHT, { pay: true });
    g.passAll();
    g.expect.life(0, 42);
    // the Forest pays {1}, the vault one more: four counters stay
    g.expect.counters(VAULT, { charge: 4 });
  });

  test('two spells in a turn: the second finds the counters the first left', () => {
    const g = base()
      .battlefield(RING, { counters: { storage: 7 } })
      .hand(LIGHT, HEAVY)
      .at('precombatMain')
      .build();
    g.act(0).cast(LIGHT, { pay: true });
    g.passAll();
    g.expect.counters(RING, { storage: 5 });
  });
});

describe('with three players (the rules do not read an opponent)', () => {
  const three = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIB)
      .battlefield(RING, { counters: { storage: 3 } })
      .seat(1)
      .library(...LIB)
      .battlefield(RING, { counters: { storage: 5 } })
      .seat(2)
      .library(...LIB)
      .battlefield(RING, { counters: { storage: 4 } })
      .seat(0)
      .at('precombatMain')
      .build();

  test('the active seat removes counters from its own ring only, and only its pool gets the mana', () => {
    const g = three();
    g.act(0).tapForMana({ name: RING, seat: 0 }, { ability: REMOVE, removed: 2 });
    g.expect.pool(0, 'CC');
    g.expect.pool(1, '');
    g.expect.pool(2, '');
    expect(
      g.state.battlefield.map((id) => g.state.objects[id]?.counters.storage ?? 0).sort(),
    ).toEqual([1, 4, 5]);
  });

  test('the options of a seat name its own ring only', () => {
    const g = three();
    const mine = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'activateAbility' && a.abilityIndex === REMOVE,
    );
    expect(mine).toHaveLength(3);
    for (const a of mine) {
      if (a.kind !== 'activateAbility') continue;
      expect(g.state.objects[a.source]?.controller).toBe(0);
    }
  });

  test("another seat's ring cannot be used by the active seat", () => {
    const g = three();
    const other = g.state.battlefield.find((id) => g.state.objects[id]?.controller === 1);
    if (other === undefined) throw new Error('no ring of seat 1');
    const r = applyAction(g.state, 0, {
      kind: 'activateAbility',
      source: other,
      abilityIndex: REMOVE,
      color: null,
      removed: 1,
    });
    expect(r.ok).toBe(false);
  });
});
