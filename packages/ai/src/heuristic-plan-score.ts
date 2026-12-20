/**
 * The score of the end of a turn planner's play-out (issue 1152, step 4): the board evaluator's (`evaluate`), plus
 * what the removal the agent still holds will answer. The evaluator counts a card in hand as a card; a removal spell
 * held for the creature the opponent casts on its turn (a late answer: `late` threat scenarios put one in its hand)
 * is worth a share of what it will take (`main.removalShare` of its best target, `bestRemovalTarget`), the share a
 * removal spell is worth when the agent chooses what to cast (`heuristic-sets.ts`). So a line that spends its only
 * removal on a 1/1 scores below one that keeps it, when the opponent's next creature is the bigger target. Each
 * target counts once, for the first spell that would take it.
 */
import type { GameView, ObjectId, SeatId } from '@commander-arena/engine';
import { evaluate } from './evaluate';
import { bestRemovalTarget, isRemovalSpell } from './heuristic-targets';
import type { AgentWeights } from './weights';

/** What the removal spells in `me`'s hand will answer on `view` (see the module comment). */
export function heldAnswers(view: GameView, me: SeatId, weights: AgentWeights): number {
  const hand = view.seats.find((s) => s.id === me)?.hand ?? [];
  const taken = new Set<ObjectId>();
  let sum = 0;
  for (const spell of hand.filter(isRemovalSpell)) {
    const best = bestRemovalTarget(view, spell, weights);
    if (best === null || taken.has(best.object.id)) continue;
    taken.add(best.object.id);
    sum += weights.main.removalShare * best.value;
  }
  return sum;
}

/** The score of a play-out's end for `me`: `evaluate` plus `heldAnswers`. */
export function planScore(view: GameView, me: SeatId, weights: AgentWeights): number {
  return evaluate(view, me, weights).score + heldAnswers(view, me, weights);
}
