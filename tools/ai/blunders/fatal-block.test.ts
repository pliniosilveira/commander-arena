// The block detector of the blunder rate (tools/ai/blunders/fatal-block.ts): a block is 'fatal' when the agent
// loses in this combat with it and another block survives the combat. Each verdict is proven by playing the combat
// through the engine. The "agent" is a fixed declaration, so the cases test the detector and never the
// HeuristicAgent. Cards: the engine's SYNTHETIC combat fixtures.

import {
  type Action,
  applyAction,
  type GameState,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fatalBlock } from './fatal-block.ts';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const PINGER = 'SYNTHETIC Pinger'; // 1/1, {T}: deals 1 damage to any target

/** Seat 0 at 3 life at its declare-blockers decision: seat 1 attacks it with everything it has. */
function position(mine: readonly string[], theirs: readonly string[]): GameState {
  let state = scenario()
    .seat(0)
    .life(3)
    .battlefield(...mine)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(...theirs)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 1 })
    .build().state;
  for (let i = 0; i < 40; i += 1) {
    const d = state.pending;
    if (d === null) break;
    if (d.kind === 'declareBlockers' && d.seat === 0) return state;
    const action: Action =
      d.kind === 'declareAttackers'
        ? {
            kind: 'declareAttackers',
            attacks: d.candidates.map((c) => ({
              attacker: c.attacker,
              target: { kind: 'player' as const, seat: 0 as SeatId },
            })),
          }
        : { kind: 'pass' };
    const applied = applyAction(state, d.seat, action);
    if (!applied.ok) throw new Error(`refused: ${JSON.stringify(applied.error)}`);
    state = applied.state;
  }
  throw new Error('seat 0 was never asked to block');
}

/** The declaration in which each `[blocker, attacker]` pair of names blocks. */
function block(state: GameState, pairs: readonly (readonly [string, string])[]): Action {
  const view = getView(state, 0);
  const id = (name: string, controller: SeatId) => {
    const found = view.battlefield.find((o) => o.name === name && o.controller === controller);
    if (found === undefined) throw new Error(`no ${name}`);
    return found.id;
  };
  return {
    kind: 'declareBlockers',
    blocks: pairs.map(([blocker, attacker]) => ({
      blocker: id(blocker, 0),
      attacker: id(attacker, 1),
    })),
  };
}

const name = (state: GameState, id: string | undefined): string | undefined =>
  getView(state, 0).battlefield.find((o) => o.id === id)?.name;

test('blocking the small attacker and dying to the big one is fatal: blocking the big one survives', () => {
  const s = position([V5], [V3, V1]);
  const found = fatalBlock(s, 0, block(s, [[V5, V1]]));
  expect(found.kind).toBe('fatal');
  const saving = found.saving;
  if (saving?.kind !== 'declareBlockers') throw new Error('no saving block');
  expect(saving.blocks.map((b) => name(s, b.attacker))).toEqual([V3]);
});

test('blocking the big attacker survives', () => {
  const s = position([V5], [V3, V1]);
  expect(fatalBlock(s, 0, block(s, [[V5, V3]])).kind).toBe('survives');
});

test('not blocking at all is fatal when a chump block survives', () => {
  const s = position([V1], [V3]);
  expect(fatalBlock(s, 0, block(s, [])).kind).toBe('fatal');
});

test('a combat no block survives is doomed, not a blunder', () => {
  const s = position([V5], [V3, V3]);
  expect(fatalBlock(s, 0, block(s, [[V5, V3]])).kind).toBe('doomed');
});

test('a block that looks fatal is not proven while the agent has an ability to use', () => {
  // The Pinger could still change the combat, so nothing is proven about the block.
  const s = position([V5, PINGER], [V3, V1]);
  expect(fatalBlock(s, 0, block(s, [[V5, V1]])).kind).toBe('no-kill-found');
});
