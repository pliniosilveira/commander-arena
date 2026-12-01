// The cost of a creature tapped for an ability in the ranking of the agent's own abilities (`rankActivations`,
// `heuristic-activations.ts`, issue 624). Its play-outs go on to the start of the agent's next turn, when the creature
// has untapped again, so a tapped creature is charged only what it misses on the way: the attack it could have made
// this turn and the block it could have given in the opponent's turn. A creature that would deal real damage is
// charged for that damage; one that could neither attack nor block usefully is charged nothing. (The block it misses
// is pinned by the Study Sage tests of `blunders/ability-combat.test.ts`.)
import {
  type GameView,
  handleDecision,
  type PendingDecision,
  type PriorityDecision,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { createCasualHandlers } from '../src/casual-agent';
import { rankActivations } from '../src/heuristic-activations';
import { NO_BUDGET } from '../src/heuristic-budget';
import { DEFAULT_WEIGHTS } from '../src/weights';
import { STUDY_BRUTE } from './blunders/cards';

const V5 = 'SYNTHETIC Vanilla 5/5';

/**
 * The gain the ranking gives the Study Brute's draw: seat 0 in its precombat main phase with the Brute (its only
 * creature) untapped and nothing in hand, the opponent at `life` with `theirs` untapped; the position is its own
 * sample.
 */
function bruteGain(life: number, theirs: string[]): number | null {
  let b = scenario()
    .define(STUDY_BRUTE)
    .seat(0)
    .battlefield(STUDY_BRUTE.name, 'Island')
    .landsPlayed(1)
    .library('Island', { count: 10 })
    .seat(1)
    .life(life);
  if (theirs.length > 0) b = b.battlefield(...theirs);
  const g = b.library('Island', { count: 10 }).at('precombatMain', { active: 0 }).build();
  const view = g.view(0);
  const think = {
    budget: NO_BUDGET,
    weights: DEFAULT_WEIGHTS,
    draw: () => 0,
    sample: () => g.state,
  };
  const answer = (v: GameView, p: PendingDecision) =>
    handleDecision(
      p,
      createCasualHandlers(v, () => 0),
    );
  const ranked = rankActivations(view, view.pending as PriorityDecision, think, answer);
  return ranked.find((r) => r.action.object === g.id(STUDY_BRUTE.name))?.gain ?? null;
}

describe('a creature tapped for an ability is charged what it misses', () => {
  test('the 3/3 could attack the opponent at 10 with no creature: drawing loses the 3 damage', () => {
    // The card is worth less than 3 damage to a player at 10, and nothing could block the attack.
    expect(bruteGain(10, [])).toBeLessThan(0);
  });

  test('the 3/3 is kept home by the 5/5 and would not chump it at 20: drawing beats the margin', () => {
    // Tapped or not, the 3/3 neither attacks nor blocks before the agent's next turn, so the card is free.
    expect(bruteGain(20, [V5])).toBeGreaterThan(DEFAULT_WEIGHTS.main.trickMargin);
  });
});
