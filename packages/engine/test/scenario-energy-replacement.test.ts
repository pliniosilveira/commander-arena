// "If you would get one or more {E}, you get twice that many {E} instead." and "..., you get that many plus one {E} instead." (Aether Refinery and Izzet Generatorium shapes):
// `energyGainDouble` and `energyGainBonus`; "Activate only if you've paid or lost four or more {E} this turn" and "This spell costs {1} less to cast for each {E} you've paid or lost
// this turn" (Izzet Generatorium and Blaster Hulk shapes): the amount `energyPaidOrLostThisTurn`. Pins: CR 107.14 (to pay {E} is to remove an energy counter), CR 122.1 (a player's
// counters), CR 614.1a and 614.5 (a replacement applies once to an event, so two doublers quadruple), CR 616.1 (the player getting the energy orders a doubling and an addition, whoever
// controls them: the rulings of Aether Refinery), CR 701.34a (proliferate gives a counter), CR 602.5b (an activation restriction), CR 601.2f (a cost reduction is worked out as the
// spell is cast). Four seats throughout. Cards: SYNTHETIC, defined here, and SYNTHETIC fixtures (Energy Scribe, Spreading Growth).
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const artifact = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities,
  });

const sorcery = (name: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'test',
    spell: { effect },
  });

const PAID_OR_LOST = { kind: 'energyPaidOrLostThisTurn' } as const;

const DOUBLER = 'SYNTHETIC Energy Doubler';
const ADDER = 'SYNTHETIC Energy Adder';
const SPARK = 'SYNTHETIC Spark Rite'; // You get {E}{E}.
const SPARK_ALL = 'SYNTHETIC Spark for All'; // Each player gets {E}{E}.
const AMPLIFY = 'SYNTHETIC Amplify Counters'; // Double the number of each kind of counter you have.
const DRAIN = 'SYNTHETIC Counter Drain'; // Each opponent loses all counters.
const HULK = 'SYNTHETIC Energy Hulk'; // {6}{R}{R}, costs {1} less for each {E} paid or lost this turn.
const SCRIBE = 'SYNTHETIC Energy Scribe'; // Pay {E}{E}: Draw a card.
const SPREAD = 'SYNTHETIC Spreading Growth'; // {G}: Proliferate.

const doubler = artifact(DOUBLER, [
  { kind: 'replacement', replacement: { kind: 'energyGainDouble' } },
]);
const adder = artifact(ADDER, [
  { kind: 'replacement', replacement: { kind: 'energyGainBonus', amount: 1 } },
  {
    kind: 'activated',
    cost: [{ kind: 'tap' }],
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    activateOnlyIf: {
      kind: 'amountIs',
      amount: PAID_OR_LOST,
      compare: { cmp: 'atLeast', value: 4 },
    },
  },
]);
const spark = sorcery(SPARK, { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 });
const sparkAll = sorcery(SPARK_ALL, {
  kind: 'gainEnergy',
  player: { kind: 'eachPlayer' },
  amount: 2,
});
const amplify = sorcery(AMPLIFY, { kind: 'doublePlayerCounters', player: { kind: 'you' } });
const drain = sorcery(DRAIN, { kind: 'removeAllPlayerCounters', player: { kind: 'eachOpponent' } });
const hulk = singleFace({
  name: HULK,
  manaCost: ['6', 'R', 'R'],
  types: ['artifact', 'creature'],
  subtypes: ['Pirate'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 8,
  toughness: 8,
  oracleText: 'test',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'costReduction', spells: { kind: 'this' }, amount: PAID_OR_LOST },
    },
  ],
});

const DEFINED = [doubler, adder, spark, sparkAll, amplify, drain, hulk];
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Four seats; seat 0 on its main phase with Mountains and a Forest. */
const table = (opts: {
  mine?: readonly string[];
  hand?: readonly string[];
  energy?: number;
  theirs?: readonly string[];
  theirEnergy?: number;
  lands?: number;
}) => {
  let b = scenario({ seats: 4 });
  for (const card of DEFINED) b = b.define(card);
  return b
    .seat(0)
    .energy(opts.energy ?? 0)
    .library(...LIBRARY)
    .hand(...(opts.hand ?? []))
    .battlefield(...Array.from({ length: opts.lands ?? 2 }, () => 'Mountain'), 'Forest')
    .battlefield(...(opts.mine ?? []))
    .seat(1)
    .energy(opts.theirEnergy ?? 0)
    .library(...LIBRARY)
    .battlefield(...(opts.theirs ?? []))
    .seat(2)
    .energy(opts.theirEnergy ?? 0)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

const castAndResolve = (g: ReturnType<typeof table>, name: string) => {
  g.act(0).cast(name, { pay: true });
  g.passAll();
};

describe('the cards are valid', () => {
  test.each(DEFINED)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('"you get twice that many {E} instead" and "that many plus one {E} instead" (CR 614.1a, 614.5)', () => {
  test('one doubler: two energy become four', () => {
    const g = table({ mine: [DOUBLER], hand: [SPARK] });
    castAndResolve(g, SPARK);
    g.expect.energy(0, 4);
  });

  test('two doublers: four times as many (the ruling: each applies once)', () => {
    const g = table({ mine: [DOUBLER, DOUBLER], hand: [SPARK] });
    castAndResolve(g, SPARK);
    g.expect.pending('priority', 0);
    g.expect.energy(0, 8);
  });

  test('one adder: two become three; two adders: four (the ruling: plus two)', () => {
    const one = table({ mine: [ADDER], hand: [SPARK] });
    castAndResolve(one, SPARK);
    one.expect.energy(0, 3);
    const two = table({ mine: [ADDER, ADDER], hand: [SPARK] });
    castAndResolve(two, SPARK);
    two.expect.pending('priority', 0);
    two.expect.energy(0, 4);
  });

  test("only the controller's: an opponent's doubler does nothing for me, and the gain of each player is its own event", () => {
    const g = table({ theirs: [DOUBLER], hand: [SPARK_ALL] });
    castAndResolve(g, SPARK_ALL);
    g.expect.energy(0, 2);
    g.expect.energy(1, 4);
    g.expect.energy(2, 2);
    g.expect.energy(3, 2);
  });

  test('no energy is no event: nothing to replace', () => {
    const g = table({ mine: [ADDER], hand: [AMPLIFY] });
    castAndResolve(g, AMPLIFY);
    g.expect.energy(0, 0);
  });
});

describe('a doubling and an addition: the player getting the energy chooses the order (CR 616.1)', () => {
  test('the question offers both, with the outcome of each order', () => {
    const g = table({ mine: [DOUBLER, ADDER], hand: [SPARK] });
    castAndResolve(g, SPARK);
    const q = chooseOptionDecision(g);
    expect(q.seat).toBe(0);
    expect(q.purpose).toBe('replacement');
    expect(q.replacement).toMatchObject({ energy: { seat: 0, amount: 2 } });
    const outcomes = (q.replacement?.choices ?? []).map((c) =>
      'outcome' in c && 'amount' in c.outcome ? c.outcome.amount : null,
    );
    expect(outcomes).toEqual([5, 6]);
  });

  test('doubling first: (2 x 2) + 1 = 5', () => {
    const g = table({ mine: [DOUBLER, ADDER], hand: [SPARK] });
    castAndResolve(g, SPARK);
    g.act(0).chooseOption(chooseOptionDecision(g).options[0] as string);
    g.expect.pending('priority', 0);
    g.expect.energy(0, 5);
  });

  test('adding first: (2 + 1) x 2 = 6', () => {
    const g = table({ mine: [DOUBLER, ADDER], hand: [SPARK] });
    castAndResolve(g, SPARK);
    g.act(0).chooseOption(chooseOptionDecision(g).options[1] as string);
    g.expect.pending('priority', 0);
    g.expect.energy(0, 6);
    g.expect.invariants();
  });

  test('the opponent who gets energy from my spell is the one asked, about the permanents they control', () => {
    const g = table({ theirs: [DOUBLER, ADDER], hand: [SPARK_ALL] });
    castAndResolve(g, SPARK_ALL);
    const q = chooseOptionDecision(g);
    expect(q.seat).toBe(1);
    g.act(1).chooseOption(q.options[1] as string);
    g.expect.energy(0, 2);
    g.expect.energy(1, 6);
    g.expect.energy(2, 2);
  });
});

describe('every way of getting energy is replaced', () => {
  test('proliferate gives one energy counter, doubled to two (CR 701.34a, 122.1)', () => {
    const g = table({ mine: [DOUBLER], hand: [SPREAD], energy: 1 });
    castAndResolve(g, SPREAD);
    g.choose({ kind: 'choosePermanents', objects: [], players: [0] });
    g.expect.energy(0, 3);
  });

  test('proliferate with a doubling and an addition asks the order: adding first, (1 + 1) x 2 more', () => {
    const g = table({ mine: [DOUBLER, ADDER], hand: [SPREAD], energy: 1 });
    castAndResolve(g, SPREAD);
    g.choose({ kind: 'choosePermanents', objects: [], players: [0] });
    const q = chooseOptionDecision(g);
    expect(q.replacement).toMatchObject({ energy: { seat: 0, amount: 1 } });
    g.act(0).chooseOption(q.options[1] as string);
    g.expect.pending('priority', 0);
    g.expect.energy(0, 5);
  });

  test('doubling the counters you have gets you that many, doubled again', () => {
    const g = table({ mine: [DOUBLER], hand: [AMPLIFY], energy: 3 });
    castAndResolve(g, AMPLIFY);
    g.expect.energy(0, 9);
  });
});

describe('"{E} you\'ve paid or lost this turn" (CR 107.14)', () => {
  test('the activation restriction: four paid allows the draw, two do not (CR 602.5b)', () => {
    const g = table({ mine: [ADDER, SCRIBE], energy: 6 });
    g.expect.illegal(0, { activate: ADDER, ability: 1 });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.illegal(0, { activate: ADDER, ability: 1 });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.legal(0, { activate: ADDER, ability: 1 });
    g.act(0).activate(ADDER, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
  });

  test('energy an effect removes is energy lost, by the player who had it', () => {
    const g = table({ hand: [DRAIN], theirEnergy: 5 });
    castAndResolve(g, DRAIN);
    g.expect.energy(1, 0);
    expect(g.state.turnLog.energyPaidOrLost?.[1]).toBe(5);
    expect(g.state.turnLog.energyPaidOrLost?.[2]).toBe(5);
    expect(g.state.turnLog.energyPaidOrLost?.[0] ?? 0).toBe(0);
  });

  test('the tally is of this turn only', () => {
    const g = table({ mine: [SCRIBE], energy: 2 });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    expect(g.state.turnLog.energyPaidOrLost?.[0]).toBe(2);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(g.state.turnLog.energyPaidOrLost?.[0] ?? 0).toBe(0);
  });

  test('the cost reduction: {6}{R}{R} less four is {2}{R}{R} after four energy paid (CR 601.2f)', () => {
    const g = table({ mine: [SCRIBE], hand: [HULK], energy: 4, lands: 3 });
    // Three Mountains and a Forest: four mana, not enough for {6}{R}{R}.
    g.expect.illegal(0, { cast: HULK });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: HULK });
    g.act(0).cast(HULK, { pay: true });
    g.passAll();
    g.expect.zone(HULK, 'battlefield', { seat: 0 });
  });
});
