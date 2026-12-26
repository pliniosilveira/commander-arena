// The board print of the turn planner (src/heuristic-plan-print.ts) holds the exile and the agent's library top: a card that
// appears there may be playable ("exile the top card of your library; you may play it this turn"), so a plan made before it
// appeared is not followed past it. In the AI pilot games a planned main-phase pass was followed with no land played while
// a Mountain the agent could play sat in exile. States of the scenario DSL; the exiled card is a real basic land.
import type { GameView, PendingDecision } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { followPlan, type TurnPlan } from '../src/heuristic-plan';
import { boardPrint } from '../src/heuristic-plan-print';

function position(): { view: GameView; d: PendingDecision; exiled: GameView } {
  const g = scenario()
    .seat(0)
    .battlefield('Forest')
    .library('Plains')
    .exile('Mountain')
    .seat(1)
    .build();
  const real = g.view(0);
  const d = real.pending;
  if (d === null) throw new Error('seat 0 has no decision');
  // The view the plan was made on: the same board before the Mountain was exiled.
  const before = { ...real, exile: [] };
  return { view: before, d, exiled: real };
}

const planOf = (view: GameView): TurnPlan => ({
  turn: view.turn,
  window: 'main1',
  steps: [{ when: 'main1', action: { kind: 'pass' }, expect: boardPrint(view), reserve: null }],
  next: 0,
  line: 'nothing',
  score: 0,
});

describe('the board print', () => {
  test('a card that appears in exile changes the print', () => {
    const { view, exiled } = position();
    expect(boardPrint(exiled)).not.toBe(boardPrint(view));
  });

  test('a planned step is followed on the board it was made on, and not once a card has appeared in exile', () => {
    const { view, d, exiled } = position();
    expect(followPlan(planOf(view), view, d, 'main1')).not.toBeNull();
    expect(followPlan(planOf(view), exiled, d, 'main1')).toBeNull();
  });
});
