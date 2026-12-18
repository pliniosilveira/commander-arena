/**
 * The opponents' best answers in the turn planner's play-outs (issue 1152, step 3). A threat scenario puts one card
 * in one opponent's hand (`Scenario.answer`: a counterspell, a wipe, removal, a trick). Instead of leaving it to
 * that opponent's casting rules, the agent imagines the opponent's best use of it: at each moment the card fits
 * (below), the opponent casts it, on the target, when that hurts the agent most, judged by the quick board score
 * (`evaluate`) of where the moment ends.
 *
 * THE MOMENTS. A counterspell: the agent's spell on top of the stack. A trick: once blockers are declared in a combat
 * of the agent's, the stack empty. Removal: the stack empty, in the holder's own main phase or the agent's end step.
 * A wipe: the stack empty, in the holder's own main phase. A creature (late, flash, threat) is cast by the
 * opponents' rule (`heuristic-their-casts.ts`): its best use is to be on the battlefield.
 *
 * THE JUDGE. Each way to cast the card (each legal choice of targets, the agent's permanents first, at most
 * `MAX_TARGETS`) is played on a copy until the stack is empty and, in a combat, until combat damage is dealt
 * (`resolveQuick`), and so is passing. The best cast is the one that leaves the agent's score lowest; it is made
 * when it leaves the holder better off than passing (the holder's own score, so it never wipes its own bigger board)
 * and the agent worse off. Myopic on purpose: the opponent uses its answer on the first thing worth it, so the
 * agent's line that casts a lesser spell first draws a counterspell out and the big one then resolves (baiting).
 *
 * Each moment is judged once (the turn, the step and the top of the stack): an answer kept at a moment is not judged
 * again at the next priority stop of the same moment.
 *
 * THE TABLE. With three seats or more, the answer is aimed at the agent only when the agent is the holder's biggest
 * danger (`threatsOf` of the evaluator, from the holder's seat); otherwise the holder keeps it for someone else and
 * the play-out goes on as if it held nothing relevant.
 *
 * Every engine call goes through the play-out's engine (`PlanCounter.inner`), so a pool of workers replays it.
 */
import {
  type Action,
  type GameState,
  type GameView,
  legalActionsForDecision,
  type PendingDecision,
  type SeatId,
} from '@commander-arena/engine';
import { evaluate, threatsOf } from './evaluate';
import type { Engine } from './heuristic-budget';
import { combatOver, playOut } from './heuristic-sim';
import type { Answer } from './heuristic-threats';
import type { AgentWeights } from './weights';

/** The most choices of targets the judge tries for one cast (a bound of the search, not a weight). */
export const MAX_TARGETS = 6;

/** How much the holder must gain by casting, in evaluator points (a bound, not a weight: a tie is no reason). */
const EPSILON = 0.05;

/** The answer of one play-out: the opponent's best use of `answer`, remembered between its decisions. */
export class BestAnswer {
  private readonly answer: Answer;
  private readonly me: SeatId;
  private readonly weights: AgentWeights;
  /** The targets chosen for the cast the judge made, given at the targets decision that follows it. */
  private targets: Action | null = null;
  private done = false;
  /** The moments judged already (`momentKey`): each is judged once, so a kept answer costs one judgement a moment. */
  private readonly judged = new Set<string>();

  constructor(answer: Answer, me: SeatId, weights: AgentWeights) {
    this.answer = answer;
    this.me = me;
    this.weights = weights;
  }

  /**
   * The holder's action at `d` on `state`, or null for the play-out's other rules. `over` is the play-out's budget
   * check: the judgement stops (null) as soon as it says so, and the play-out then stops at its next step.
   */
  decide(
    state: GameState,
    d: PendingDecision,
    engine: Engine,
    over: () => boolean = () => false,
  ): Action | null {
    const a = this.answer;
    if (d.seat !== a.seat) return null;
    if (d.kind === 'targets' && d.source === a.object && this.targets !== null) {
      const chosen = this.targets;
      this.targets = null;
      return legalActionsForDecision(d).some((o) => JSON.stringify(o) === JSON.stringify(chosen))
        ? chosen
        : null;
    }
    if (this.done || d.kind !== 'priority') return null;
    if (state.objects[a.object]?.zone !== 'hand' || !this.moment(state)) return null;
    const casts = d.options.filter((o) => o.kind === 'castSpell' && o.object === a.object);
    if (casts.length === 0) return null;
    const key = momentKey(state);
    if (this.judged.has(key)) return null;
    this.judged.add(key);
    const holderView = engine.view(state, a.seat);
    if (!this.aimedAtMe(holderView)) return null;
    const passing = engine.apply(state, a.seat, { kind: 'pass' });
    const pass = passing.ok ? resolveQuick(passing.state, a.seat, engine, over) : null;
    if (pass === null) return null;
    const passed = this.scores(pass, engine);
    let best: { action: Action; targets: Action | null; mine: number } | null = null;
    for (const cast of casts) {
      for (const way of this.waysToCast(state, cast as Action, engine)) {
        if (over()) return null;
        const end = resolveQuick(way.state, a.seat, engine, over);
        if (end === null) continue;
        const s = this.scores(end, engine);
        if (s.holder <= passed.holder + EPSILON || s.mine >= passed.mine - EPSILON) continue;
        if (best === null || s.mine < best.mine)
          best = { action: cast as Action, targets: way.targets, mine: s.mine };
      }
    }
    if (best === null) return null;
    this.done = true;
    this.targets = best.targets;
    return best.action;
  }

  /** Whether `state` is a moment the answer's kind fits (see the module comment). */
  private moment(state: GameState): boolean {
    const me = this.me;
    const holder = this.answer.seat;
    const top = state.stack[state.stack.length - 1];
    const step = state.turn.step;
    const main = step === 'precombatMain' || step === 'postcombatMain';
    switch (this.answer.kind) {
      case 'counter':
        return top !== undefined && state.objects[top]?.controller === me;
      case 'trick':
        return (
          state.stack.length === 0 &&
          step === 'declareBlockers' &&
          (state.turn.activeSeat === me || state.turn.activeSeat === holder)
        );
      case 'removal':
        return (
          state.stack.length === 0 &&
          ((main && state.turn.activeSeat === holder) ||
            (step === 'end' && state.turn.activeSeat === me))
        );
      case 'wipe':
        return state.stack.length === 0 && main && state.turn.activeSeat === holder;
      default:
        return false;
    }
  }

  /** With two seats always; with more, only when the agent is the holder's biggest danger. */
  private aimedAtMe(holderView: GameView): boolean {
    const scores = threatsOf(holderView, this.answer.seat, this.weights);
    if (scores.size < 2) return true;
    const mine = scores.get(this.me) ?? Number.NEGATIVE_INFINITY;
    return [...scores.values()].every((v) => v <= mine);
  }

  /** The agent's score and the holder's own on `state`. */
  private scores(state: GameState, engine: Engine): { mine: number; holder: number } {
    return {
      mine: evaluate(engine.view(state, this.me), this.me, this.weights).score,
      holder: evaluate(engine.view(state, this.answer.seat), this.answer.seat, this.weights).score,
    };
  }

  /**
   * The states after casting with `cast`: for a spell that targets, one for each choice of targets (the agent's
   * permanents first, at most `MAX_TARGETS`), with the targets it chose; otherwise the one after the cast.
   */
  private waysToCast(
    state: GameState,
    cast: Action,
    engine: Engine,
  ): { state: GameState; targets: Action | null }[] {
    const holder = this.answer.seat;
    const after = engine.apply(state, holder, cast);
    if (!after.ok) return [];
    const d = after.state.pending;
    if (d === null || d.kind !== 'targets' || d.source !== this.answer.object)
      return [{ state: after.state, targets: null }];
    const ours = new Set(
      engine
        .view(after.state, holder)
        .battlefield.filter((o) => o.controller === this.me)
        .map((o) => o.id),
    );
    const mine = (o: Action): boolean =>
      o.kind === 'chooseTargets' && o.targets.some((t) => t.kind === 'object' && ours.has(t.id));
    const options = legalActionsForDecision(d).filter((o) => o.kind === 'chooseTargets');
    const ordered = [...options.filter(mine), ...options.filter((o) => !mine(o))].slice(
      0,
      MAX_TARGETS,
    );
    return ordered.flatMap((o) => {
      const aimed = engine.apply(after.state, holder, o);
      return aimed.ok ? [{ state: aimed.state, targets: o }] : [];
    });
  }
}

/** One moment: the turn, the step, and the object on top of the stack (each spell of the agent's is a moment). */
const momentKey = (state: GameState): string =>
  `${state.turn.number}:${state.turn.step}:${state.stack[state.stack.length - 1] ?? ''}`;

/**
 * Where a moment ends (see THE JUDGE): `state` played on until the stack is empty and, in a combat, until its damage
 * is dealt, every seat passing and answering by the defaults. Null when the budget ran out (`over`).
 */
export function resolveQuick(
  state: GameState,
  seat: SeatId,
  engine: Engine,
  over: () => boolean = () => false,
): GameState | null {
  const inCombat = state.turn.phase === 'combat';
  return playOut(state, seat, { engine, abort: over }, (s) =>
    s.result !== null || s.pending === null
      ? true
      : inCombat
        ? combatOver(s)
        : s.stack.length === 0,
  );
}
