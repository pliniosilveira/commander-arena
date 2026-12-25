// tools/ai/blunders/combat-table.ts: a cell is what the engine does with one block, so a keyword or a trigger is in the
// number without the table knowing the card. The cards are the engine's SYNTHETIC fixtures and one real one.

import {
  type DeclareBlockersDecision,
  type GameState,
  getView,
  type ObjectId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { type Cell, CombatTable, quietStep, step } from './combat-table.ts';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const FLIER = 'SYNTHETIC Flier 1/1';
const MOURNER = 'SYNTHETIC Mourner'; // 1/1, "Whenever another creature dies, you gain 1 life."
const RATS = 'Typhoid Rats'; // 1/1 deathtouch

/** Seat 1 attacks seat 0 with everything; the position is seat 0's declaration of blockers. */
function blockPosition(
  mine: readonly string[],
  theirs: readonly string[],
): { state: GameState; d: DeclareBlockersDecision } {
  const g = scenario()
    .seat(0)
    .battlefield(...mine)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(...theirs)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  const budget = { steps: 100 };
  const attack = g.state.pending;
  if (attack?.kind !== 'declareAttackers') throw new Error('not at declare attackers');
  const attacks = attack.candidates.map((c) => ({
    attacker: c.attacker,
    target: { kind: 'player' as const, seat: 0 as const },
  }));
  let state = step(g.state, 1, { kind: 'declareAttackers', attacks }, budget);
  while (state !== null && state.pending?.kind !== 'declareBlockers')
    state = quietStep(state, budget);
  const d = state?.pending;
  if (state === null || d?.kind !== 'declareBlockers') throw new Error('no block decision');
  return { state, d };
}

/** The cell of the block `blocker` on `attacker`, by card name. */
function cellOf(
  mine: readonly string[],
  theirs: readonly string[],
  blocker: string,
  attacker: string,
): Cell {
  const { state, d } = blockPosition(mine, theirs);
  const name = (id: ObjectId) => getView(state, 0).battlefield.find((o) => o.id === id)?.name;
  const found = new CombatTable()
    .measure(state, d, { steps: 1000 })
    .find((c) => name(c.block.blocker) === blocker && name(c.block.attacker) === attacker);
  if (found === undefined) throw new Error(`no cell for ${blocker} on ${attacker}`);
  return found.cell;
}

test("a plain chump block saves the attacker's power and loses the blocker", () => {
  expect(cellOf([V1], [V5], V1, V5)).toEqual({ saved: 5, attackerGone: false, blockerGone: true });
});

test('deathtouch is in the cell: the 1/1 removes the 5/5', () => {
  expect(cellOf([RATS], [V5], RATS, V5)).toEqual({
    saved: 5,
    attackerGone: true,
    blockerGone: true,
  });
});

test('a block the rules do not allow has no cell: a ground creature cannot block a flier', () => {
  const { state, d } = blockPosition([V3], [FLIER, V1]);
  const name = (id: ObjectId) => getView(state, 0).battlefield.find((o) => o.id === id)?.name;
  const cells = new CombatTable().measure(state, d, { steps: 1000 });
  expect(cells.map((c) => name(c.block.attacker))).toEqual([V1]);
});

test('a trigger is in the cell: the blocker that dies next to a Mourner saves one life more', () => {
  // The 1/1 chump-blocks the 3/3: 3 damage stopped, and its death gains 1 life with the Mourner.
  expect(cellOf([V1, MOURNER], [V3], V1, V3)).toEqual({
    saved: 4,
    attackerGone: false,
    blockerGone: true,
  });
});

test('the defence tried first uses each blocker where it saves the most', () => {
  const { state, d } = blockPosition([V1], [V5, V3]);
  const [first] = new CombatTable().defence(state, d, { steps: 1000 });
  const name = (id: ObjectId) => getView(state, 0).battlefield.find((o) => o.id === id)?.name;
  expect(first?.kind === 'declareBlockers' && first.blocks.map((b) => name(b.attacker))).toEqual([
    V5,
  ]);
});

test('a table that runs out of steps says so and guesses nothing', () => {
  const { state, d } = blockPosition([V1], [V5]);
  const budget = { steps: 3 };
  expect(new CombatTable().defence(state, d, budget)).toEqual([]);
  expect(budget).toMatchObject({ cut: true });
});
