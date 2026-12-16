// Master Warcraft (issue 193), the REAL card read from its Oracle text (the golden corpus, no override) and played through applyAction at two and three seats:
// "Cast this spell only before attackers are declared. You choose which creatures attack this turn. You choose which creatures block this turn and how those creatures block."
// The engine rules themselves are pinned in packages/engine/test/scenario-master-warcraft.test.ts; this file proves the grammar's output drives them.
// Pins: CR 508.1 (the active player declares attackers; an effect puts another player in that seat), CR 508.1a, CR 509.1a (the blocks), CR 506.1 (combat phases), CR 601.3 (timing).
import type { PendingDecision, SeatId } from '@commander-arena/engine';
import { getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const WARCRAFT = real('Master Warcraft');
const NAME = WARCRAFT.name;
const BEAR = 'Grizzly Bears';

/** A table at the precombat main phase of seat 0's turn 3; every seat has lands and the caster holds the card. */
function table(seats: 2 | 3, caster: SeatId, board: Readonly<Record<number, readonly string[]>>) {
  let b = scenario({ seats }).define(WARCRAFT);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat as 0 | 1 | 2)
      .library('Plains', { count: 10 })
      .hand(...(seat === caster ? [NAME] : []))
      .battlefield('Mountain', { count: 4 });
    for (const [i, name] of (board[seat] ?? []).entries()) {
      b = b.battlefield(name, { label: `s${seat}-${i}` });
    }
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Priority goes round until `seat` holds it. */
function toPriorityOf(g: ScenarioGame, seat: SeatId): void {
  for (let i = 0; i < 12; i += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'priority' || d.seat === seat) return;
    g.pass(d.seat);
  }
  throw new Error('priority never reached the seat');
}

/** The caster casts the card at the active player's beginning of combat; it resolves and the declare attackers step begins. */
function castAtBeginningOfCombat(g: ScenarioGame, caster: SeatId): void {
  g.advanceTo('beginningOfCombat');
  toPriorityOf(g, caster);
  g.act(caster).cast(NAME, { pay: true });
  g.passAll();
  g.passAll();
}

function attackDecision(g: ScenarioGame): Extract<PendingDecision, { kind: 'declareAttackers' }> {
  const d = g.state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error(`pending is ${d?.kind}`);
  return d;
}

const canCast = (g: ScenarioGame, seat: SeatId): boolean =>
  getLegalActions(g.state, seat).some((a) => a.kind === 'castSpell');

describe('the real Master Warcraft is an instant that can be cast before attackers are declared', () => {
  test('castable in the main phase and in the beginning of combat, by the active player and by an opponent', () => {
    const main = table(2, 0, { 0: [BEAR] });
    expect(canCast(main, 0)).toBe(true);
    const begin = table(2, 1, { 0: [BEAR] });
    begin.advanceTo('beginningOfCombat');
    toPriorityOf(begin, 1);
    expect(canCast(begin, 1)).toBe(true);
  });

  test.each([2, 3] as const)('refused in the declare attackers step, at %i seats', (seats) => {
    const g = table(seats, 0, { 0: [BEAR], 1: [BEAR] });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 's0-0', target: { player: 1 } }]);
    expect(g.state.turn.step).toBe('declareAttackers');
    expect(g.state.pending?.kind).toBe('priority');
    expect(canCast(g, 0)).toBe(false);
    expect(g.act(0).try.cast(NAME).ok).toBe(false);
  });
});

describe('the real card at two seats', () => {
  const board = { 0: [BEAR, BEAR], 1: [BEAR] };

  test("cast in the opponent's turn: the caster declares the active player's attackers, then the blocks", () => {
    const g = table(2, 1, board);
    castAtBeginningOfCombat(g, 1);
    expect(g.state.turnLog.attacksChosenBy).toBe(1);
    expect(g.state.turnLog.blocksChosenBy).toBe(1);
    const d = attackDecision(g);
    expect(d.seat).toBe(1);
    expect(d.attackingPlayer).toBe(0);
    expect(d.candidates.map((c) => c.attacker).sort()).toEqual([g.id('s0-0'), g.id('s0-1')].sort());
    // the active player cannot answer for the caster
    expect(g.act(0).try.declareAttackers([]).ok).toBe(false);
    g.act(1).attack('s0-0');
    expect(g.state.combat?.attackers.map((a) => a.object)).toEqual([g.id('s0-0')]);
    expect(g.events.filter((e) => e.kind === 'attackersDeclared')[0]).toMatchObject({ seat: 0 });
    g.advanceTo('declareBlockers');
    g.passAll();
    const blocks = g.state.pending;
    if (blocks?.kind !== 'declareBlockers') throw new Error(`pending is ${blocks?.kind}`);
    expect(blocks.seat).toBe(1);
    g.act(1).noBlocks();
    g.expect.invariants();
  });
});

describe('the real card at three seats', () => {
  test("seat 2 casts it in seat 0's turn: it picks the group, seat 0 picks the opponent each attacks, seat 2 blocks for each defender", () => {
    const g = table(3, 2, { 0: [BEAR, BEAR], 1: [BEAR], 2: [BEAR] });
    castAtBeginningOfCombat(g, 2);
    const first = attackDecision(g);
    expect([first.seat, first.attackingPlayer]).toEqual([2, 0]);
    g.act(2).declareAttackers([
      { attacker: 's0-0', target: { player: 1 } },
      { attacker: 's0-1', target: { player: 1 } },
    ]);
    const second = attackDecision(g);
    expect([second.seat, second.chosenBy]).toEqual([0, 2]);
    g.act(0).declareAttackers([
      { attacker: 's0-0', target: { player: 1 } },
      { attacker: 's0-1', target: { player: 2 } },
    ]);
    expect(g.state.combat?.attackers.map((a) => a.object)).toEqual([g.id('s0-0'), g.id('s0-1')]);
    g.advanceTo('declareBlockers');
    g.passAll();
    const one = g.state.pending;
    if (one?.kind !== 'declareBlockers') throw new Error(`pending is ${one?.kind}`);
    expect([one.seat, one.defender]).toEqual([2, 1]);
    g.choose(2, { kind: 'declareBlockers', blocks: [] });
    const two = g.state.pending;
    if (two?.kind !== 'declareBlockers') throw new Error(`pending is ${two?.kind}`);
    expect(two.seat).toBe(2);
    expect(two.defender ?? two.seat).toBe(2);
    g.expect.invariants();
  });
});
