// Static abilities and triggers that read loyalty costs and loyalty (issue 1144, the Tam, the Possibility deck): the additional [+N] of `loyaltyCostIncrease` (Carth the Lion), the
// `zeroLoyaltyKept` exception to CR 704.5i (Sanctum Lurker) and the `activatesAbility` trigger's `loyaltyRemovedAsCost` (Way of the Mind Sculptor). Every card defined here is SYNTHETIC; the
// planeswalkers are the engine's SYNTHETIC walkers (src/cards/fixtures/synthetic-planeswalkers.ts).
// Pins: CR 606.3 (one loyalty ability a turn), 606.4 (the cost may be modified), 606.5 (several loyalty costs are combined into one), 606.6 (a negative total cost needs the counters), 107.3a
// ([-X] announced), 601.2f (cost increases), 603.4 (intervening if), 704.5i (0 loyalty), 704.5f (0 toughness), 613.1f (lost abilities).
// Rulings (2021-06-18, Carth the Lion, from the issue's rulings comment): [+1] costs [+2], [0] costs [+1], [-6] costs [-5]; two instances add [+2]; the total is worked out before any counter
// moves, so [-3] removes two counters at once. Sanctum Lurker (2026-08-21): a planeswalker with 0 loyalty stays, and its [0] or [+N] abilities may still be activated.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WALKER = 'SYNTHETIC Loyalty Walker'; // 4 loyalty: [+1] gain 2, [0] draw, [-2] 3 damage to target creature
const XW = 'SYNTHETIC X Walker'; // 3 loyalty: [+1] gain 1, [-X] X damage to any target
const ULT = 'SYNTHETIC Ultimate Walker'; // 3 loyalty: [+1] gain 1, [-3] 3 damage to each opponent
const BEARS = 'Grizzly Bears';

const enchantment = (name: string, abilities: CardDefinition['faces'][number]['abilities']) =>
  singleFace({
    name,
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC: see the test.',
    abilities,
  });

const TAX = enchantment('SYNTHETIC Loyalty Tax', [
  { kind: 'static', static: { kind: 'loyaltyCostIncrease', amount: 1 } },
]);
const TAX_TWIN = enchantment('SYNTHETIC Loyalty Tax Twin', [
  { kind: 'static', static: { kind: 'loyaltyCostIncrease', amount: 1 } },
]);
const KEEPER = enchantment('SYNTHETIC Zero Keeper', [
  {
    kind: 'static',
    static: {
      kind: 'zeroLoyaltyKept',
      planeswalkers: { types: ['planeswalker'], controller: 'you' },
    },
  },
]);
const KEEPER_CREATURE = singleFace({
  name: 'SYNTHETIC Zero Keeper Creature',
  manaCost: ['1', 'U'],
  types: ['creature'],
  subtypes: ['Horror'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC: see the test.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'zeroLoyaltyKept',
        planeswalkers: { types: ['planeswalker'], controller: 'you' },
      },
    },
  ],
});
const SCULPTOR = enchantment('SYNTHETIC Removed Counter Watcher', [
  {
    kind: 'triggered',
    trigger: { kind: 'activatesAbility', who: 'you', loyalty: true, loyaltyRemovedAsCost: 2 },
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
  },
]);

function board(mine: readonly string[], theirs: readonly string[] = [BEARS]) {
  return scenario()
    .define(TAX)
    .define(TAX_TWIN)
    .define(KEEPER)
    .define(SCULPTOR)
    .seat(0)
    .library('Island', { count: 6 })
    .battlefield(...mine)
    .seat(1)
    .library('Island', { count: 6 })
    .battlefield(...theirs)
    .build();
}

describe('the definitions are valid card data', () => {
  test('the statics and the trigger validate, and an increase written in card data does not', () => {
    for (const def of [TAX, KEEPER, SCULPTOR]) expect(validateCard(def)).toEqual([]);
    const written = enchantment('SYNTHETIC Written Increase', [
      {
        kind: 'activated',
        cost: [{ kind: 'loyalty', change: 1, increase: 1 }],
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
    ]);
    expect(validateCard(written).map((i) => i.path)).toContainEqual(
      expect.stringContaining('increase'),
    );
  });
});

describe('an additional [+1] to loyalty abilities you activate (CR 606.4, 606.5, 601.2f)', () => {
  test('[+1] puts two counters on, in one event', () => {
    const g = board([TAX.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.counters(WALKER, { loyalty: 6 });
    g.expect.eventLog([{ kind: 'counterAdded', counter: 'loyalty', count: 2 }]);
    g.passAll();
    g.expect.life(0, 42);
  });

  test('[0] puts one counter on', () => {
    const g = board([TAX.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 1 });
    g.expect.counters(WALKER, { loyalty: 5 });
  });

  test('[-2] removes one counter, at one time', () => {
    const g = board([TAX.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 2, targets: [BEARS] });
    g.expect.counters(WALKER, { loyalty: 3 });
    g.expect.eventLog([{ kind: 'counterRemoved', counter: 'loyalty', count: 1 }]);
    g.expect.noEvent({ kind: 'counterAdded', counter: 'loyalty' });
  });

  test('two instances add [+2]: a [-2] puts nothing on and removes nothing', () => {
    const g = board([TAX.name, TAX_TWIN.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 2, targets: [BEARS] });
    g.expect.counters(WALKER, { loyalty: 4 });
    g.expect.noEvent({ kind: 'counterRemoved' });
  });

  test('CR 606.6 reads the total: a [-3] with 2 counters can be activated, removing 2', () => {
    const g = scenario()
      .define(TAX)
      .seat(0)
      .battlefield(TAX.name)
      .battlefield(ULT, { counters: { loyalty: 2 } })
      .seat(1)
      .build();
    g.act(0).activate(ULT, { ability: 1 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(ULT, 'graveyard', { seat: 0 });
  });

  test('[-X]: X may be one more than the loyalty, and X - 1 counters are removed', () => {
    const g = board([TAX.name, XW]);
    const a = g.act(0).activate(XW, { ability: 1 });
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error('expected chooseX');
    expect(d.max).toBe(4);
    a.x(2).targets([BEARS]);
    g.expect.counters(XW, { loyalty: 2 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('[-X] with X = 0 puts one counter on', () => {
    const g = board([TAX.name, XW]);
    g.act(0).activate(XW, { ability: 1 }).x(0).targets([BEARS]);
    g.expect.counters(XW, { loyalty: 4 });
  });

  test('it still allows only one loyalty ability of the permanent a turn (CR 606.3)', () => {
    const g = board([TAX.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    expect(g.act(0).try.activate(WALKER, { ability: 1 }).ok).toBe(false);
  });

  test('only the abilities its controller activates', () => {
    const g = scenario()
      .define(TAX)
      .seat(0)
      .battlefield(TAX.name)
      .seat(1)
      .library('Island', { count: 6 })
      .battlefield(WALKER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).activate(WALKER, { ability: 0 });
    g.expect.counters(WALKER, { loyalty: 5 });
  });

  test('without the static ability a [+1] puts one counter on', () => {
    const g = board([WALKER]);
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.counters(WALKER, { loyalty: 5 });
  });
});

describe('planeswalkers you control are not put into the graveyard for 0 loyalty (CR 704.5i)', () => {
  test('a [-4] to 0 loyalty leaves the walker on the battlefield', () => {
    const g = scenario()
      .define(KEEPER)
      .seat(0)
      .battlefield(KEEPER.name)
      .battlefield(WALKER, { counters: { loyalty: 2 } })
      .seat(1)
      .battlefield(BEARS)
      .build();
    g.act(0).activate(WALKER, { ability: 2, targets: [BEARS] });
    g.passAll();
    g.expect.counters(WALKER, { loyalty: 0 });
    g.expect.zone(WALKER, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with 0 loyalty its [+1] and [0] may be activated, its [-2] may not (CR 606.6)', () => {
    const g = scenario()
      .define(KEEPER)
      .seat(0)
      .library('Island', { count: 3 })
      .battlefield(KEEPER.name)
      .battlefield(WALKER, { counters: { loyalty: 0 } })
      .seat(1)
      .battlefield(BEARS)
      .build();
    g.expect.zone(WALKER, 'battlefield', { seat: 0 });
    expect(g.act(0).try.activate(WALKER, { ability: 2, targets: [BEARS] }).ok).toBe(false);
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.counters(WALKER, { loyalty: 1 });
  });

  test('once the permanent with the ability is gone, the state-based action puts it into the graveyard', () => {
    const g = scenario()
      .define(KEEPER_CREATURE)
      .seat(0)
      .battlefield(KEEPER_CREATURE.name, WALKER)
      .battlefield(ULT, { counters: { loyalty: 0 } })
      .seat(1)
      .build();
    g.act(0).activate(WALKER, { ability: 2, targets: [KEEPER_CREATURE.name] });
    g.expect.zone(ULT, 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.zone(KEEPER_CREATURE.name, 'graveyard', { seat: 0 });
    g.expect.zone(ULT, 'graveyard', { seat: 0 });
  });

  test("an opponent's planeswalker is not kept", () => {
    const g = scenario()
      .define(KEEPER)
      .seat(0)
      .battlefield(KEEPER.name)
      .seat(1)
      .battlefield(WALKER, { counters: { loyalty: 0 } })
      .build();
    g.passAll();
    g.expect.zone(WALKER, 'graveyard', { seat: 1 });
  });
});

describe('"if you removed two or more loyalty counters to activate it" (CR 606.4, 603.4)', () => {
  test('a [-2] draws before the loyalty ability resolves', () => {
    const g = board([SCULPTOR.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 2, targets: [BEARS] });
    g.expect.stack([`${SCULPTOR.name} (ability)`, `${WALKER} (ability)`]);
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('a [+1] or a [0] does not trigger it', () => {
    const g = board([SCULPTOR.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.stack([`${WALKER} (ability)`]);
  });

  test('[-X] triggers it for X = 2, not for X = 1', () => {
    const two = board([SCULPTOR.name, XW]);
    two.act(0).activate(XW, { ability: 1 }).x(2).targets([BEARS]);
    two.expect.stack([`${SCULPTOR.name} (ability)`, `${XW} (ability)`]);
    const one = board([SCULPTOR.name, XW]);
    one.act(0).activate(XW, { ability: 1 }).x(1).targets([BEARS]);
    one.expect.stack([`${XW} (ability)`]);
  });

  test('it counts the counters the total cost removed: with an additional [+1], a [-2] removes one', () => {
    const g = board([SCULPTOR.name, TAX.name, WALKER]);
    g.act(0).activate(WALKER, { ability: 2, targets: [BEARS] });
    g.expect.stack([`${WALKER} (ability)`]);
  });
});
