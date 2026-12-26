// The threat score of each opponent (issue 624): the attack ranking's criteria count only when this attack can act on them, the biggest
// threat is attacked and removed first when no kill is on offer, and two-seat play is unchanged. Real engine states from the scenario DSL;
// the harm record and the initiative are set on the view where the test is about reading them.
import type { GameView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { rankOpponents } from '../src/attack-targets';
import { evaluate, strengthOf, threatsOf } from '../src/evaluate';
import { rankTargets } from '../src/heuristic-targets';
import { DEFAULT_WEIGHTS } from '../src/weights';

const SPIDER = 'Giant Spider';
const INFECT = 'SYNTHETIC Infect Bear';
const YARGLE = 'Yargle, Glutton of Urborg';
const ISAMARU = 'Isamaru, Hound of Konda';
const BIG = 'SYNTHETIC Vanilla 5/5';
const WALL = 'Wall of Stone';
const BEARS = 'Grizzly Bears';

/** Weights with every part of the threat score at 0, so the ranking's other criteria decide. */
const NO_THREAT = {
  ...DEFAULT_WEIGHTS,
  threat: {
    ...DEFAULT_WEIGHTS.threat,
    board: 0,
    lethalOnMe: 0,
    pressureOnMe: 0,
    pressureOthers: 0,
    leader: 0,
    harmDamage: 0,
    harmRemoved: 0,
    harmDiscarded: 0,
  },
};

type Builder = ReturnType<typeof scenario>;

function table(build: (b: Builder) => Builder, seats = 3): GameView {
  const g = build(scenario({ seats })).at('precombatMain', { active: 0 }).build();
  return g.view(0);
}

const mine = (view: GameView) => view.battlefield.filter((o) => o.controller === 0);
const named = (view: GameView, name: string) => mine(view).filter((o) => o.name === name);

describe('attack ranking: a criterion counts only when this attack can act on it', () => {
  test('poison ranks only when an attacker gives poison', () => {
    const view = table((b) =>
      b.seat(0).battlefield(SPIDER).battlefield(INFECT).seat(1).seat(2).poison(5),
    );
    expect(rankOpponents(view, named(view, SPIDER), NO_THREAT)).toEqual([1, 2]);
    expect(rankOpponents(view, named(view, INFECT), NO_THREAT)).toEqual([2, 1]);
  });

  test('commander damage ranks only as the damage the agent’s own commander dealt, when it attacks', () => {
    const view = table((b) =>
      b
        .seat(0)
        .battlefield(YARGLE, { commander: true })
        .battlefield(SPIDER)
        .seat(1)
        .commanderDamageTaken(ISAMARU, 12)
        .seat(2)
        .battlefield(ISAMARU, { commander: true, tapped: true })
        .commanderDamageTaken(YARGLE, 6),
    );
    // Seat 1 took more commander damage, but from seat 2's commander: no attack of the agent's adds to it.
    expect(rankOpponents(view, named(view, YARGLE), NO_THREAT)).toEqual([2, 1]);
    expect(rankOpponents(view, named(view, SPIDER), NO_THREAT)).toEqual([1, 2]);
  });

  test('the initiative ranks only when the attackers can get combat damage through to its holder', () => {
    const open = table((b) => b.seat(0).battlefield(SPIDER).seat(1).seat(2));
    expect(rankOpponents({ ...open, initiative: 2 }, mine(open), NO_THREAT)).toEqual([2, 1]);
    const walled = table((b) => b.seat(0).battlefield(SPIDER).seat(1).seat(2).battlefield(WALL));
    expect(rankOpponents({ ...walled, initiative: 2 }, mine(walled), NO_THREAT)).toEqual([1, 2]);
  });
});

describe('the biggest threat first', () => {
  test('with no kill on offer, the strong board is attacked rather than the player with the least life', () => {
    const view = table((b) =>
      b.seat(0).battlefield(SPIDER, SPIDER).seat(1).life(30).battlefield(BIG, BIG).seat(2).life(25),
    );
    expect(rankOpponents(view, mine(view))).toEqual([1, 2]);
  });

  test('the player who has hurt the agent is the bigger threat', () => {
    const view = table((b) => b.seat(0).battlefield(SPIDER).seat(1).seat(2));
    const hurt: GameView = { ...view, harm: { '0:2': { damage: 10, removed: 1, discarded: 1 } } };
    const t = threatsOf(hurt, 0);
    expect(t.get(2) ?? 0).toBeGreaterThan(t.get(1) ?? 0);
    expect(rankOpponents(hurt, mine(hurt))).toEqual([2, 1]);
  });

  test('a kill still comes first', () => {
    const view = table((b) => b.seat(0).battlefield(SPIDER, SPIDER).seat(1).life(3).seat(2));
    const hurt: GameView = { ...view, harm: { '0:2': { damage: 30, removed: 4, discarded: 2 } } };
    expect(rankOpponents(hurt, mine(hurt))[0]).toBe(1);
  });

  test('removal: of two equal creatures, the one of the bigger threat is worth more', () => {
    const view = table((b) => b.seat(0).seat(1).battlefield(BEARS).seat(2).battlefield(BEARS));
    const hurt: GameView = { ...view, harm: { '0:2': { damage: 10, removed: 2, discarded: 0 } } };
    const ctx = {
      kind: 'destroy' as const,
      damage: 0,
      spare: 10,
      spellId: undefined,
      givesBack: 0,
      weights: DEFAULT_WEIGHTS,
    };
    const bears = hurt.battlefield.filter((o) => o.name === BEARS);
    const ranked = rankTargets(hurt, bears, ctx);
    expect(ranked[0]?.object.controller).toBe(2);
    expect(ranked[0]?.value ?? 0).toBeGreaterThan(ranked[1]?.value ?? 0);
  });
});

describe('two seats are unchanged', () => {
  test('evaluate is own strength minus the opponent’s, whatever the harm record says', () => {
    const view = table((b) => b.seat(0).battlefield(SPIDER).seat(1).battlefield(BIG), 2);
    const hurt: GameView = { ...view, harm: { '0:1': { damage: 10, removed: 1, discarded: 1 } } };
    expect(evaluate(hurt, 0).score).toBeCloseTo(strengthOf(hurt, 0) - strengthOf(hurt, 1), 9);
    expect(evaluate(hurt, 0).score).toBeCloseTo(-evaluate(hurt, 1).score, 9);
    expect(rankOpponents(hurt, mine(hurt))).toEqual([1]);
  });

  test('with three seats and no share weighting, evaluate is the plain sum', () => {
    const view = table((b) => b.seat(0).battlefield(SPIDER).seat(1).battlefield(BIG).seat(2));
    const plain = { ...DEFAULT_WEIGHTS, threat: { ...DEFAULT_WEIGHTS.threat, boardShare: 0 } };
    const sum = strengthOf(view, 0) - strengthOf(view, 1) - strengthOf(view, 2);
    expect(evaluate(view, 0, plain).score).toBeCloseTo(sum, 9);
    // With it, the strong opponent's board counts more against the agent than the weak one's.
    expect(evaluate(view, 0).score).toBeLessThan(sum);
  });
});
