// Graft (CR 702.58a): the agents answer the "you may move a +1/+1 counter" question legally. The CasualAgent moves the counter onto a creature of its own and keeps it when an opponent's
// creature entered. On real engine states built with the scenario DSL and a SYNTHETIC card.
import type { Action } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, GreedyAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const FROG = 'SYNTHETIC Graft Frog';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 6 }, () => 'Forest');

/** Seat 0 holds the Frog (with counters); `caster` casts the Bears; the question is pending for seat 0. */
function entered(caster: 0 | 1): ScenarioGame {
  const b = scenario()
    .seat(0)
    .library(...LIBRARY)
    .battlefield(FROG, { counters: { '+1/+1': 3 } })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: caster });
  const g = b.seat(caster).hand(BEARS).battlefield('Forest', 'Forest').build();
  g.act(caster).cast({ name: BEARS, zone: 'hand', nth: 0 }, { pay: true });
  g.passAll();
  g.expect.pending('confirmOptional', 0);
  return g;
}

async function decide(g: ScenarioGame, agent: Agent): Promise<Action> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('no decision');
  return agent.decide(view, view.pending, CTX);
}

const agents: readonly [string, () => Agent][] = [
  ['casual', () => new CasualAgent({ seed: 3 })],
  ['greedy', () => new GreedyAgent({ seed: 3 })],
  ['heuristic', () => new HeuristicAgent({ seed: 3 })],
];

describe('the Graft question', () => {
  test('the casual agent moves the counter onto its own new creature', async () => {
    expect(await decide(entered(0), new CasualAgent({ seed: 3 }))).toEqual({
      kind: 'acceptOptional',
    });
  });

  test('the casual agent keeps the counter when an opponent’s creature entered', async () => {
    expect(await decide(entered(1), new CasualAgent({ seed: 3 }))).toEqual({
      kind: 'declineOptional',
    });
  });

  test.each(agents)('%s answers with a legal action', async (_name, make) => {
    for (const caster of [0, 1] as const) {
      const g = entered(caster);
      const action = await decide(g, make());
      expect(() => g.choose(0, action)).not.toThrow();
    }
  });
});
