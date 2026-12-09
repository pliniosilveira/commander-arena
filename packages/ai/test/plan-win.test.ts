// The winning attack of the Claude opponent (`plan-win.ts`): the owner's three-player game, where Claude attacked one
// opponent while splitting its attackers between both would have won. Scenario DSL; the PlannedAgent part uses the
// fake advisor of `planned-helpers.ts`.
import type { PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { escalationFor } from '../src/plan-escalation';
import {
  attackWins,
  splitToWin,
  winningAttack,
  winningSplitOnBoard,
  winText,
} from '../src/plan-win';
import { PlannedAgent } from '../src/planned-agent';
import { CTX, drive, FakeAdvisor, plan, planned, StubExecutor, step } from './planned-helpers';

const V5 = 'SYNTHETIC Vanilla 5/5';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V2 = 'SYNTHETIC Vanilla 2/2';

const mine = (name: string, nth = 0) => ({ name, seat: 0, nth });

/** Seat 0 with a 5/5 and two 3/3s against two opponents at `life1` and `life2`, `blockers1` 2/2s for seat 1. */
function table(life1: number, life2: number, blockers1 = 0): ScenarioGame {
  let b = scenario({ seats: 3 })
    .seat(0)
    .battlefield(V5, V3, V3)
    .library('Island', { count: 10 })
    .seat(1)
    .life(life1)
    .library('Island', { count: 10 });
  if (blockers1 > 0) b = b.battlefield(V2, { count: blockers1 });
  return b.seat(2).life(life2).library('Island', { count: 10 }).at('precombatMain').build();
}

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

describe('the split search', () => {
  test('splitting the attackers kills both opponents', () => {
    const g = table(5, 6);
    const split = winningSplitOnBoard(g.view(0));
    expect(split?.get(g.id(mine(V5)))).toBe(1);
    expect(split?.get(g.id(mine(V3, 0)))).toBe(2);
    expect(split?.get(g.id(mine(V3, 1)))).toBe(2);
  });

  test('no split when the total power falls short of the two lives', () => {
    expect(winningSplitOnBoard(table(5, 7).view(0))).toBeNull();
  });

  test("an opponent's blockers stop its biggest attackers", () => {
    // Seat 1 has one 2/2: the 5/5 sent there is blocked, so it needs both 3/3s too, and seat 2 gets nothing.
    expect(winningSplitOnBoard(table(3, 3, 1).view(0))).not.toBeNull();
    expect(winningSplitOnBoard(table(6, 3, 1).view(0))).toBeNull();
  });

  test('an attacker that cannot attack an opponent is never sent there', () => {
    const split = splitToWin(
      [
        { id: 'o1', power: 5, seats: [1] },
        { id: 'o2', power: 5, seats: [1, 2] },
      ],
      [
        { seat: 1, life: 5, blockers: 0 },
        { seat: 2, life: 5, blockers: 0 },
      ],
    );
    expect(split).toEqual(
      new Map([
        ['o1', 1],
        ['o2', 2],
      ]),
    );
  });
});

describe('the planner is told', () => {
  test('the hint names the split, and it comes before the plain lethal line', () => {
    const g = table(5, 6);
    const text = winText(g.view(0));
    expect(text).toContain(`seat 1 with ${g.id(mine(V5))}`);
    expect(text).toContain('seat 2 with');
    expect(escalationFor(0, g.view(0))).toContain('an attack wins the game');
  });

  test('no hint without a winning split', () => {
    expect(winText(table(5, 7).view(0))).toBeNull();
  });
});

describe('the safety net', () => {
  async function toAttack(g: ScenarioGame, agent: PlannedAgent): Promise<void> {
    await drive(g, agent, (x) => x.deciding === 0 && pending(x, 0).kind === 'declareAttackers');
  }

  test('a planned attack on one opponent becomes the split that wins', async () => {
    const g = table(5, 6);
    const player1 = { attacker: '', player: 1, permanent: null };
    const attacks = [mine(V5), mine(V3, 0), mine(V3, 1)].map((c) => ({
      ...player1,
      attacker: g.id(c),
    }));
    const advisor = new FakeAdvisor([
      planned(plan({ steps: [step({ action: 'attack', attacks })] })),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await toAttack(g, agent);
    const d = pending(g, 0);
    if (d.kind !== 'declareAttackers') throw new Error('expected the attack');
    const action = await agent.decide(g.view(0), d, CTX);
    expect(attackWins(g.view(0), action)).toBe(true);
    expect(action).toEqual(winningAttack(g.view(0), d));
    expect(agent.drainNotes().some((n) => n.kind === 'win')).toBe(true);
    g.choose(0, action);
    await drive(g, agent, (x) => x.state.result !== null, 0, 40);
    expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
  });

  test("a planned attack that already wins is the plan's", async () => {
    // Two splits win at 5 and 5 life; the plan's is not the one the search finds first.
    const g = table(5, 5);
    const attacks = [
      { attacker: g.id(mine(V5)), player: 2, permanent: null },
      { attacker: g.id(mine(V3, 0)), player: 1, permanent: null },
      { attacker: g.id(mine(V3, 1)), player: 1, permanent: null },
    ];
    const advisor = new FakeAdvisor([
      planned(plan({ steps: [step({ action: 'attack', attacks })] })),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    await toAttack(g, agent);
    const action = await agent.decide(g.view(0), pending(g, 0), CTX);
    expect(action).toEqual({
      kind: 'declareAttackers',
      attacks: attacks.map((a) => ({
        attacker: a.attacker,
        target: { kind: 'player', seat: a.player },
      })),
    });
    expect(agent.drainNotes().some((n) => n.kind === 'win')).toBe(false);
  });
});
