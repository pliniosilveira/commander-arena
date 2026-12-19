// Blunder suite (issue 1070), which creature goes to the outlet: the HeuristicAgent (seat 0) has a creature that loses its
// fight and an outlet that costs mana. It once always gave the doomed creature, even beside one that is worth more dead.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import type { Action } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic } from '../heuristic-helpers';
import { TITHE_ALTAR, WILLING_MARTYR } from './cards';
import { blunderAgent, playUntilPass } from './drive';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = { count: 10 } as const;

const sacrificed = (actions: readonly Action[]): string[] =>
  actions.flatMap((a) => (a.kind === 'choosePermanents' ? a.objects : []));

/** Grizzly Bears attacked and a 3/3 blocked them; `other` stayed home, and `lands` pay for the outlet. */
function blockedBears(other: string, lands: number): ScenarioGame {
  const g = scenario()
    .define(TITHE_ALTAR)
    .define(WILLING_MARTYR)
    .seat(0)
    .battlefield(TITHE_ALTAR.name, BEARS, other)
    .battlefield('Island', { count: lands })
    .library('Island', LIBRARY)
    .seat(1)
    .battlefield(V3)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
  g.playCombat({
    attack: [BEARS],
    block: [{ blocker: V3, attacker: BEARS }],
    until: 'declareBlockers',
  });
  return g;
}

describe('the outlet takes the creature whose death gives the most', () => {
  test('mana for one use: the 1/1 that leaves a card and a 4/3, not the Bears that die anyway', async () => {
    // Wrong to give the Bears: they buy 5 life, the Martyr buys 5 life, a card and a 4/3 for a 1/1.
    const g = blockedBears(WILLING_MARTYR.name, 2);
    const martyr = g.id(WILLING_MARTYR.name);
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(sacrificed(actions)).toEqual([martyr]);
  });

  test('a plain 1/1 is kept: the Bears that die anyway go', async () => {
    // The exception: nothing pays back here, so any creature but the doomed one is a creature thrown away.
    const g = blockedBears(V1, 2);
    const bears = g.id(BEARS);
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(sacrificed(actions).slice(0, 1)).toEqual([bears]);
  });

  test('mana for two uses: what the first one gives resolves before the second', async () => {
    // Wrong to use the outlet again at once: the 4/3 is not there yet to be weighed, and the fight is not lost before damage.
    const g = blockedBears(WILLING_MARTYR.name, 4);
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 12);
    const kinds = actions.map((a) => a.kind);
    const first = kinds.indexOf('activate');
    const second = kinds.indexOf('activate', first + 1);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(second).toBeGreaterThan(first);
    expect(kinds.slice(first, second)).toContain('pass');
  });

  test('weighing the creatures leaves the random numbers of the agent alone', async () => {
    // A check that ends in the old answer must not change the samples of the rest of the game.
    const g = blockedBears(V1, 2);
    const agent = blunderAgent();
    while (g.state.pending?.kind !== 'choosePermanent') g.choose(await askHeuristic(g, agent));
    const before = agent['rng'];
    await askHeuristic(g, agent);
    expect(agent['rng']).toEqual(before);
  });
});
