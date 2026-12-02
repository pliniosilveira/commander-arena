// The scheduled defensive plan at the start of another seat's turn (the owner's game with two Claude opponents:
// Sonnet called only to say "all my lands are tapped"): skipped with no instant-speed play, written by the cheap
// model for one simple play, by the planner otherwise. Offline, fake advisors, the scenario DSL.
import type { PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { PlanNote } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { CTX, drive, FakeAdvisor, plan, planned, StubExecutor } from './planned-helpers';

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const V3 = 'SYNTHETIC Vanilla 3/3';

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

const triggers = (notes: readonly PlanNote[]) =>
  notes.flatMap((n) => (n.kind === 'trigger' ? [n.trigger] : []));

/** Seat 1's turn begins its combat; seat 0 has `hand` and `lands`, seat 1 a 3/3 (and the life given to seat 0). */
function board(hand: string[], lands: string[], life = 40, theirs: string[] = [V3]): ScenarioGame {
  let b = scenario().seat(0).life(life);
  if (hand.length > 0) b = b.hand(...hand);
  return b
    .battlefield(BEARS, ...lands)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(...theirs)
    .library('Island', { count: 10 })
    .at('beginningOfCombat', { active: 1 })
    .build();
}

async function firstPriority(g: ScenarioGame, advisor: FakeAdvisor, executor = new StubExecutor()) {
  const agent = new PlannedAgent({ executor, advisor });
  g.choose(1, { kind: 'pass' });
  await agent.decide(g.view(0), pending(g, 0), CTX);
  return agent;
}

describe('the scheduled defensive plan', () => {
  test('with no instant-speed play: no call, the skip in the record, and the HeuristicAgent blocks', async () => {
    const g = board([], ['Forest']);
    const advisor = new FakeAdvisor([planned(plan())]);
    const executor = new StubExecutor();
    const agent = new PlannedAgent({ executor, advisor });
    await drive(g, agent, (x) => x.deciding === 1 && pending(x, 1).kind === 'declareAttackers');
    g.choose(1, {
      kind: 'declareAttackers',
      attacks: [{ attacker: g.id(V3), target: { kind: 'player', seat: 0 } }],
    });
    await drive(g, agent, (x) => x.deciding === 0 && pending(x, 0).kind === 'declareBlockers');
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans).toHaveLength(0);
    expect(executor.asked).toContain('declareBlockers');
    expect(triggers(agent.drainNotes())).toContainEqual(
      expect.objectContaining({
        rule: 'defense-plan',
        outcome: 'skipped',
        reason: 'no instant-speed play: defensive plan skipped',
      }),
    );
  });

  test('with one simple play and no lethal threat: the checker’s model writes the plan', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    await firstPriority(board([BOLT], ['Mountain']), advisor);
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['defense', 'checker']]);
  });

  test('with several plays: the planner', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    await firstPriority(board([BOLT, BOLT], ['Mountain', 'Mountain']), advisor);
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['defense', 'planner']]);
  });

  test('with one play but a lethal threat against the seat: the planner', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    // Two 3/3s against seat 0 at 3 life and one blocker: one gets through (`facesLethal`); the escalation rule sees
    // the same lethal and asks the strongest model.
    await firstPriority(board([BOLT], ['Mountain'], 3, [V3, V3]), advisor);
    expect(advisor.plans[0]?.role).not.toBe('checker');
  });

  test('a play the seat cannot pay for does not count', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    // A Bolt with only a Forest: no play, no call.
    const agent = await firstPriority(board([BOLT], ['Forest']), advisor);
    expect(advisor.plans).toHaveLength(0);
    expect(agent.currentPlan).toBeNull();
  });
});
