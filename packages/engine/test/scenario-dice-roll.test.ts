// "Whenever you roll one or more dice" (Vrondiss, Rage of Ancients; Barbarian Class) and "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest
// roll" (Barbarian Class): the trigger `rollsDice`, the event `diceRolled` and the replacement `rollDiceExtraIgnoreLowest`.
// Pins: CR 706.1 (a roll of dice), CR 706.6 (an ignored roll never happened: no event, no trigger, no result), CR 603.2 (one occurrence for a roll of several dice), CR 614.1a and 614.5
// (a replacement of the roll applies once; two make two extra dice and two ignored), CR 706.2 (the natural result). Four seats throughout. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { nextInt } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const spell = (name: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'test',
    spell: { effect },
  });

const enchantment = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'test',
    abilities,
  });

const ROLL = 'SYNTHETIC Roll One'; // Roll a d20.
const ROLL_TWO = 'SYNTHETIC Roll Two'; // Roll two d20 and choose one result.
const ROLL_ALL = 'SYNTHETIC Roll Off'; // {T}: each player rolls a d20 (a creature; the ability bars the opponents with the highest result from attacking, which these tests ignore).
const WATCH_YOU = 'SYNTHETIC Watch You'; // Whenever you roll one or more dice, you gain 1 life.
const WATCH_OPP = 'SYNTHETIC Watch Opponents'; // Whenever an opponent rolls one or more dice, you gain 1 life.
const WATCH_ANY = 'SYNTHETIC Watch Any'; // Whenever a player rolls one or more dice, you gain 1 life.
const EXTRA = 'SYNTHETIC Extra Die'; // If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.

const DEFINED = [
  spell(ROLL, { kind: 'rollDie', sides: 20 }),
  spell(ROLL_TWO, { kind: 'rollDie', sides: 20, count: 2 }),
  singleFace({
    name: ROLL_ALL,
    manaCost: ['R'],
    types: ['creature'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: { kind: 'eachPlayerRollsBarHighest', sides: 20, creature: { kind: 'this' } },
      },
    ],
  }),
  enchantment(WATCH_YOU, [
    {
      kind: 'triggered',
      trigger: { kind: 'rollsDice', who: 'you' },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ]),
  enchantment(WATCH_OPP, [
    {
      kind: 'triggered',
      trigger: { kind: 'rollsDice', who: 'opponent' },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ]),
  enchantment(WATCH_ANY, [
    {
      kind: 'triggered',
      trigger: { kind: 'rollsDice', who: 'any' },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ]),
  enchantment(EXTRA, [{ kind: 'replacement', replacement: { kind: 'rollDiceExtraIgnoreLowest' } }]),
];

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Four seats; seat 0 at its main phase with the spell in hand and mana, `mine` and `theirs` (seat 1) on the battlefield. */
const table = (opts: {
  hand?: string;
  mine?: readonly string[];
  theirs?: readonly string[];
  seed?: number;
}): ScenarioGame => {
  let b = scenario({ seats: 4 }).seed(opts.seed ?? 1);
  for (const card of DEFINED) b = b.define(card);
  return b
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .hand(...(opts.hand === undefined ? [] : [opts.hand]))
    .battlefield('Mountain', 'Mountain', 'Mountain')
    .battlefield(...(opts.mine ?? []))
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .battlefield(...(opts.theirs ?? []))
    .seat(2)
    .life(20)
    .library(...LIBRARY)
    .seat(3)
    .life(20)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

type Rolled = Extract<ScenarioGame['events'][number], { kind: 'dieRolled' }>;
type Batch = Extract<ScenarioGame['events'][number], { kind: 'diceRolled' }>;
const dice = (g: ScenarioGame): Rolled[] =>
  g.events.filter((e): e is Rolled => e.kind === 'dieRolled');
const batches = (g: ScenarioGame): Batch[] =>
  g.events.filter((e): e is Batch => e.kind === 'diceRolled');

const cast = (g: ScenarioGame, name: string): void => {
  if (name === ROLL_ALL) g.act(0).activate(ROLL_ALL, { pay: true });
  else g.act(0).cast(name, { pay: true });
  g.passAll();
};

/** The natural results `n` draws of the generator give, 1-based, from the generator as it stands. */
const draws = (g: ScenarioGame, sides: number, n: number): number[] => {
  let rng = g.state.rng;
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const [index, next] = nextInt(rng, sides);
    rng = next;
    out.push(index + 1);
  }
  return out;
};

describe('the cards are valid', () => {
  test.each(DEFINED)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('"whenever you roll one or more dice" (CR 706.1, 603.2)', () => {
  test('a roll of one die triggers once; the opponents and a watcher of another seat do not', () => {
    const g = table({ hand: ROLL, mine: [WATCH_YOU], theirs: [WATCH_YOU] });
    cast(g, ROLL);
    expect(batches(g)).toEqual([{ kind: 'diceRolled', seat: 0, count: 1 }]);
    g.expect.life(0, 21);
    g.expect.life(1, 20);
    g.expect.life(2, 20);
    g.expect.invariants();
  });

  test('a roll of two dice is one roll: it triggers once', () => {
    const g = table({ hand: ROLL_TWO, mine: [WATCH_YOU] });
    g.act(0).cast(ROLL_TWO, { pay: true });
    g.passAll();
    // The roll is done; the choice of a result is the next instruction of the spell, and the trigger waits for it to end.
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseOption') throw new Error('no choice of a result is pending');
    g.act(0).chooseOption(pending.options[0] ?? '');
    g.passAll();
    expect(dice(g)).toHaveLength(2);
    expect(batches(g)).toEqual([{ kind: 'diceRolled', seat: 0, count: 2 }]);
    g.expect.life(0, 21);
  });

  test('a roll-off is one roll for each of the four players: "you" counts one, "an opponent" three, "a player" four', () => {
    const you = table({ mine: [ROLL_ALL, WATCH_YOU] });
    cast(you, ROLL_ALL);
    expect(batches(you).map((b) => b.seat)).toEqual([0, 1, 2, 3]);
    you.expect.life(0, 21);

    const opp = table({ mine: [ROLL_ALL, WATCH_OPP] });
    cast(opp, ROLL_ALL);
    opp.expect.life(0, 23);

    const any = table({ mine: [ROLL_ALL, WATCH_ANY] });
    cast(any, ROLL_ALL);
    any.expect.life(0, 24);
  });

  test("a watcher of an opponent triggers from the opponent's roll, and its controller gains the life", () => {
    const g = table({ mine: [ROLL_ALL], theirs: [WATCH_YOU] });
    cast(g, ROLL_ALL);
    g.expect.life(1, 21);
    g.expect.life(0, 20);
  });
});

describe('"instead roll that many dice plus one and ignore the lowest roll" (CR 614.1a, 706.6)', () => {
  test('a roll of one die rolls two and keeps the higher; the ignored die is no event', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const g = table({ hand: ROLL, mine: [EXTRA], seed });
      const [a = 0, b = 0] = draws(g, 20, 2);
      cast(g, ROLL);
      expect(dice(g)).toEqual([{ kind: 'dieRolled', seat: 0, sides: 20, result: Math.max(a, b) }]);
      expect(batches(g)).toEqual([{ kind: 'diceRolled', seat: 0, count: 1 }]);
    }
  });

  test('a roll of two dice rolls three and keeps the two higher, in the order rolled', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const g = table({ hand: ROLL_TWO, mine: [EXTRA], seed });
      const rolled = draws(g, 20, 3);
      const lowestAt = rolled.indexOf(Math.min(...rolled));
      const kept = rolled.filter((_, i) => i !== lowestAt);
      g.act(0).cast(ROLL_TWO, { pay: true });
      g.passAll();
      expect(dice(g).map((d) => d.result)).toEqual(kept);
      expect(batches(g)).toEqual([{ kind: 'diceRolled', seat: 0, count: 2 }]);
    }
  });

  test('two of them: a roll of one die rolls three and keeps the highest (each applies once, CR 614.5)', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const g = table({ hand: ROLL, mine: [EXTRA, EXTRA], seed });
      const rolled = draws(g, 20, 3);
      cast(g, ROLL);
      expect(dice(g).map((d) => d.result)).toEqual([Math.max(...rolled)]);
    }
  });

  test('it uses the generator once for each die rolled, ignored ones included', () => {
    const g = table({ hand: ROLL, mine: [EXTRA] });
    let rng = g.state.rng;
    for (let i = 0; i < 2; i += 1) rng = nextInt(rng, 20)[1];
    cast(g, ROLL);
    expect(g.state.rng).toEqual(rng);
  });

  test('it changes only the rolls of its controller: an opponent rolling in a roll-off rolls one die; the controller rolls two and keeps one', () => {
    const g = table({ mine: [ROLL_ALL, EXTRA] });
    cast(g, ROLL_ALL);
    expect(dice(g).map((d) => d.seat)).toEqual([0, 1, 2, 3]);
    expect(batches(g).map((b) => b.count)).toEqual([1, 1, 1, 1]);
    // Seat 0 rolled first, two dice (two draws), the others one each: five draws in all.
    let rng = table({ mine: [ROLL_ALL, EXTRA] }).state.rng;
    for (let i = 0; i < 5; i += 1) rng = nextInt(rng, 20)[1];
    expect(g.state.rng).toEqual(rng);
  });

  test("an opponent's permanent does not apply to my roll", () => {
    const g = table({ hand: ROLL, theirs: [EXTRA] });
    const [a = 0] = draws(g, 20, 1);
    cast(g, ROLL);
    expect(dice(g).map((d) => d.result)).toEqual([a]);
  });

  test('the ignored die triggers nothing: a watcher triggers once and only for the kept die', () => {
    const g = table({ hand: ROLL, mine: [EXTRA, WATCH_YOU] });
    cast(g, ROLL);
    g.expect.life(0, 21);
  });
});
