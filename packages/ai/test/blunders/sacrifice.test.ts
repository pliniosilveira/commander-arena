// Blunder suite (issue 624), sacrifice outlets and burn abilities: the HeuristicAgent (seat 0) controls a
// sacrifice outlet. A creature an opponent's removal is about to take, or one that loses its fight, is given
// to the outlet first; a burn outlet that can finish the opponent is used again and again; and an outlet
// that only throws creatures away is left alone.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. Those are the known
// blunders later phases must fix: when one starts passing, vitest reports it, and it becomes a plain test.
// A case is never weakened to make it pass. Each case is a blunder in its own position, never a general
// rule: a move a strong player could defend there does not belong here. Its comment says in one line why.
import type { Action } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { BOMBARD_ENGINE, GRAVE_CALLER } from './cards';
import { blunderAgent, isActivation, playUntilPass } from './drive';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = { count: 10 } as const;

const sacrificed = (actions: readonly Action[]): string[] =>
  actions.flatMap((a) => (a.kind === 'choosePermanents' ? a.objects : []));

describe('a doomed creature is given to the sacrifice outlet', () => {
  test('in response to Murder on Grizzly Bears, the outlet eats the Bears first, not the 1/1', async () => {
    // Wrong to pass here: the Bears die anyway, and the outlet turns them into two 2/2 Zombies for free.
    const g = scenario()
      .define(GRAVE_CALLER)
      .seat(0)
      .battlefield(GRAVE_CALLER.name, BEARS, V1)
      .library('Island', LIBRARY)
      .seat(1)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .library('Island', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const bears = g.id(BEARS);
    g.act(1).cast('Murder').targets([bears]).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(actions[0]).toMatchObject({ kind: 'activate', object: g.id(GRAVE_CALLER.name) });
    expect(sacrificed(actions)[0]).toBe(bears);
  });

  test('Grizzly Bears blocked by a 3/3 go to the outlet first, before damage, not the 1/1', async () => {
    // Wrong to pass here: the Bears die in the fight without killing the 3/3, and the outlet makes two 2/2s of them.
    const g = scenario()
      .define(GRAVE_CALLER)
      .seat(0)
      .battlefield(GRAVE_CALLER.name, BEARS, V1)
      .library('Island', LIBRARY)
      .seat(1)
      .battlefield(V3)
      .library('Island', LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const bears = g.id(BEARS);
    g.playCombat({
      attack: [BEARS],
      block: [{ blocker: V3, attacker: BEARS }],
      until: 'declareBlockers',
    });
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(actions[0]).toMatchObject({ kind: 'activate', object: g.id(GRAVE_CALLER.name) });
    expect(sacrificed(actions)[0]).toBe(bears);
  });

  test('Grizzly Bears blocked by a 3/3 go to a "1 damage" outlet before damage, not the 1/1, opponent at 20', async () => {
    // Issue 782. Wrong to pass here: the Bears die in the fight anyway, and the outlet turns them into 1 damage for free.
    const g = scenario()
      .define(BOMBARD_ENGINE)
      .seat(0)
      .battlefield(BOMBARD_ENGINE.name, BEARS, V1)
      .library('Island', LIBRARY)
      .seat(1)
      .battlefield(V3)
      .library('Island', LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const bears = g.id(BEARS);
    g.playCombat({
      attack: [BEARS],
      block: [{ blocker: V3, attacker: BEARS }],
      until: 'declareBlockers',
    });
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(actions[0]).toMatchObject({ kind: 'activate', object: g.id(BOMBARD_ENGINE.name) });
    expect(sacrificed(actions)[0]).toBe(bears);
  });
});

describe('burn abilities count toward lethal', () => {
  test('opponent at 3, a "Sacrifice a creature: 1 damage" outlet and three 1/1s: three activations at the player win', async () => {
    // Wrong to pass here: three activations deal exactly the 3 damage the opponent has left.
    const g = scenario()
      .define(BOMBARD_ENGINE)
      .seat(0)
      .battlefield(BOMBARD_ENGINE.name, V1, V1, V1)
      .landsPlayed(1)
      .library('Island', LIBRARY)
      .seat(1)
      .life(3)
      .library('Island', LIBRARY)
      .at('postcombatMain', { active: 0 })
      .build();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 20);
    expect(actions.filter(isActivation)).toHaveLength(3);
    const aimed = actions.flatMap((a) => (a.kind === 'chooseTargets' ? a.targets : []));
    expect(aimed.every((t) => t.kind === 'player' && t.seat === 1)).toBe(true);
    expect(g.state.result).toMatchObject({ winner: 0 });
  });

  test('opponent at 5, the same outlet and five 1/1s: five activations at the player win', async () => {
    // Wrong to stop short here: five activations deal exactly the 5 damage left, and a creature kept back wins nothing.
    const g = scenario()
      .define(BOMBARD_ENGINE)
      .seat(0)
      .battlefield(BOMBARD_ENGINE.name, V1, V1, V1, V1, V1)
      .landsPlayed(1)
      .library('Island', LIBRARY)
      .seat(1)
      .life(5)
      .library('Island', LIBRARY)
      .at('postcombatMain', { active: 0 })
      .build();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 30);
    expect(actions.filter(isActivation)).toHaveLength(5);
    expect(g.state.result).toMatchObject({ winner: 0 });
  });

  test('at the opposing end step, opponent at 2: the outlet and two 1/1s finish them', async () => {
    // Wrong to pass here: two activations deal the last 2 damage before the opponent untaps.
    const g = scenario()
      .define(BOMBARD_ENGINE)
      .seat(0)
      .battlefield(BOMBARD_ENGINE.name, V1, V1)
      .library('Island', LIBRARY)
      .seat(1)
      .life(2)
      .battlefield(V3)
      .library('Island', LIBRARY)
      .at('end', { active: 1 })
      .build();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 20);
    expect(actions.filter(isActivation)).toHaveLength(2);
    expect(g.state.result).toMatchObject({ winner: 0 });
  });

  test('opponent at 20, no threat: the burn outlet does not throw away three Grizzly Bears', async () => {
    // Wrong here: 3 damage of 20 is no win, and each activation costs a 2/2 that attacks next turn.
    const g = scenario()
      .define(BOMBARD_ENGINE)
      .seat(0)
      .battlefield(BOMBARD_ENGINE.name, BEARS, BEARS, BEARS)
      .landsPlayed(1)
      .library('Island', LIBRARY)
      .seat(1)
      .library('Island', LIBRARY)
      .at('postcombatMain', { active: 0 })
      .build();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 20);
    expect(actions.filter(isActivation)).toEqual([]);
  });
});
