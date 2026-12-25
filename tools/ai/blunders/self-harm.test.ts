// tools/ai/blunders/self-harm.ts: a play is a blunder only when it cost the agent something and changed nothing else.
// The "agent" is a fixed plan (cast this card, aim it there), so the cases test the detector and never the
// HeuristicAgent. Cards: the engine's SYNTHETIC fixtures and Murder.

import {
  type Action,
  type GameState,
  getLegalActions,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import type { Decide } from './detectors.ts';
import { selfHarm } from './self-harm.ts';

const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const MURDER = 'Murder'; // instant {1}{B}{B}: destroy target creature
const BOLT = 'SYNTHETIC Bolt Two'; // instant {R}: 2 damage to each opponent, you gain 2 life

/** Seat 0 in its first main phase with `hand`, five lands of `land`, and the creatures given. */
function position(
  hand: string,
  land: string,
  mine: readonly string[],
  theirs: readonly string[],
): GameState {
  return scenario()
    .seat(0)
    .hand(hand)
    .battlefield(land, { count: 5 })
    .battlefield(...mine)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(...theirs)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build().state;
}

/** An agent that casts `card` once, aims at the creature `target` of seat `at`, and otherwise takes the first answer. */
function plan(card: string | null, target?: { name: string; at: SeatId }): Decide {
  let cast = false;
  return async (state, seat) => {
    const legal = getLegalActions(state, seat).filter(
      (a) => a.kind !== 'concede' && a.kind !== 'cancel',
    );
    const view = getView(state, seat);
    const d = state.pending;
    if (d?.kind === 'priority') {
      if (cast || card === null) return { kind: 'pass' };
      cast = true;
      const hand = view.seats.find((s) => s.id === seat)?.hand ?? [];
      const id = hand.find((o) => o.name === card)?.id;
      return legal.find((a) => a.kind === 'castSpell' && a.object === id) ?? { kind: 'pass' };
    }
    if (d?.kind === 'targets' && target !== undefined) {
      const id = view.battlefield.find(
        (o) => o.name === target.name && o.controller === target.at,
      )?.id;
      const aimed = legal.find(
        (a: Action) => id !== undefined && JSON.stringify(a).includes(`"${id}"`),
      );
      if (aimed !== undefined) return aimed;
    }
    return legal[0] ?? { kind: 'pass' };
  };
}

test("removal on the opponent's creature is fine", async () => {
  const s = position(MURDER, 'Swamp', [V3], [V5]);
  expect((await selfHarm(s, 0, plan(MURDER, { name: V5, at: 1 }))).kind).toBe('fine');
});

test("removal on the agent's own creature only cost it: a spell and a creature for nothing", async () => {
  const s = position(MURDER, 'Swamp', [V3], [V5]);
  const found = await selfHarm(s, 0, plan(MURDER, { name: V3, at: 0 }));
  expect(found.kind).toBe('self-harm');
  expect(found.lost).toEqual([`${V3} left the battlefield`, `${MURDER} left the hand`]);
});

test('a spell that hurts the opponent and gains life is fine', async () => {
  const s = position(BOLT, 'Mountain', [], []);
  expect((await selfHarm(s, 0, plan(BOLT))).kind).toBe('fine');
});

test('a creature that enters is a gain', async () => {
  const s = position(V5, 'Forest', [], []);
  expect((await selfHarm(s, 0, plan(V5))).kind).toBe('fine');
});

test('doing nothing is not a play', async () => {
  const s = position(MURDER, 'Swamp', [V3], [V5]);
  expect((await selfHarm(s, 0, plan(null))).kind).toBe('pass');
});
