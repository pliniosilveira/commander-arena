// Two players killed in one combat (issue 624): with four seats, when the attackers split between two opponents kill both, every agent
// splits them rather than sending all of them at one. Real engine states from the scenario DSL.
import type { Action } from '@commander-arena/engine';
import { applyAction } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent } from '../src/index';
import { ctxFor } from './heuristic-helpers';

const FIVE = 'SYNTHETIC Vanilla 5/5';
const THREE = 'SYNTHETIC Vanilla 3/3';
const WALL = 'Wall of Stone'; // 0/8

function table(lifes: [number, number], wallAtSeat2 = false) {
  let b = scenario({ seats: 4 })
    .seat(0)
    .battlefield(FIVE)
    .battlefield(THREE, { count: 2 })
    .library('Island', { count: 4 })
    .seat(1)
    .life(lifes[0])
    .library('Island', { count: 4 })
    .seat(2)
    .life(lifes[1]);
  if (wallAtSeat2) b = b.battlefield(WALL);
  const g = b
    .library('Island', { count: 4 })
    .seat(3)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

const agents = {
  casual: () => new CasualAgent({ seed: 1 }),
  greedy: () => new GreedyAgent({ seed: 1 }),
  heuristic: () => new HeuristicAgent({ seed: 1 }),
};

async function attackOf(
  g: ReturnType<typeof table>,
  make: () => CasualAgent | GreedyAgent | HeuristicAgent,
) {
  const view = g.view(0);
  if (view.pending === null) throw new Error('no decision');
  const action: Action = await make().decide(view, view.pending, ctxFor(g));
  if (action.kind !== 'declareAttackers') throw new Error('not an attack');
  return action;
}

describe.each(Object.entries(agents))('%s agent', (_name, make) => {
  test('splits its attackers to kill both opponents (4 and 5 life; a 5/5 and two 3/3s)', async () => {
    const g = table([4, 5]);
    const action = await attackOf(g, make);
    const seats = new Set(
      action.attacks.map((a) => (a.target.kind === 'player' ? a.target.seat : -1)),
    );
    expect([...seats].sort()).toEqual([1, 2]);
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    g.choose(0, action);
    g.advanceTo('postcombatMain');
    expect(g.state.seats[1]?.hasLost).toBe(true);
    expect(g.state.seats[2]?.hasLost).toBe(true);
    expect(g.state.seats[3]?.hasLost).toBe(false);
  });

  test('with only one kill on offer, it does not split', async () => {
    // The wall stops a 5/5 or a 3/3 at seat 2, so what is left after killing seat 1 cannot kill seat 2 too.
    const g = table([4, 9], true);
    const action = await attackOf(g, make);
    const seats = action.attacks.map((a) => (a.target.kind === 'player' ? a.target.seat : -1));
    expect(seats).toContain(1);
    expect(seats).not.toContain(2);
  });
});
