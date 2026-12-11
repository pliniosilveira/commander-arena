// "You may have ~ enter tapped. If you do, you get two rad counters" (CR 614.1d, 122.1i) asked of CasualAgent and RandomLegalAgent on a real engine state: CasualAgent keeps the
// land untapped (rad counters mill and cost life), and every answer of either agent is one the engine lists and accepts.
import { type Action, applyAction, getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const LAND = 'SYNTHETIC Rad Land';

function asked(): ScenarioGame {
  const g = scenario().seat(0).hand(LAND).seat(1).build();
  g.act(0).playLand(LAND);
  g.expect.pending('confirmOptional', 0);
  return g;
}

async function answer(
  g: ScenarioGame,
  agent: CasualAgent | RandomLegalAgent = new CasualAgent({ seed: 1 }),
): Promise<Action> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, CTX);
}

describe('the land that may enter tapped for rad counters', () => {
  test('CasualAgent declines: the land enters untapped and it gets no counters', async () => {
    const g = asked();
    const a = await answer(g);
    expect(a).toEqual({ kind: 'declineOptional' });
    const done = applyAction(g.state, 0, a);
    expect(done.ok).toBe(true);
  });

  test('RandomLegalAgent answers with an action the engine lists', async () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const g = asked();
      const a = await answer(g, new RandomLegalAgent({ seed }));
      expect(getLegalActions(g.state, 0).some((x) => JSON.stringify(x) === JSON.stringify(a))).toBe(
        true,
      );
      expect(applyAction(g.state, 0, a).ok).toBe(true);
    }
  });
});
