/**
 * The modes of a modal spell or ability (CR 700.2), chosen by what they do (issue 1298). The casual rule scores a mode from
 * its text (`casual-modes.ts`); a text it cannot read ("Exile each creature with power less than ...") is worth nothing to it,
 * so between two such modes the first printed one won, whichever board it emptied.
 *
 * When a mode on offer is not read, each legal set is chosen on a copy of the game, the spell or ability resolves there with every
 * seat passing, and the evaluator scores the board. The casual answer stands unless another set beats it by
 * `main.trickMargin`: what the evaluator cannot see (a card drawn later, a counterspell) must not be traded for noise.
 * When every mode is read the casual answer is given with no search.
 *
 * It is used where a state is at hand: the real decision on its sample (`heuristic-agent.ts`), a cast tried on the sample
 * (`applyAnswering`) and the play-outs of the planner (`playLine`), so a cast is judged with the modes it will get.
 */
import type { Action, ChooseModesDecision, GameState } from '@commander-arena/engine';
import { readsMode } from './casual-modes';
import { evaluate } from './evaluate';
import type { Engine } from './heuristic-budget';
import { applyOrNull, playOut } from './heuristic-sim';
import type { AgentWeights } from './weights';

/** The most sets of modes compared (a bound of the search, not a weight): "choose one or more" of five modes has 31. */
const MAX_SETS = 8;
/** Enough steps to pay for, aim and resolve one spell. */
const STEPS = 40;

const over = (s: GameState): boolean => s.result !== null || s.pending === null;

/** `state` after `action`, played on until the object the modes were chosen for has left the stack; null when refused. */
function resolved(
  state: GameState,
  d: ChooseModesDecision,
  action: Action,
  engine: Engine,
  abort: () => boolean,
): GameState | null {
  const policy = { engine, abort };
  const chosen = applyOrNull(state, d.seat, action, engine);
  if (chosen === null) return null;
  // The cast or activation is finished first (targets, payment): the object is then on the stack.
  const ready = playOut(
    chosen,
    d.seat,
    policy,
    (s) => over(s) || s.pending?.kind === 'priority',
    STEPS,
  );
  if (ready === null) return null;
  const depth = ready.stack.length;
  return playOut(ready, d.seat, policy, (s) => over(s) || s.stack.length < depth, STEPS);
}

export function chooseModesByOutcome(
  state: GameState | undefined,
  d: ChooseModesDecision,
  fallback: Action,
  engine: Engine,
  weights: AgentWeights,
  abort: () => boolean = () => false,
): Action {
  const asked = state?.pending;
  if (state === undefined || asked?.kind !== 'chooseModes' || asked.seat !== d.seat)
    return fallback;
  if (fallback.kind !== 'chooseModes' || d.sets.length < 2) return fallback;
  if (d.modes.every((m) => !m.legal || readsMode(m.text))) return fallback;
  const score = (action: Action): number | null => {
    const end = resolved(state, d, action, engine, abort);
    return end === null ? null : evaluate(engine.view(end, d.seat), d.seat, weights).score;
  };
  const measure = score(fallback);
  if (measure === null) return fallback;
  let best: Action = fallback;
  let bestScore = measure + weights.main.trickMargin;
  const given = JSON.stringify(fallback.modes);
  for (const modes of d.sets.slice(0, MAX_SETS)) {
    if (JSON.stringify(modes) === given) continue;
    const action: Action = { kind: 'chooseModes', modes: [...modes] };
    const value = score(action);
    if (value !== null && value > bestScore) {
      best = action;
      bestScore = value;
    }
  }
  return best;
}
