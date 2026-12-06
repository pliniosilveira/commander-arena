// "Cast this spell only before combat or during combat before blockers are declared. Roll two d20 and ignore the lower roll. 1-14: choose any number of creatures, they block this turn
// if able. 15-20: you choose which creatures block this turn and how those creatures block." (Berserker's Frenzy): the condition `beforeBlockers`, `rollDie` with `ignoreLowest`, a
// requirement on chosen creatures (`restrict` `mustBlock`) and `controlBlocks`, which makes the controller of the spell answer the declare blockers decision of every defender.
// Pins: CR 706.6 (an ignored roll never happened), CR 706.3 (the results table), CR 509.1a to 509.1d (who declares, restrictions, requirements, the cost to block), CR 608.2d.
// Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const FRENZY = 'SYNTHETIC Frenzy';
const BEAR = 'Grizzly Bears';
const FLIER = 'SYNTHETIC Flier 1/1';
const BRIDGE = 'SYNTHETIC Toll Bridge';

const rows: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'rollDie', sides: 20, ignoreLowest: true },
    {
      kind: 'conditional',
      condition: { kind: 'dieResult', compare: { cmp: 'atMost', value: 14 } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'chooseObjects',
            id: 'blockers',
            filter: { types: ['creature'] },
            count: 1,
            anyNumber: true,
          },
          {
            kind: 'restrict',
            objects: { kind: 'chosen', id: 'blockers' },
            restriction: 'mustBlock',
            duration: 'untilEndOfTurn',
          },
        ],
      },
    },
    {
      kind: 'conditional',
      condition: { kind: 'dieResult', compare: { cmp: 'atLeast', value: 15 } },
      effect: { kind: 'controlBlocks' },
    },
  ],
};

const frenzy: CardDefinition = singleFace({
  name: FRENZY,
  manaCost: ['2', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'test',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'cantCastThis' },
      condition: { kind: 'not', term: { kind: 'beforeBlockers' } },
    },
  ],
  spell: { effect: rows },
});

type Rolled = Extract<ScenarioGame['events'][number], { kind: 'dieRolled' }>;
type Batch = Extract<ScenarioGame['events'][number], { kind: 'diceRolled' }>;
const dice = (g: ScenarioGame): Rolled[] =>
  g.events.filter((e): e is Rolled => e.kind === 'dieRolled');

/** A table of `seats` seats at seat 0's precombat main: seat 0 has the spell, mana and a Bear; every other seat has `theirs`. */
const table = (opts: {
  seats?: 2 | 3 | 4;
  seed: number;
  theirs?: readonly string[];
  mine?: readonly string[];
}): ScenarioGame => {
  let b = scenario({ seats: opts.seats ?? 2 })
    .define(frenzy)
    .seed(opts.seed)
    .seat(0)
    .library(...Array.from({ length: 10 }, () => 'Plains'))
    .hand(FRENZY)
    .battlefield('Mountain', 'Mountain', 'Mountain', ...(opts.mine ?? [BEAR]));
  for (let seat = 1; seat < (opts.seats ?? 2); seat += 1) {
    b = b
      .seat(seat as 1 | 2 | 3)
      .library(...Array.from({ length: 10 }, () => 'Plains'))
      .battlefield(...(opts.theirs ?? [BEAR, BEAR]));
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

/** The kept roll of a game where the spell has been cast and has resolved. */
const castFrenzy = (g: ScenarioGame): number => {
  g.act(0).cast(FRENZY, { pay: true });
  g.passAll();
  return dice(g)[0]?.result ?? -1;
};

/** A seed whose roll is at most 14 (`low`) or at least 15, found by playing the cast out. */
const seedFor = (low: boolean): number => {
  for (let seed = 1; seed < 200; seed += 1) {
    const g = table({ seed });
    const result = castFrenzy(g);
    if (low === result <= 14 && result > 0) return seed;
  }
  throw new Error('no seed');
};

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(frenzy)).toEqual([]);
  });
});

describe('"Cast this spell only before combat or during combat before blockers are declared" (beforeBlockers)', () => {
  test('allowed in the precombat main phase, the beginning of combat and the declare attackers step', () => {
    expect(table({ seed: 1 }).act(0).try.cast(FRENZY).ok).toBe(true);
    const begin = table({ seed: 1 });
    begin.advanceTo('beginningOfCombat');
    expect(begin.act(0).try.cast(FRENZY).ok).toBe(true);
    const attacking = table({ seed: 1 });
    attacking.advanceTo('declareAttackers');
    attacking.act(0).attack(BEAR);
    expect(attacking.state.turn.step).toBe('declareAttackers');
    expect(attacking.act(0).try.cast(FRENZY).ok).toBe(true);
  });

  test.each(['declareBlockers', 'postcombatMain', 'end'] as const)('refused in %s', (step) => {
    const g = table({ seed: 1, mine: [BEAR] });
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEAR);
    g.advanceTo(step);
    // Blockers are declared (none), so seat 0 holds priority in the step itself.
    if (step === 'declareBlockers') g.act(1).noBlocks();
    expect(g.state.turn.step).toBe(step);
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.act(0).try.cast(FRENZY).ok).toBe(false);
  });
});

describe('"Roll two d20 and ignore the lower roll" (CR 706.6)', () => {
  test('one roll is kept, the higher of the two draws of the generator; the other is no event, and the roll counts as two dice', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const g = table({ seed });
      const result = castFrenzy(g);
      expect(dice(g)).toHaveLength(1);
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(20);
      expect(g.events.filter((e): e is Batch => e.kind === 'diceRolled')).toEqual([
        { kind: 'diceRolled', seat: 0, count: 2 },
      ]);
    }
  });

  test('the kept roll is the greater: over many seeds the average is far above the 10.5 of one d20', () => {
    const results = Array.from({ length: 60 }, (_, i) => castFrenzy(table({ seed: i + 1 })));
    const mean = results.reduce((a, b) => a + b, 0) / results.length;
    expect(mean).toBeGreaterThan(12);
    expect(results.some((r) => r <= 14)).toBe(true);
    expect(results.some((r) => r >= 15)).toBe(true);
  });
});

describe('1-14: choose any number of creatures; they block this turn if able', () => {
  test('a chosen creature must block; one not chosen need not', () => {
    const seed = seedFor(true);
    const g = table({ seed });
    g.act(0).cast(FRENZY, { pay: true });
    g.passAll();
    const pending = g.state.pending;
    if (pending?.kind !== 'choosePermanent') throw new Error(`pending is ${pending?.kind}`);
    // choose one of the two opposing Bears
    const theirs = pending.legal.filter((id) => g.state.objects[id]?.owner === 1);
    expect(theirs).toHaveLength(2);
    g.act(0).choosePermanents(theirs[0] as never);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEAR);
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
    expect(d.seat).toBe(1);
    expect(d.defender).toBeUndefined();
    expect(d.candidates.filter((c) => c.mustBlock === true).map((c) => c.blocker)).toEqual([
      theirs[0],
    ]);
    // declaring no block is refused
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
  });

  test('choosing none leaves every defender free', () => {
    const seed = seedFor(true);
    const g = table({ seed });
    g.act(0).cast(FRENZY, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEAR);
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
    expect(d.candidates.some((c) => c.mustBlock === true)).toBe(false);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
  });
});

describe('15-20: you choose which creatures block this turn and how those creatures block', () => {
  const high = (
    opts: Parameters<typeof table>[0] extends infer T ? Omit<T & object, 'seed'> : never,
  ) => {
    for (let seed = 1; seed < 200; seed += 1) {
      const g = table({ ...opts, seed });
      if (castFrenzy(g) >= 15) return g;
    }
    throw new Error('no seed');
  };

  test('the controller of the spell is asked for the blocks of the defending player', () => {
    const g = high({});
    expect(g.state.turnLog.blocksChosenBy).toBe(0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEAR);
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
    expect(d.seat).toBe(0);
    expect(d.defender).toBe(1);
    expect(d.candidates).toHaveLength(2);
    // the defender cannot answer, the chooser can; the actions list is the chooser's
    expect(getLegalActions(g.state, 1)).toEqual([]);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'declareBlockers')).toBe(true);
    // two of the defender's Bears block the one attacker; they are blocking, under the defender's control
    const [a, b] = d.candidates.map((c) => c.blocker);
    g.choose(0, {
      kind: 'declareBlockers',
      blocks: [
        { blocker: a as never, attacker: d.attackers[0]?.attacker as never },
        { blocker: b as never, attacker: d.attackers[0]?.attacker as never },
      ],
    });
    expect(g.state.combat?.blocks).toHaveLength(2);
    // the blockers are the defender's creatures; the attacker is not unblocked
    g.expect.invariants();
    g.passAll();
    // 2/2 attacker blocked by two 2/2s: it dies, one blocker dies, no damage to the defending player
    g.expect.life(1, 40);
  });

  test('the rules still bind the declaration: a creature without flying or reach cannot block a flier', () => {
    const g = high({ mine: [FLIER] });
    g.advanceTo('declareAttackers');
    g.act(0).attack(FLIER);
    g.advanceTo('declareBlockers');
    g.passAll();
    // no creature of the defender can block a flier, so there is no declaration to make
    expect(g.state.pending?.kind).not.toBe('declareBlockers');
    expect(g.state.combat?.blocks ?? []).toEqual([]);
  });

  test('a cost to block is paid by the defender, not the chooser; declining makes the chooser propose again', () => {
    const g = high({ theirs: [BEAR, BRIDGE, 'Mountain'] });
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEAR);
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
    expect(d.seat).toBe(0);
    const blocker = d.candidates[0]?.blocker as never;
    const attacker = d.attackers[0]?.attacker as never;
    g.choose(0, { kind: 'declareBlockers', blocks: [{ blocker, attacker }] });
    const pay = g.state.pending;
    if (pay?.kind !== 'payMana') throw new Error(`pending is ${pay?.kind}`);
    // the defender pays (seat 1), and declining asks the chooser again
    expect(pay.seat).toBe(1);
    g.choose(1, { kind: 'cancel' });
    const again = g.state.pending;
    if (again?.kind !== 'declareBlockers') throw new Error(`pending is ${again?.kind}`);
    expect(again.seat).toBe(0);
    expect(again.defender).toBe(1);
    expect(g.state.combat?.blocks ?? []).toEqual([]);
  });

  test('with three seats attacked, the controller declares the blocks of each defender in turn', () => {
    const g = high({ seats: 3, mine: [BEAR, BEAR] });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: BEAR, seat: 0, nth: 0 }, target: { player: 1 } },
      { attacker: { name: BEAR, seat: 0, nth: 1 }, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.passAll();
    const first = g.state.pending;
    if (first?.kind !== 'declareBlockers') throw new Error(`pending is ${first?.kind}`);
    expect([first.seat, first.defender]).toEqual([0, 1]);
    g.choose(0, { kind: 'declareBlockers', blocks: [] });
    const second = g.state.pending;
    if (second?.kind !== 'declareBlockers') throw new Error(`pending is ${second?.kind}`);
    expect([second.seat, second.defender]).toEqual([0, 2]);
  });

  test('the effect ends with the turn', () => {
    const g = high({});
    expect(g.state.turnLog.blocksChosenBy).toBe(0);
    g.advanceTo('postcombatMain');
    g.advanceTo('precombatMain', { turn: 4 });
    expect(g.state.turnLog.blocksChosenBy).toBeUndefined();
  });
});
