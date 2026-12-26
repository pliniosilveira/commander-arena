// Test positions of the block detectors: seat 0 is asked to block. Cards: the engine's fixtures.

import {
  type Action,
  applyAction,
  type GameState,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';

/** Seat 0 at `life` (3 when not given) at its declare-blockers decision: seat 1 attacks it with everything it has. */
export function position(mine: readonly string[], theirs: readonly string[], life = 3): GameState {
  let state = scenario()
    .seat(0)
    .life(life)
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
export function block(state: GameState, pairs: readonly (readonly [string, string])[]): Action {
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

export const name = (state: GameState, id: string | undefined): string | undefined =>
  getView(state, 0).battlefield.find((o) => o.id === id)?.name;
