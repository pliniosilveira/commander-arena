// The play-out of tools/ai/human-compare.ts --playout: a disagreement is judged by playing the human's move and the AI's move on the
// same `samples` copies of the position as the human saw it (`determinize(state, human, createRng(k))`: the human's own cards stay, what
// the human could not see is dealt again), with a HeuristicAgent in every seat from there, for `horizon` turns or to the end of the
// game. Copy k is the same for both moves, so the comparison is paired. A copy scores 1 when the human seat wins, 0 when it loses,
// 0.5 when the game is unfinished or drawn, and the evaluator's score for the human seat at the end breaks the many ties of a short
// horizon. Logical clock: the result replays exactly. (Written after tools/ai/moves.ts of the evaluator plan, which was not merged.)

import { DEFAULT_BUDGET_MS, evaluate, HeuristicAgent } from '@commander-arena/ai';
import {
  type Action,
  applyAction,
  createRng,
  determinize,
  type GameState,
  getView,
  type SeatId,
} from '@commander-arena/engine';

const MAX_ACTIONS = 8000;

/** Plays `state` on with a HeuristicAgent in every seat until the game ends or the turn passes `stop`. */
async function playOn(state: GameState, sample: number, stop: number): Promise<GameState> {
  const agents = state.seats.map((_, seat) => new HeuristicAgent({ seed: 1000 * sample + seat }));
  let current = state;
  let clock = 0;
  for (let i = 0; i < MAX_ACTIONS; i += 1) {
    if (current.result !== null || current.turn.number > stop) return current;
    const pending = current.pending;
    if (pending === null) return current;
    const seat = pending.seat;
    const view = getView(current, seat);
    const agent = agents[seat];
    if (view.pending === null || agent === undefined) return current;
    const real = current;
    const action = await agent.decide(view, view.pending, {
      budgetMs: DEFAULT_BUDGET_MS,
      now: () => clock,
      sample: (seed) => determinize(real, seat, createRng(seed)),
    });
    clock += 1;
    const applied = applyAction(current, seat, action);
    if (!applied.ok) return current;
    current = applied.state;
  }
  return current;
}

export interface MoveOutcome {
  /** 1 win, 0 loss, 0.5 unfinished or drawn, for the human seat; one per copy. */
  readonly results: readonly number[];
  /** The evaluator's score for the human seat at the end of each copy. */
  readonly scores: readonly number[];
}

/** One move played out on copies 1..samples; null when the engine refuses it on a copy. */
export async function playOut(
  state: GameState,
  seat: SeatId,
  action: Action,
  samples: number,
  horizon: number,
): Promise<MoveOutcome | null> {
  const results: number[] = [];
  const scores: number[] = [];
  const stop = state.turn.number + horizon;
  for (let k = 1; k <= samples; k += 1) {
    const copy = determinize(state, seat, createRng(k));
    const applied = applyAction(copy, seat, action);
    if (!applied.ok) return null;
    const end = await playOn(applied.state, k, stop);
    const r = end.result;
    results.push(r?.kind === 'win' ? (r.winner === seat ? 1 : 0) : 0.5);
    scores.push(evaluate(getView(end, seat), seat).score);
  }
  return { results, scores };
}

export type Verdict = 'human better' | 'AI better' | 'unclear';

export interface Judgement {
  readonly human: MoveOutcome;
  readonly ai: MoveOutcome;
  /** Mean of the paired differences, human minus AI. */
  readonly resultGap: number;
  readonly scoreGap: number;
  readonly verdict: Verdict;
}

function meanAndError(xs: readonly number[]): { mean: number; error: number } {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { mean, error: Number.POSITIVE_INFINITY };
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  return { mean, error: Math.sqrt(variance / n) };
}

/**
 * The verdict of two outcomes on the same copies: a side is better when the mean paired difference of the results, or else of the
 * scores, is more than two standard errors from zero; otherwise unclear.
 */
export function judge(human: MoveOutcome, ai: MoveOutcome): Judgement {
  const diff = (a: readonly number[], b: readonly number[]) => a.map((x, i) => x - (b[i] ?? 0));
  const result = meanAndError(diff(human.results, ai.results));
  const score = meanAndError(diff(human.scores, ai.scores));
  const side = (s: { mean: number; error: number }): Verdict | null =>
    s.mean > 2 * s.error ? 'human better' : s.mean < -2 * s.error ? 'AI better' : null;
  const verdict = (result.mean !== 0 ? side(result) : null) ?? side(score) ?? 'unclear';
  return { human, ai, resultGap: result.mean, scoreGap: score.mean, verdict };
}
