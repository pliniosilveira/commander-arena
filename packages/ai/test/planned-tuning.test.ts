// The tuning of the Claude opponent after the owner's first real game (issue 747): the call log, card names in
// disagreements, attacks compared as sets, no check when nothing can be answered, one check for a batch of
// triggers, and the separate caps of plans and checks with the `limit` status. Offline, fake advisors.
import type { Action, ChosenTarget, PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { sameAction } from '../src/plan-names';
import type { PlanNote } from '../src/plan-types';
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
const USAGE = { input: 1200, output: 300, cacheRead: 2000, cacheWrite: 0 };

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

const calls = (notes: readonly PlanNote[]) =>
  notes.flatMap((n) => (n.kind === 'call' ? [n.call] : []));
const triggers = (notes: readonly PlanNote[]) =>
  notes.flatMap((n) => (n.kind === 'trigger' ? [n.trigger] : []));

/** Seat 0 (with its own Bolt and a Mountain) holds its main phase; seat 1 bolts the Bears. */
async function boltedBears(advisor: FakeAdvisor, caps?: { plans: number; checks: number }) {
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
  const agent = new PlannedAgent({
    executor: new StubExecutor(),
    advisor,
    ...(caps === undefined ? {} : { caps }),
  });
  g.choose(0, await agent.decide(g.view(0), pending(g, 0), CTX));
  g.choose(1, { kind: 'castSpell', object: g.id({ name: BOLT, seat: 1 }) });
  g.choose(1, { kind: 'chooseTargets', targets: [legalTarget(g, 1, g.id(BEARS))] });
  g.choose(1, { kind: 'payAuto' });
  g.choose(1, { kind: 'pass' });
  return { g, agent };
}

describe('the call log', () => {
  test('a plan, a check and a replan each leave an entry with model, verdict, latency, tokens and outcome', async () => {
    let now = 0;
    const ctx = {
      budgetMs: 5000,
      now: () => {
        now += 100;
        return now;
      },
    };
    const advisor = new FakeAdvisor(
      [
        {
          ok: true,
          plan: plan({ steps: [step({ action: 'holdMana' })] }),
          model: 'm-plan',
          usage: USAGE,
        },
        { ok: true, plan: plan(), model: 'm-plan', usage: USAGE },
      ],
      [{ ok: true, holds: false, reason: 'the Bears matter', model: 'm-check', usage: USAGE }],
    );
    const { g, agent } = await boltedBears(advisor);
    await agent.decide(g.view(0), pending(g, 0), ctx);
    const log = calls(agent.drainNotes());
    expect(log.map((c) => [c.kind, c.role, c.model, c.outcome])).toEqual([
      ['plan', 'planner', 'm-plan', 'ok'],
      ['check', 'checker', 'm-check', 'ok'],
      ['replan', 'planner', 'm-plan', 'ok'],
    ]);
    expect(log[1]).toMatchObject({
      verdict: 'update',
      verdictReason: 'the Bears matter',
      usage: USAGE,
    });
    expect(log[1]?.trigger).toContain(BOLT);
    expect(log[2]?.latencyMs).toBe(100);
  });

  test('a failed call is logged with its failure', async () => {
    // A land drop to make: a main-phase plan is asked (with nothing to play it is skipped, `mainTier`).
    const g = scenario()
      .seat(0)
      .hand('Mountain')
      .battlefield('Forest')
      .library('Island', { count: 10 })
      .seat(1)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    const advisor = new FakeAdvisor([{ ok: false, failure: 'refusal', message: 'no', model: 'm' }]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(calls(agent.drainNotes())).toMatchObject([
      { kind: 'plan', outcome: 'refusal', usage: null },
    ]);
  });
});

describe('disagreements and agreements', () => {
  test('a disagreement carries the card names of both actions and of the plan step', async () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .library('Island', { count: 10 })
      .seat(1)
      .battlefield(V2)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    const bolt = g.id(BOLT);
    const target = g.id(V2);
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      shadow: fixedAgent(() => ({ kind: 'pass' })),
      advisor: new FakeAdvisor([
        planned(
          plan({
            steps: [
              step({ action: 'cast', object: bolt, targets: [{ object: target, player: null }] }),
            ],
          }),
        ),
      ]),
    });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(agent.drainShadow()[0]?.names).toEqual({ [bolt]: BOLT, [target]: V2 });
  });

  test('attacks declared in another order are the same play', async () => {
    const p0 = { kind: 'player', seat: 0 } as const;
    const a: Action = {
      kind: 'declareAttackers',
      attacks: [
        { attacker: 'o1', target: p0 },
        { attacker: 'o2', target: p0 },
      ],
    };
    const b: Action = {
      kind: 'declareAttackers',
      attacks: [...(a.kind === 'declareAttackers' ? a.attacks : [])].reverse(),
    };
    expect(sameAction(a, b)).toBe(true);
    const blocks: Action = {
      kind: 'declareBlockers',
      blocks: [
        { blocker: 'o3', attacker: 'o1' },
        { blocker: 'o4', attacker: 'o2' },
      ],
    };
    const reversed: Action = {
      kind: 'declareBlockers',
      blocks: [...(blocks.kind === 'declareBlockers' ? blocks.blocks : [])].reverse(),
    };
    expect(sameAction(blocks, reversed)).toBe(true);
    // A different target is a different play.
    const other: Action = {
      kind: 'declareAttackers',
      attacks: [
        { attacker: 'o1', target: p0 },
        { attacker: 'o2', target: { kind: 'player', seat: 2 } },
      ],
    };
    expect(sameAction(a, other)).toBe(false);
  });

  test('the shadow agent attacking with the same creatures in another order agrees', async () => {
    const g = scenario()
      .seat(0)
      .battlefield(V3, V2)
      .library('Island', { count: 10 })
      .seat(1)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    const [x, y] = [g.id(V3), g.id(V2)];
    const p1 = { kind: 'player', seat: 1 } as const;
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      // The shadow passes the main phase as the plan does, then declares the same attack in the other order.
      shadow: fixedAgent((d) =>
        d.kind === 'declareAttackers'
          ? {
              kind: 'declareAttackers',
              attacks: [
                { attacker: y, target: p1 },
                { attacker: x, target: p1 },
              ],
            }
          : { kind: 'pass' },
      ),
      advisor: new FakeAdvisor([
        planned(
          plan({
            steps: [
              step({
                action: 'attack',
                attacks: [
                  { attacker: x, player: 1, permanent: null },
                  { attacker: y, player: 1, permanent: null },
                ],
              }),
            ],
          }),
        ),
      ]),
    });
    await drive(
      g,
      agent,
      (z) => z.view(0).step === 'declareBlockers' || z.view(0).step === 'combatDamage',
    );
    expect(agent.drainShadow()).toEqual([]);
    expect(agent.shadowCounts.agreements).toBe(2);
  });
});

describe('when a check is worth it', () => {
  test("in the opponent's turn, no check goes out when the seat has no response it could make", async () => {
    // Seat 0 has a Counterspell and blue mana in its pool: it can counter the Bolt, so the defense plan is made;
    // once the Bolt has resolved there is no spell to counter, so the Bears' death has nothing to answer.
    const g = scenario()
      .seat(0)
      .hand('Counterspell')
      .pool('UU')
      .battlefield(BEARS, 'Forest')
      .library('Island', { count: 10 })
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 1 })
      .build();
    const advisor = new FakeAdvisor([planned(plan({ steps: [] }))]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    g.choose(1, { kind: 'castSpell', object: g.id({ name: BOLT, seat: 1 }) });
    g.choose(1, { kind: 'chooseTargets', targets: [legalTarget(g, 1, g.id(BEARS))] });
    g.choose(1, { kind: 'payAuto' });
    g.choose(1, { kind: 'pass' });
    // The defense plan is asked first; the Bolt then fires a soft trigger at the next decisions of the seat.
    await agent.decide(g.view(0), pending(g, 0), CTX);
    g.choose(0, { kind: 'pass' });
    await drive(g, agent, (x) => x.view(0).step === 'end' || x.state.turn.number > 3);
    expect(advisor.checks).toHaveLength(0);
    const fates = triggers(agent.drainNotes());
    expect(fates.filter((t) => t.outcome === 'checked')).toEqual([]);
    expect(fates).toContainEqual(
      expect.objectContaining({
        rule: 'creature-died',
        outcome: 'skipped',
        reason: 'no response available',
      }),
    );
  });

  test('two creatures dying in one combat damage step make one check after the damage', async () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield(BEARS, BEARS, 'Mountain')
      .library('Island', { count: 10 })
      .seat(1)
      .battlefield(V3, V3)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    const bears = g.find({ name: BEARS }).map((o) => o.id);
    const advisor = new FakeAdvisor(
      [
        planned(
          plan({
            steps: [
              step({
                action: 'attack',
                attacks: bears.map((attacker) => ({ attacker, player: 1, permanent: null })),
              }),
            ],
          }),
        ),
      ],
      [{ ok: true, holds: true, reason: 'fine', model: 'm' }],
    );
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await drive(g, agent, (x) => x.deciding === 1 && pending(x, 1).kind === 'declareBlockers');
    const blockers = g.find({ name: V3 }).map((o) => o.id);
    g.choose(1, {
      kind: 'declareBlockers',
      blocks: bears.map((attacker, i) => ({ blocker: blockers[i] ?? attacker, attacker })),
    });
    await drive(g, agent, (x) => x.view(0).step === 'postcombatMain');
    expect(advisor.checks).toHaveLength(1);
    const change = advisor.checks[0]?.change ?? '';
    for (const id of bears) expect(change).toContain(id);
    const checked = triggers(agent.drainNotes()).filter((t) => t.outcome === 'checked');
    expect(checked).toHaveLength(2);
    expect(checked[0]?.reason).toBe('one check for 2 triggers');
  });
});

describe("the opponent's end step", () => {
  /** Seat 1 bolts seat 0's Bears in its own end step, after seat 0's defense plan; seat 0 has a Bolt when `instant`. */
  async function endStepBolt(instant: boolean) {
    let b = scenario().seat(0);
    if (instant) b = b.hand(BOLT);
    const g = b
      .battlefield(BEARS, 'Mountain')
      .library('Island', { count: 10 })
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library('Island', { count: 10 })
      .at('end', { active: 1 })
      .build();
    const advisor = new FakeAdvisor([planned(plan({ blocks: [] }))]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    g.choose(1, { kind: 'castSpell', object: g.id({ name: BOLT, seat: 1 }) });
    g.choose(1, { kind: 'chooseTargets', targets: [legalTarget(g, 1, g.id(BEARS))] });
    g.choose(1, { kind: 'payAuto' });
    g.choose(1, { kind: 'pass' });
    return { g, agent, advisor };
  }

  test('with no instant-speed play, a trigger makes no call and the turn plan follows at the main phase', async () => {
    const { g, agent, advisor } = await endStepBolt(false);
    await drive(
      g,
      agent,
      (x) => x.view(0).activeSeat === 0 && x.view(0).step === 'precombatMain' && x.deciding === 0,
    );
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.checks).toHaveLength(0);
    // No instant-speed play: the defensive plan is skipped too, and the turn plan follows.
    expect(advisor.plans.map((r) => r.reason)).toEqual(['main']);
    const notes = agent.drainNotes();
    expect(triggers(notes)).toContainEqual(
      expect.objectContaining({ rule: 'defense-plan', outcome: 'skipped' }),
    );
    // Why each call went out, in the call log.
    expect(calls(notes).map((c) => c.reason)).toEqual(['scheduled turn plan']);
  });

  test('with an instant it could cast, the checker is asked', async () => {
    const { g, agent, advisor } = await endStepBolt(true);
    // The defense plan is made with the Bolt on the stack; the Bears' death then fires at the next decision.
    await drive(g, agent, () => advisor.checks.length > 0 || g.view(0).activeSeat === 0);
    expect(advisor.checks).toHaveLength(1);
    expect(advisor.checks[0]?.change).toContain("end of the opponent's turn");
    expect(calls(agent.drainNotes()).at(-1)?.reason).toBe('check: creature-died');
  });
});

describe('the caps', () => {
  test('checks do not use up the plans, and a reached cap keeps the plan and shows the limit, not offline', async () => {
    const advisor = new FakeAdvisor(
      [planned(plan({ rationale: 'hold', steps: [step({ action: 'holdMana' })] }), 'm-plan')],
      [{ ok: true, holds: false, reason: 'update', model: 'm-check' }],
    );
    // One plan a turn: the main plan uses it; the check still goes out; the replan meets the cap.
    const { g, agent } = await boltedBears(advisor, { plans: 1, checks: 5 });
    await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(advisor.checks).toHaveLength(1);
    expect(advisor.plans).toHaveLength(1);
    expect(agent.currentPlan?.rationale).toBe('hold');
    expect(agent.status).toEqual({ mode: 'limit', kind: 'plan', model: 'm-plan' });
  });
});
