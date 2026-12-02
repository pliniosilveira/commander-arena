// The checker's "adjust" (issue 747): a small patch to the plan in force, applied and followed when it checks; the
// planner asked when it is refused or when the checker says "update". No fixed count of adjusts: the checker sees
// the planner's plan and the adjusts since, and weighs the drift itself. Offline, fake advisors, the scenario DSL.
import type { Action, PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { applyPatch, parsePatch } from '../src/plan-patch';
import type { CheckReply, CheckRequest } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { CTX, drive, FakeAdvisor, plan, planned, StubExecutor, step } from './planned-helpers';

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V2 = 'SYNTHETIC Vanilla 2/2';

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

/** The id of the battlefield object named `name`, read from the checker's request (as the model would). */
function idIn(request: CheckRequest, name: string): string {
  const o = request.summary.battlefield.find((x) => x.name === name);
  if (o === undefined) throw new Error(`${name} is not on the battlefield`);
  return o.id;
}

type Answer = (request: CheckRequest) => CheckReply;

/** An adjust that moves the Bears' block to the creature named `to`. */
const reblockTo =
  (to: string, drift = 'small'): Answer =>
  (r) => ({
    ok: true,
    holds: false,
    reason: `block the ${to}`,
    drift,
    model: 'claude-haiku-5-5',
    patch: [{ op: 'reblock', blocker: idIn(r, BEARS), attacker: idIn(r, to) }],
  });

const adjustWith =
  (patch: (r: CheckRequest) => unknown[]): Answer =>
  (r) => ({
    ok: true,
    holds: false,
    reason: 'a local fix',
    model: 'claude-haiku-5-5',
    patch: patch(r),
  });

const update: CheckReply = { ok: true, holds: false, reason: 'replan', model: 'claude-haiku-5-5' };
const holds: CheckReply = { ok: true, holds: true, reason: 'fine', model: 'claude-haiku-5-5' };

/**
 * Seat 1 attacks seat 0 with a 3/3 and a 2/2, then bolts seat 0 `bolts` times before blocks; seat 0 holds the Bears
 * and a Bolt of its own (a response it could cast, so each Bolt is worth a check). The defense plan blocks the 3/3.
 * Returns the game at seat 0's declare blockers decision.
 */
async function boltedCombat(checks: (CheckReply | Answer)[], bolts: number) {
  const g = scenario()
    .seat(0)
    .hand(BOLT)
    .battlefield(BEARS, 'Mountain')
    .library('Island', { count: 10 })
    .seat(1)
    .hand(...Array.from({ length: bolts }, () => BOLT))
    .battlefield(V3, V2, ...Array.from({ length: bolts }, () => 'Mountain'))
    .library('Island', { count: 10 })
    .at('beginningOfCombat', { active: 1 })
    .build();
  const advisor = new FakeAdvisor(
    [
      planned(
        plan({
          rationale: 'block the 3/3',
          blocks: [{ blocker: g.id(BEARS), attacker: g.id(V3) }],
        }),
      ),
      planned(plan({ rationale: 'a fresh plan' })),
    ],
    checks,
  );
  const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
  // Seat 1 passes; seat 0's first priority of the turn asks for the defense plan.
  await drive(g, agent, (x) => x.deciding === 1 && pending(x, 1).kind === 'declareAttackers');
  const p0 = { kind: 'player', seat: 0 } as const;
  g.choose(1, {
    kind: 'declareAttackers',
    attacks: [
      { attacker: g.id(V3), target: p0 },
      { attacker: g.id(V2), target: p0 },
    ],
  });
  for (let i = 0; i < bolts; i++) {
    const bolt = g.find({ name: BOLT, seat: 1, zone: 'hand' })[0]?.id;
    if (bolt === undefined) throw new Error('no Bolt left');
    g.choose(1, { kind: 'castSpell', object: bolt });
    const d = pending(g, 1);
    if (d.kind !== 'targets') throw new Error(`expected targets, got ${d.kind}`);
    const at0 = d.specs[0]?.legal.find((t) => t.kind === 'player' && t.seat === 0);
    if (at0 === undefined) throw new Error('seat 0 is no legal target');
    g.choose(1, { kind: 'chooseTargets', targets: [at0] });
    g.choose(1, { kind: 'payAuto' });
    g.choose(1, { kind: 'pass' });
    // Seat 0 answers the Bolt on the stack (the check goes out here), then the Bolt resolves.
    await drive(g, agent, (x) => x.deciding === 1 || pending(x, 0).kind === 'declareBlockers');
  }
  await drive(g, agent, (x) => x.deciding === 0 && pending(x, 0).kind === 'declareBlockers');
  return { g, agent, advisor };
}

const blocksOf = async (run: Awaited<ReturnType<typeof boltedCombat>>): Promise<Action> =>
  run.agent.decide(run.g.view(0), pending(run.g, 0), CTX);

describe('the checker adjusts the plan', () => {
  test('an adjust is applied and followed: the block moves to the 2/2', async () => {
    const run = await boltedCombat([reblockTo(V2)], 1);
    expect(run.advisor.checks).toHaveLength(1);
    expect(run.advisor.plans).toHaveLength(1);
    expect(await blocksOf(run)).toEqual({
      kind: 'declareBlockers',
      blocks: [{ blocker: run.g.id(BEARS), attacker: run.g.id(V2) }],
    });
    expect(run.agent.drainNotes()).toContainEqual(
      expect.objectContaining({
        kind: 'call',
        call: expect.objectContaining({ verdict: 'adjust', patchOutcome: 'applied' }),
      }),
    );
  });

  test('adjusts can follow one another with no fixed limit, and the checker sees their history', async () => {
    const run = await boltedCombat([reblockTo(V2), reblockTo(V3), reblockTo(V2, 'drifting')], 3);
    expect(run.advisor.checks).toHaveLength(3);
    expect(run.advisor.plans).toHaveLength(1);
    const third = run.advisor.checks[2];
    expect(third?.original?.rationale).toBe('block the 3/3');
    expect(third?.adjustments?.map((a) => a.reason)).toEqual([
      `block the ${V2}`,
      `block the ${V3}`,
    ]);
    expect(third?.adjustments?.[0]?.trigger).toContain(BOLT);
    expect((await blocksOf(run)).kind).toBe('declareBlockers');
  });

  test('the drift note is in the call log', async () => {
    const run = await boltedCombat([reblockTo(V2, 'one small change, the idea holds')], 1);
    expect(run.agent.drainNotes()).toContainEqual(
      expect.objectContaining({
        kind: 'call',
        call: expect.objectContaining({ drift: 'one small change, the idea holds' }),
      }),
    );
  });

  test('an "update" after adjusts calls the planner and starts the history again', async () => {
    const run = await boltedCombat([reblockTo(V2), update, holds], 3);
    expect(run.advisor.plans.map((r) => r.reason)).toEqual(['defense', 'replan']);
    const after = run.advisor.checks[2];
    expect(after?.original?.rationale).toBe('a fresh plan');
    expect(after?.adjustments).toEqual([]);
  });

  test('a patch that does not check falls back to the planner', async () => {
    // The Mountain has no planned block to change.
    const run = await boltedCombat(
      [adjustWith((r) => [{ op: 'reblock', blocker: idIn(r, 'Mountain'), attacker: idIn(r, V2) }])],
      1,
    );
    expect(run.advisor.plans.map((r) => r.reason)).toEqual(['defense', 'replan']);
    expect(run.agent.drainNotes()).toContainEqual(
      expect.objectContaining({ kind: 'adjust', applied: false }),
    );
  });

  test('a forbidden patch (adding a spell) is refused and goes to the planner', async () => {
    const run = await boltedCombat(
      [adjustWith((r) => [{ op: 'addStep', step: 0, object: r.summary.yourHand[0]?.id }])],
      1,
    );
    expect(run.advisor.plans.map((r) => r.reason)).toEqual(['defense', 'replan']);
    expect(run.agent.drainNotes()).toContainEqual(
      expect.objectContaining({
        kind: 'call',
        call: expect.objectContaining({ patchOutcome: 'refused' }),
      }),
    );
  });

  test('the same adjusted game is played the same way twice', async () => {
    const a = await boltedCombat([reblockTo(V2)], 1);
    const b = await boltedCombat([reblockTo(V2)], 1);
    expect(await blocksOf(b)).toEqual(await blocksOf(a));
    expect(b.g.log).toEqual(a.g.log);
  });
});

describe('applyPatch', () => {
  const view = scenario().seat(0).hand('Forest', 'Island').build().view(0);
  const base = plan({
    steps: [
      step({ action: 'playLand', object: 'o1' }),
      step({ action: 'cast', object: 'o2', targets: [{ object: 'o3', player: null }] }),
      step({ action: 'holdMana' }),
    ],
  });

  test('drops, retargets and reorders the steps not taken, and swaps a land for a land of the hand', () => {
    const forest = view.seats[0]?.hand?.find((c) => c.name === 'Forest')?.id ?? '';
    const ops = parsePatch([
      { op: 'retarget', step: 1, targetIndex: 0, object: null, player: 1 },
      { op: 'swapLand', step: 0, object: forest },
      { op: 'reorder', order: [1, 0, 2] },
      { op: 'dropStep', step: 2 },
    ]);
    if (!ops.ok) throw new Error(ops.error);
    const out = applyPatch(base, 0, ops.ops, view);
    expect(out.ok && out.plan.steps.map((s) => [s.action, s.object, s.targets])).toEqual([
      ['cast', 'o2', [{ object: null, player: 1 }]],
      ['playLand', forest, []],
    ]);
  });

  test('refuses what an adjust may not do', () => {
    expect(parsePatch([{ op: 'castSpell', step: 0 }]).ok).toBe(false);
    expect(parsePatch([]).ok).toBe(false);
    const twoBlocks = parsePatch([
      { op: 'reblock', blocker: 'o1', attacker: 'o2' },
      { op: 'reblock', blocker: 'o3', attacker: 'o4' },
    ]);
    expect(twoBlocks.ok).toBe(false);
    const swapToSpell = parsePatch([{ op: 'swapLand', step: 1, object: 'o9' }]);
    if (!swapToSpell.ok) throw new Error(swapToSpell.error);
    expect(applyPatch(base, 0, swapToSpell.ops, view).ok).toBe(false);
    const badOrder = parsePatch([{ op: 'reorder', order: [0, 0, 1] }]);
    if (!badOrder.ok) throw new Error(badOrder.error);
    expect(applyPatch(base, 0, badOrder.ops, view).ok).toBe(false);
  });
});
