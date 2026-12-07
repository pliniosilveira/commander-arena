// The scheduled post-combat plan (issue 773: in the owner's game against Claude every post-combat plan said
// "everything is tapped, nothing to do" and together they cost a quarter of the game): skipped when the seat has
// nothing to play, asked when it has a land drop, a spell or an ability it can pay for. Offline, fake advisors,
// the scenario DSL.
import type { PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { PlanNote } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { FETCH_LAND } from './blunders/cards';
import { CTX, FakeAdvisor, plan, planned, StubExecutor } from './planned-helpers';

const BEARS = 'Grizzly Bears';

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

const triggers = (notes: readonly PlanNote[]) =>
  notes.flatMap((n) => (n.kind === 'trigger' ? [n.trigger] : []));

/** Seat 0's second main phase, with `hand` and `lands`. */
function board(hand: string[], lands: string[], fetch = false): ScenarioGame {
  let b = fetch ? scenario().define(FETCH_LAND).seat(0) : scenario().seat(0);
  if (fetch) b = b.battlefield(FETCH_LAND.name);
  if (hand.length > 0) b = b.hand(...hand);
  if (lands.length > 0) b = b.battlefield(...lands);
  return b
    .library('Island', { count: 10 })
    .seat(1)
    .library('Island', { count: 10 })
    .at('postcombatMain', { active: 0 })
    .build();
}

async function decide(g: ScenarioGame) {
  const advisor = new FakeAdvisor([planned(plan())]);
  const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
  await agent.decide(g.view(0), pending(g, 0), CTX);
  return { advisor, agent };
}

describe('the scheduled post-combat plan', () => {
  test('with nothing to play: no call, and the skip in the record', async () => {
    const { advisor, agent } = await decide(board([], ['Forest', 'Forest']));
    expect(advisor.plans).toHaveLength(0);
    expect(agent.currentPlan).toBeNull();
    expect(triggers(agent.drainNotes())).toContainEqual(
      expect.objectContaining({
        rule: 'postcombat-plan',
        outcome: 'skipped',
        reason: 'nothing to play: post-combat plan skipped',
      }),
    );
  });

  test('a spell the seat cannot pay for does not count', async () => {
    const { advisor } = await decide(board([BEARS], []));
    expect(advisor.plans).toHaveLength(0);
  });

  test('with a spell the seat can pay for: the planner is asked', async () => {
    const { advisor } = await decide(board([BEARS], ['Forest', 'Forest']));
    expect(advisor.plans.map((r) => r.reason)).toEqual(['postCombat']);
  });

  test('with a land drop left: the planner is asked', async () => {
    const { advisor } = await decide(board(['Forest'], []));
    expect(advisor.plans.map((r) => r.reason)).toEqual(['postCombat']);
  });

  test('with only a free activated ability left (a fetch land): the checker’s model, not the planner', async () => {
    const { advisor } = await decide(board([], [], true));
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['postCombat', 'checker']]);
  });

  test('with a land drop and an ability left: the planner', async () => {
    const { advisor } = await decide(board(['Forest'], [], true));
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['postCombat', 'planner']]);
  });
});
