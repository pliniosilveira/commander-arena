// An escalated plan that times out, fails or is refused is asked once of the planner before the executor takes
// over (the owner's three-player game: two Opus turn plans hit the 30 s limit and the seat went offline).
import type { PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { PlanReply } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { CTX, FakeAdvisor, plan, planned, StubExecutor } from './planned-helpers';

const V5 = 'SYNTHETIC Vanilla 5/5';

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

/** Seat 0's 5/5 can kill seat 1 at 5 life with no blocker: the turn plan goes to the escalation role. */
function lethalTurn(): ScenarioGame {
  return scenario()
    .seat(0)
    .battlefield(V5)
    .library('Island', { count: 10 })
    .seat(1)
    .life(5)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
}

const failed = (failure: 'timeout' | 'error' | 'refusal'): PlanReply => ({
  ok: false,
  failure,
  message: 'no plan',
  model: 'claude-opus-5-5',
});

describe('the planner after a failed escalation', () => {
  for (const failure of ['timeout', 'error', 'refusal'] as const) {
    test(`an Opus ${failure} is followed by one planner call, and its plan keeps the seat on Claude`, async () => {
      const g = lethalTurn();
      const advisor = new FakeAdvisor([
        failed(failure),
        planned(plan({ rationale: 'swing' }), 'claude-sonnet-5-5'),
      ]);
      const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
      await agent.decide(g.view(0), pending(g, 0), CTX);
      expect(advisor.plans.map((r) => r.role)).toEqual(['escalation', 'planner']);
      expect(agent.currentPlan?.rationale).toBe('swing');
      expect(agent.status).toEqual({ mode: 'claude', role: 'planner', model: 'claude-sonnet-5-5' });
      const notes = agent.drainNotes();
      // Both calls are in the call log; no switch to offline.
      expect(
        notes.filter((n) => n.kind === 'call').map((n) => n.kind === 'call' && n.call.role),
      ).toEqual(['escalation', 'planner']);
      expect(notes.some((n) => n.kind === 'status' && n.to.mode === 'offline')).toBe(false);
    });
  }

  test('when the planner fails too, the seat goes offline and the executor decides', async () => {
    const g = lethalTurn();
    const advisor = new FakeAdvisor([
      failed('timeout'),
      { ...failed('timeout'), model: 'claude-sonnet-5-5' },
    ]);
    const executor = new StubExecutor();
    const agent = new PlannedAgent({ executor, advisor });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans.map((r) => r.role)).toEqual(['escalation', 'planner']);
    expect(agent.status).toMatchObject({ mode: 'offline', failure: 'timeout' });
    expect(executor.asked).toEqual(['priority']);
  });

  test('an invalid escalated plan is not retried with the planner (the failure rule handles it)', async () => {
    const g = lethalTurn();
    const advisor = new FakeAdvisor([planned({ nonsense: true } as never), planned(plan())]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans[1]?.role).toBe('escalation');
  });
});
