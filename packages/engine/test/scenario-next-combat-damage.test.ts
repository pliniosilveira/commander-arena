// "Whenever a creature attacks, flip a coin. If you win the flip, the next time that creature would deal combat damage this turn, it deals double that damage instead. If you lose the flip, the
// next time that creature would deal combat damage this turn, prevent that damage." (Impulsive Maneuvers): `doubleNextCombatDamage` and a `preventDamage` shield with `once`, both about the
// attacking creature. The card is SYNTHETIC (src/cards/fixtures/synthetic-coin.ts). Pins: CR 614.1a, 615.8, 510.2 (the combat damage of a step is one time, whatever the number of recipients),
// CR 611.2c. The CR text file was not in the worktree, so no rule was looked up.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MANEUVERS = 'SYNTHETIC Coin Maneuvers';
const BEARS = 'Grizzly Bears';
const GIANT = 'Wall of Stone';
const PLAINS = Array.from({ length: 12 }, () => 'Plains');

describe('the card is valid', () => {
  test('valid', () => {
    expect(validateCard(syntheticCard(MANEUVERS))).toEqual([]);
  });
});

const attack = (seed: number, blockers: readonly string[]) => {
  let b = scenario()
    .seed(seed)
    .seat(0)
    .library(...PLAINS)
    .battlefield(MANEUVERS, BEARS)
    .seat(1)
    .library(...PLAINS);
  if (blockers.length > 0) b = b.battlefield(...blockers);
  return b.at('precombatMain', { active: 0 }).build();
};

const resolveFlip = (g: ReturnType<typeof attack>) => {
  g.passAll();
  while (g.state.pending?.kind === 'chooseOption') g.act(0).chooseOption('Heads');
  g.passAll();
};

describe('one attacker, no blocker', () => {
  test('the unblocked creature deals double or none, by the flip', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = attack(seed, []);
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).declareAttackers([{ attacker: BEARS }]);
      resolveFlip(g);
      g.advanceTo('endOfCombat');
      const lost = 40 - (g.state.seats[1]?.life ?? 0);
      expect([0, 4]).toContain(lost);
      seen.add(lost);
      g.expect.invariants();
    }
    expect(seen.size).toBe(2);
  });
});

describe('one attacker, two blockers (CR 510.2: one time, two recipients)', () => {
  test('all of the damage is doubled or all of it prevented, never a part', () => {
    const totals = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = attack(seed, [GIANT, GIANT]);
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).declareAttackers([{ attacker: BEARS }]);
      resolveFlip(g);
      g.advanceTo('declareBlockers', { block: false });
      g.act(1).declareBlockers([
        { blocker: `${GIANT}[0]`, attacker: BEARS },
        { blocker: `${GIANT}[1]`, attacker: BEARS },
      ]);
      g.passAll();
      if (g.state.pending?.kind === 'assignDamage') {
        g.act(0).assignDamage([
          { from: BEARS, to: `${GIANT}[0]`, amount: 1 },
          { from: BEARS, to: `${GIANT}[1]`, amount: 1 },
        ]);
      }
      g.passAll();
      const marked = g.find({ name: GIANT }).reduce((n, o) => n + (o.damage ?? 0), 0);
      totals.add(marked);
      g.expect.invariants();
    }
    expect([...totals].sort()).toEqual([0, 4]);
  });
});
