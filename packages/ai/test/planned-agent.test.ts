// PlannedAgent (issue 624): following a plan made by a fake advisor, the replan triggers, the checker of soft
// triggers, the escalation rule, the fallbacks and the advisor status. Offline: no network, fixed plans.
import type { Action, ChosenTarget, DecisionKind, PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { DecideContext } from '../src/agent';
import { PlannedAgent } from '../src/planned-agent';
import {
  CTX,
  drive,
  FakeAdvisor,
  fixedAgent,
  plan,
  planned,
  StubExecutor,
  step,
} from './planned-helpers';

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V2 = 'SYNTHETIC Vanilla 2/2';
const V1 = 'SYNTHETIC Vanilla 1/1';

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

function legalTarget(g: ScenarioGame, seat: number, id: string): ChosenTarget {
  const d = pending(g, seat);
  if (d.kind !== 'targets') throw new Error(`expected targets, got ${d.kind}`);
  const t = d.specs[0]?.legal.find((x) => x.kind === 'object' && x.id === id);
  if (t === undefined) throw new Error(`${id} is not a legal target`);
  return t;
}

/** Seat 0 in its precombat main phase: Bears and Bolt in hand, a Forest, a Mountain and a 3/3; the opponent has a 2/2. */
function mainBoard(life = 20): ScenarioGame {
  return scenario()
    .seat(0)
    .hand(BEARS, BOLT)
    .battlefield('Forest', 'Mountain', V3)
    .library('Island', { count: 10 })
    .seat(1)
    .life(life)
    .battlefield(V2)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
}

/** Seat 0 holds Bears on the battlefield and passes its main phase; seat 1 then bolts the Bears. */
async function boltedBears(
  advisor: FakeAdvisor,
): Promise<{ g: ScenarioGame; agent: PlannedAgent }> {
  // Seat 0 holds a Bolt of its own and a Mountain: it has a real choice when the opponent's Bolt is on the stack.
  const g = scenario()
    .seat(0)
    .hand(BOLT)
    .battlefield(BEARS, 'Forest', 'Mountain')
    .library('Island', { count: 10 })
    .seat(1)
    .hand(BOLT)
    .battlefield('Mountain')
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
  const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
  g.choose(0, await agent.decide(g.view(0), pending(g, 0), CTX));
  const bolt = g.id({ name: BOLT, seat: 1 });
  g.choose(1, { kind: 'castSpell', object: bolt });
  g.choose(1, { kind: 'chooseTargets', targets: [legalTarget(g, 1, g.id(BEARS))] });
  g.choose(1, { kind: 'payAuto' });
  g.choose(1, { kind: 'pass' });
  return { g, agent };
}

describe('following a plan', () => {
  test('the main plan is asked at the first main phase and its cast and targets are taken', async () => {
    const g = mainBoard();
    const bolt = g.id(BOLT);
    const target = g.id(V2);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'cast', object: bolt, targets: [{ object: target, player: null }] }),
          ],
        }),
      ),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    const cast = await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(cast).toEqual({ kind: 'castSpell', object: bolt });
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['main', 'planner']]);
    expect(advisor.plans[0]?.summary.yourHand.map((o) => o.id)).toContain(bolt);
    g.choose(0, cast);
    const targets = await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(targets).toMatchObject({
      kind: 'chooseTargets',
      targets: [{ kind: 'object', id: target }],
    });
  });

  test('the attack step declares the planned attack, and the main phase passes to get there', async () => {
    const g = mainBoard();
    const attacker = g.id(V3);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [step({ action: 'attack', attacks: [{ attacker, player: 1, permanent: null }] })],
        }),
      ),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toEqual({ kind: 'pass' });
    g.choose(0, { kind: 'pass' });
    await drive(g, agent, (x) => x.deciding === 0 && pending(x, 0).kind === 'declareAttackers');
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toEqual({
      kind: 'declareAttackers',
      attacks: [{ attacker, target: { kind: 'player', seat: 1 } }],
    });
  });

  test('a defense plan blocks the biggest attacker with the planned blocker', async () => {
    // A Bolt and a Mountain: an instant-speed play, so the defensive plan is made (`defenseTier`).
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield(BEARS, 'Mountain')
      .library('Island', { count: 10 })
      .seat(1)
      .battlefield(V3, V1)
      .library('Island', { count: 10 })
      .at('beginningOfCombat', { active: 1 })
      .build();
    const bears = g.id(BEARS);
    const advisor = new FakeAdvisor([
      planned(plan({ blocks: [{ blocker: bears, attacker: 'biggest' }] })),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await drive(g, agent, (x) => x.deciding === 1 && pending(x, 1).kind === 'declareAttackers');
    expect(advisor.plans[0]?.reason).toBe('defense');
    const player0 = { kind: 'player', seat: 0 } as const;
    g.choose(1, {
      kind: 'declareAttackers',
      attacks: [
        { attacker: g.id(V3), target: player0 },
        { attacker: g.id(V1), target: player0 },
      ],
    });
    await drive(g, agent, (x) => x.deciding === 0 && pending(x, 0).kind === 'declareBlockers');
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toEqual({
      kind: 'declareBlockers',
      blocks: [{ blocker: bears, attacker: g.id(V3) }],
    });
  });

  test('a conditional response counters the opponent spell it names, with the spell as its target', async () => {
    const g = scenario()
      .seat(0)
      .hand('Counterspell')
      .battlefield('Island', 'Island')
      .library('Island', { count: 10 })
      .seat(1)
      .hand(BEARS)
      .battlefield('Forest', 'Forest')
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 1 })
      .build();
    const counter = g.id('Counterspell');
    const advisor = new FakeAdvisor([
      planned(
        plan({
          responses: [
            {
              when: 'opponentCastsSpell',
              about: null,
              textContains: null,
              action: 'cast',
              object: counter,
              ability: null,
              targets: [{ object: 'trigger', player: null }],
            },
          ],
        }),
      ),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    g.choose(1, { kind: 'castSpell', object: g.id(BEARS) });
    g.choose(1, { kind: 'payAuto' });
    g.choose(1, { kind: 'pass' });
    const spell = g.view(0).stack[0]?.id;
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toEqual({
      kind: 'castSpell',
      object: counter,
    });
    g.choose(0, { kind: 'castSpell', object: counter });
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toMatchObject({
      kind: 'chooseTargets',
      targets: [{ kind: 'object', id: spell }],
    });
  });

  test("a planned counter is held against a spell that can't be countered (CR 101.2)", async () => {
    const g = scenario()
      .seat(0)
      .hand('Counterspell')
      .battlefield('Island', 'Island')
      .library('Island', { count: 10 })
      .seat(1)
      .hand(BEARS)
      .battlefield('Forest', 'Forest', 'SYNTHETIC Rhythm of the Wild')
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 1 })
      .build();
    const counter = g.id('Counterspell');
    const advisor = new FakeAdvisor([
      planned(
        plan({
          responses: [
            {
              when: 'opponentCastsSpell',
              about: null,
              textContains: null,
              action: 'cast',
              object: counter,
              ability: null,
              targets: [{ object: 'trigger', player: null }],
            },
          ],
        }),
      ),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    g.choose(1, { kind: 'castSpell', object: g.id(BEARS) });
    g.choose(1, { kind: 'payAuto' });
    g.choose(1, { kind: 'pass' });
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toEqual({ kind: 'pass' });
  });

  test('decisions the plan does not cover go to the executor', async () => {
    const g = mainBoard();
    const executor = new StubExecutor();
    const advisor = new FakeAdvisor([
      planned(plan({ steps: [step({ action: 'cast', object: g.id(BEARS) })] })),
    ]);
    const agent = new PlannedAgent({ executor, advisor });
    g.choose(0, await agent.decide(g.view(0), pending(g, 0), CTX));
    // The payment of the Bears is the executor's.
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(executor.asked).toEqual(['payMana'] satisfies DecisionKind[]);
  });
});

describe('replan triggers', () => {
  test('a soft trigger asks the checker, and "holds" keeps the plan without a new one', async () => {
    const advisor = new FakeAdvisor(
      [planned(plan({ steps: [step({ action: 'holdMana' })] }))],
      [{ ok: true, holds: true, reason: 'Bears are expendable', model: 'fake-checker' }],
    );
    const { g, agent } = await boltedBears(advisor);
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.checks).toHaveLength(1);
    expect(advisor.checks[0]?.change).toContain(BOLT);
    expect(advisor.plans).toHaveLength(1);
    expect(agent.currentPlan?.rationale).toBe('test plan');
  });

  test('"update" from the checker calls the planner', async () => {
    const advisor = new FakeAdvisor(
      [planned(plan({ steps: [step({ action: 'holdMana' })] }))],
      [{ ok: true, holds: false, reason: 'the Bears are the plan', model: 'fake-checker' }],
    );
    const { g, agent } = await boltedBears(advisor);
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([
      ['main', 'planner'],
      ['replan', 'planner'],
    ]);
    expect(advisor.plans[1]?.trigger).toContain(BOLT);
  });

  test('an error in the checker falls back to replanning', async () => {
    const advisor = new FakeAdvisor(
      [planned(plan({ steps: [step({ action: 'holdMana' })] }))],
      [new Error('network down')],
    );
    const { g, agent } = await boltedBears(advisor);
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans).toHaveLength(2);
    expect(agent.drainNotes()).toContainEqual(
      expect.objectContaining({ kind: 'fallback', role: 'checker', failure: 'error' }),
    );
  });

  test('a hard trigger (the next step is not legal) skips the checker', async () => {
    const g = scenario()
      .seat(0)
      .hand('Forest', 'Mountain', BEARS)
      .library('Island', { count: 10 })
      .seat(1)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'playLand', object: g.id('Forest') }),
            step({ action: 'playLand', object: g.id('Mountain') }),
          ],
        }),
      ),
      planned(plan({ steps: [step({ action: 'holdMana' })] })),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    // One land drop a turn (CR 305.2): once the Forest is played, the Mountain cannot be.
    await drive(g, agent, () => advisor.plans.length === 2);
    expect(advisor.checks).toHaveLength(0);
    expect(advisor.plans[1]?.reason).toBe('replan');
    expect(advisor.plans[1]?.trigger).toContain('not legal');
  });
});

describe('escalation', () => {
  test('two plans in a row that fail validation send the next request to the escalation role', async () => {
    const g = mainBoard();
    const bad = planned({ rationale: 'x', steps: 'all of them' } as unknown as never);
    const advisor = new FakeAdvisor([bad, bad, planned(plan())]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans.map((r) => r.role)).toEqual(['planner', 'planner', 'escalation']);
    expect(advisor.plans[2]?.escalation).toContain('could not be used');
  });

  test('two plans whose first step matches no legal action escalate too', async () => {
    const g = mainBoard();
    // The 3/3 on the battlefield cannot be cast.
    const unmatched = planned(plan({ steps: [step({ action: 'cast', object: g.id(V3) })] }));
    const advisor = new FakeAdvisor([unmatched, unmatched, planned(plan())]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans.map((r) => r.role)).toEqual(['planner', 'planner', 'escalation']);
  });

  test('lethal on board sends the first request to the escalation role', async () => {
    const g = mainBoard(3);
    const advisor = new FakeAdvisor([planned(plan())]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.plans[0]?.role).toBe('escalation');
    expect(advisor.plans[0]?.escalation).toContain('lethal');
  });
});

describe('fallbacks and the status', () => {
  test('an error in the planner leaves the decision to the executor and goes offline', async () => {
    const g = mainBoard();
    const executor = new StubExecutor();
    const agent = new PlannedAgent({ executor, advisor: new FakeAdvisor([new Error('boom')]) });
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toEqual({ kind: 'pass' });
    expect(executor.asked).toEqual(['priority']);
    expect(agent.status).toEqual({ mode: 'offline', failure: 'error', detail: 'boom' });
  });

  for (const failure of ['timeout', 'refusal', 'unavailable'] as const) {
    test(`a ${failure} switches to offline with the reason`, async () => {
      const g = mainBoard();
      const advisor = new FakeAdvisor([{ ok: false, failure, message: 'no', model: null }]);
      const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
      await agent.decide(g.view(0), pending(g, 0), CTX);
      expect(agent.status).toMatchObject({ mode: 'offline', failure });
      expect(agent.drainNotes()).toContainEqual(
        expect.objectContaining({ kind: 'status', to: expect.objectContaining({ failure }) }),
      );
    });
  }

  test('the next successful plan switches back, after the backoff', async () => {
    const g = mainBoard();
    let now = 0;
    const ctx: DecideContext = { budgetMs: 5000, now: () => now };
    const advisor = new FakeAdvisor([
      { ok: false, failure: 'timeout', message: 'slow', model: null },
      planned(plan({ steps: [step({ action: 'holdMana' })] }), 'claude-sonnet-5-5'),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await agent.decide(g.view(0), pending(g, 0), ctx);
    expect(agent.status.mode).toBe('offline');
    g.choose(0, { kind: 'pass' });
    // The postcombat main phase is the next planning point; during the backoff no call goes out.
    await drive(g, agent, (x) => x.view(0).step === 'postcombatMain' && x.deciding === 0);
    expect(advisor.plans).toHaveLength(1);
    expect(agent.status.mode).toBe('offline');
    const g2 = mainBoard();
    now = 10_000;
    const fresh = new FakeAdvisor([
      { ok: false, failure: 'error', message: 'down', model: null },
      planned(plan(), 'claude-sonnet-5-5'),
    ]);
    const again = new PlannedAgent({ executor: new StubExecutor(), advisor: fresh });
    await again.decide(g2.view(0), pending(g2, 0), { budgetMs: 5000, now: () => 0 });
    g2.choose(0, { kind: 'pass' });
    await drive(g2, again, (x) => x.view(0).step === 'postcombatMain' && x.deciding === 0);
    await again.decide(g2.view(0), pending(g2, 0), { budgetMs: 5000, now: () => now });
    expect(again.status).toEqual({ mode: 'claude', role: 'planner', model: 'claude-sonnet-5-5' });
  });

  test('routine decisions of the executor do not flip the status', async () => {
    const g = mainBoard();
    const advisor = new FakeAdvisor([
      planned(plan({ steps: [step({ action: 'cast', object: g.id(BEARS) })] }), 'm'),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    g.choose(0, await agent.decide(g.view(0), pending(g, 0), CTX));
    expect(agent.status.mode).toBe('claude');
    await agent.decide(g.view(0), pending(g, 0), CTX); // the payment, the executor's
    expect(agent.status).toEqual({ mode: 'claude', role: 'planner', model: 'm' });
  });
});

describe('the shadow decision', () => {
  function castBolt(g: ScenarioGame) {
    return planned(
      plan({
        rationale: 'burn face',
        steps: [
          step({ action: 'cast', object: g.id(BOLT), targets: [{ object: null, player: 1 }] }),
        ],
      }),
    );
  }

  test('a disagreement is recorded with both actions, the step and the rationale', async () => {
    const g = mainBoard();
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      shadow: fixedAgent(() => ({ kind: 'pass' })),
      advisor: new FakeAdvisor([castBolt(g)]),
    });
    const action = await agent.decide(g.view(0), pending(g, 0), CTX);
    const [entry, ...rest] = agent.drainShadow();
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      turn: g.state.turn.number,
      step: 'precombatMain',
      decision: 'priority',
      claude: action,
      heuristic: { kind: 'pass' },
      planStep: { action: 'cast', object: g.id(BOLT) },
      rationale: 'burn face',
    });
    expect(agent.shadowCounts).toEqual({ agreements: 0, skipped: 0 });
  });

  test('an agreement is only counted', async () => {
    const g = mainBoard();
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      shadow: fixedAgent((): Action => ({ kind: 'castSpell', object: g.id(BOLT) })),
      advisor: new FakeAdvisor([castBolt(g)]),
    });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(agent.drainShadow()).toEqual([]);
    expect(agent.shadowCounts).toEqual({ agreements: 1, skipped: 0 });
  });

  test('the shadow call is skipped when it would push the decision over its budget', async () => {
    const g = mainBoard();
    let now = 0;
    const executor = new StubExecutor();
    const agent = new PlannedAgent({
      executor,
      shadow: fixedAgent(() => ({ kind: 'pass' })),
      // The advisor answers instantly, but the executor (as the clock shows) used most of the budget elsewhere.
      advisor: new FakeAdvisor([castBolt(g)]),
    });
    const ctx: DecideContext = {
      budgetMs: 5000,
      now: () => {
        now += 1500;
        return now;
      },
    };
    await agent.decide(g.view(0), pending(g, 0), ctx);
    expect(agent.shadowCounts.skipped).toBe(1);
  });

  test('says whether the last decision followed the plan, with its rationale', async () => {
    const g = mainBoard();
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      // It agrees with the plan, so no disagreement tells that the move was the plan's.
      shadow: fixedAgent((): Action => ({ kind: 'castSpell', object: g.id(BOLT) })),
      advisor: new FakeAdvisor([castBolt(g)]),
    });
    expect(agent.lastFollowed).toBeNull();
    g.choose(0, await agent.decide(g.view(0), pending(g, 0), CTX));
    expect(agent.lastFollowed).toEqual({ rationale: 'burn face' });
    // A decision the plan does not cover is the executor's.
    const plain = new PlannedAgent({ executor: new StubExecutor() });
    await plain.decide(g.view(0), pending(g, 0), CTX);
    expect(plain.lastFollowed).toBeNull();
  });

  test('the shadow agent never runs at decisions the executor answers', async () => {
    const g = mainBoard();
    let asked = 0;
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      shadow: fixedAgent(() => {
        asked += 1;
        return { kind: 'pass' };
      }),
      advisor: new FakeAdvisor([new Error('down')]),
    });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(asked).toBe(0);
  });
});
