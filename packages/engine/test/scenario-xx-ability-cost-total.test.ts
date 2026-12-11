// The total cost of an activated ability (CR 602.2b: activating follows the casting steps of CR 601.2b-h). X is announced first, so a cost
// reduction applies to the total cost with X in it as generic mana (CR 601.2f, 107.3a); and the player applies several reductions in any order
// (CR 601.2f), so a reduction that stops at a floor ("can't reduce the mana in that cost to less than one mana") is not made worse by the order.
// Pins: CR 601.2f (Casting Spells: the total cost, reductions in any order, never below {0}), 602.2b (Activating Activated Abilities), 107.3a
// (X is the announced value), 118.7a (a reduction takes generic mana only).
// Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { cheapestTotal, type ManaReduction } from '../src/rules/activate-adjust';
import { reduceGeneric } from '../src/rules/x-value';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const WITCH = 'SYNTHETIC Cauldron Witch';
const X_HEALER = 'SYNTHETIC X Healer';
const X_SELF = 'SYNTHETIC Thrifty X Healer';
const TWO_SELF = 'SYNTHETIC Thrifty Healer';
const TWO_PLAIN = 'SYNTHETIC Plain Healer';

const gain = (amount: number | { readonly kind: 'x' }) =>
  ({ kind: 'gainLife', player: { kind: 'you' }, amount }) as const;

const creature = (name: string, oracleText: string, abilities: readonly Ability[]) =>
  singleFace({
    name,
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Cleric'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText,
    abilities,
  });

// The shape of Agatha of the Vile Cauldron's first ability, on a 2-power creature.
const CAULDRON_WITCH = singleFace({
  name: WITCH,
  manaCost: ['B', 'G'],
  types: ['creature'],
  subtypes: ['Human', 'Warlock'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  power: 2,
  toughness: 2,
  oracleText:
    "Activated abilities of creatures you control cost {X} less to activate, where X is this creature's power. This effect can't reduce the mana in that cost to less than one mana.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'abilityCostReduction',
        abilities: 'ofObjects',
        objects: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        amount: { kind: 'powerOf', of: { kind: 'this' } },
        minTotal: 1,
      },
    },
  ],
});
const X_HEALER_CARD = creature(X_HEALER, '{X}: You gain X life.', [
  { kind: 'activated', cost: [{ kind: 'mana', symbols: ['X'] }], effect: gain({ kind: 'x' }) },
]);
const X_SELF_CARD = creature(
  X_SELF,
  '{X}: You gain X life. This ability costs {1} less to activate.',
  [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['X'] }],
      effect: gain({ kind: 'x' }),
      costReducedBy: { amount: 1 },
    },
  ],
);
const TWO_SELF_CARD = creature(
  TWO_SELF,
  '{2}: You gain 1 life. This ability costs {1} less to activate.',
  [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['2'] }],
      effect: gain(1),
      costReducedBy: { amount: 1 },
    },
  ],
);
const TWO_PLAIN_CARD = creature(TWO_PLAIN, '{2}: You gain 1 life.', [
  { kind: 'activated', cost: [{ kind: 'mana', symbols: ['2'] }], effect: gain(1) },
]);

const CARDS = [CAULDRON_WITCH, X_HEALER_CARD, X_SELF_CARD, TWO_SELF_CARD, TWO_PLAIN_CARD];

type Builder = ReturnType<typeof scenario>;

function game(configure: (b: Builder) => Builder): ScenarioGame {
  let b = scenario();
  for (const card of CARDS) b = b.define(card);
  return configure(b.seat(0).life(20).library('Plains', 'Plains', 'Plains'))
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain')
    .build();
}

const offered = (g: ScenarioGame, name: string): boolean =>
  g.legalActions(0).some((a) => a.kind === 'activate' && a.object === g.id(name));

const life = (g: ScenarioGame): number => g.state.seats[0]?.life ?? 0;

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('X is in the total cost before the reductions apply (CR 601.2f, 602.2b, 107.3a)', () => {
  test('{X} with X = 3 and a reduction of 2 that leaves one mana costs {1}: one Forest pays it', () => {
    const g = game((b) => b.battlefield(WITCH, X_HEALER, 'Forest'));
    expect(offered(g, X_HEALER)).toBe(true);
    const h = g.act(0).activate(X_HEALER);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseX');
    // X = 3 is the most one mana pays: {3} less 2 is {1}; X = 4 would leave {2}.
    if (d?.kind === 'chooseX') expect(d.max).toBe(3);
    h.x(3);
    g.expect.pending('payMana', 0);
    h.pay();
    g.expect.tapped('Forest');
    g.passAll();
    expect(life(g)).toBe(23);
    g.expect.invariants();
  });

  test('the floor counts X: with X = 1 the cost stays {1}, so with no mana only X = 0 is possible', () => {
    const g = game((b) => b.battlefield(WITCH, X_HEALER));
    g.act(0).activate(X_HEALER);
    // X = 0 is the only value: nothing is asked and nothing is paid.
    g.expect.stack([`${X_HEALER} (ability)`]);
    g.passAll();
    expect(life(g)).toBe(20);
  });

  test('the ability\'s own "costs {1} less" takes {1} off an X of 1: it is paid with no mana', () => {
    const g = game((b) => b.battlefield(X_SELF));
    expect(offered(g, X_SELF)).toBe(true);
    const h = g.act(0).activate(X_SELF);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseX');
    if (d?.kind === 'chooseX') expect(d.max).toBe(1);
    h.x(1);
    g.expect.stack([`${X_SELF} (ability)`]);
    g.passAll();
    expect(life(g)).toBe(21);
  });
});

describe('several reductions are applied in the order that is best for the player (CR 601.2f)', () => {
  test('{2} with its own {1} less and a floored reduction of 2: the floored one first leaves {1}, then {0}', () => {
    const g = game((b) => b.battlefield(WITCH, TWO_SELF));
    expect(offered(g, TWO_SELF)).toBe(true);
    g.act(0).activate(TWO_SELF);
    g.expect.stack([`${TWO_SELF} (ability)`]);
    g.passAll();
    expect(life(g)).toBe(21);
    g.expect.invariants();
  });

  test('the floor still holds for a single reduction: {2} less 2 is {1}, not {0}', () => {
    const g = game((b) => b.battlefield(WITCH, TWO_PLAIN));
    expect(offered(g, TWO_PLAIN)).toBe(false);
    const paid = game((b) => b.battlefield(WITCH, TWO_PLAIN, 'Forest'));
    expect(offered(paid, TWO_PLAIN)).toBe(true);
    paid.act(0).activate(TWO_PLAIN, { pay: true });
    paid.expect.tapped('Forest');
  });
});

describe('the order the engine applies the reductions in is the cheapest one (CR 601.2f)', () => {
  /** How much mana the symbols are: a generic number its value, any other symbol one. */
  const manaIn = (symbols: readonly string[]): number =>
    symbols.reduce((sum, s) => sum + (/^\d+$/u.test(s) ? Number(s) : 1), 0);
  /** One reduction applied: never below its floor, generic mana only. */
  const step = (symbols: readonly string[], r: ManaReduction): string[] =>
    reduceGeneric(symbols, Math.min(r.by, Math.max(0, manaIn(symbols) - r.floor)));
  const orders = <T>(items: readonly T[]): T[][] =>
    items.length <= 1
      ? [[...items]]
      : items.flatMap((item, i) =>
          orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
        );
  const colored = (symbols: readonly string[]) => symbols.filter((s) => !/^\d+$/u.test(s));

  test('no order of the reductions leaves less to pay, and the colored mana is never touched', () => {
    const costs = [['5'], ['3', 'G'], ['1', 'B', 'B'], ['G'], ['7', 'U']];
    const floored: ManaReduction[][] = [
      [],
      [{ by: 2, floor: 1 }],
      [
        { by: 3, floor: 1 },
        { by: 1, floor: 3 },
      ],
      [
        { by: 4, floor: 2 },
        { by: 2, floor: 1 },
      ],
    ];
    for (const cost of costs) {
      for (const withFloor of floored) {
        for (const free of [[], [1], [1, 2], [3]]) {
          const items = [...withFloor, ...free.map((by) => ({ by, floor: 0 }))];
          const engine = cheapestTotal(
            cost,
            withFloor,
            free.reduce((a, b) => a + b, 0),
          );
          const best = Math.min(...orders(items).map((o) => manaIn(o.reduce(step, cost))));
          expect(manaIn(engine)).toBe(best);
          expect(colored(engine)).toEqual(colored(cost));
        }
      }
    }
  });
});
