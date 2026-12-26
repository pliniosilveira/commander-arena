/**
 * The play-out of the turn planner (issue 624, phase 3): one LINE of the agent's turn played on a scenario
 * of the sample (`heuristic-threats.ts`) with the engine's own `applyAction`, through the rest of the
 * agent's turn and the next turn of every opponent, until the agent's next turn starts.
 *
 * Who decides on the copy:
 * - the opponents: the HeuristicAgent's own rules (`SimAgents.start`), with the look-ahead off: the inner
 *   agents get no sample and no budget of a decision, so they neither sample nor plan (the planner is the
 *   look-ahead). They cast from the hand the scenario dealt them and counter. They attack and block as the
 *   real agent does (issue 653: the opponents in play-outs are the stronger model), with the attack and block
 *   searches on the play-out's own state (`Inner`), never the real game's: each on a small budget of its own
 *   (`innerBudget`), its engine calls paid from the decision's through the play-out's counter, and with no
 *   look-ahead of its own, so a search inside a play-out plays the combat out and never starts a play-out;
 * - the agent, in the windows the line names (`Window`): the line's actions in order, each taken when the
 *   engine lists it and skipped otherwise; then `rest`: pass, or today's rules (the same inner agent);
 *   a land first in a main phase, as today (`planLand`). Removal the line holds is cast in an opponent's
 *   combat once the blockers are declared. Every other decision of the agent: today's rules, its modes chosen
 *   by what they do on the copy (`heuristic-modes.ts`), as at the real decision.
 *
 * With `record`, every decision of the agent in a window is written down with the board print of its view
 * (`heuristic-plan-print.ts`): the steps of a plan. The copy is never the real game: a refused action or
 * a budget that runs out drops the play-out (null).
 *
 * The HORIZON is how many turns of the agent the play-out goes through: 1 (the default) ends when the
 * agent's next turn starts; 2 plays that turn too, and the opponents' turn after it, and ends when the
 * agent's turn after that starts. A line's steps belong to the turn it was made in (round 0: that turn of
 * the agent and the opponents' turns until its next one): in a later round every decision of the agent is
 * today's rules and nothing is recorded, so a line that passes its main phases does not pass the next
 * turn's as well.
 */
import {
  type Action,
  type DecisionHandlers,
  type GameState,
  type GameView,
  handleDecision,
  type PendingDecision,
  type PriorityDecision,
  type SeatId,
} from '@commander-arena/engine';
import { withFace } from './casual-priority';
import { BestAnswer } from './heuristic-best-answer';
import { BOARD_BOUND, type Budget, type Engine } from './heuristic-budget';
import { planLand } from './heuristic-lands';
import { chooseModesByOutcome } from './heuristic-modes';
import { boardPrint } from './heuristic-plan-print';
import type { Answer, Line, PlanStep, Window } from './heuristic-plan-types';
import type { PlanCounter } from './heuristic-plan-work';
import { payHolding } from './heuristic-protect';
import { type TheirChoice, theirCasts } from './heuristic-their-casts';
import type { AgentWeights } from './weights';

export const MAIN_WINDOWS: readonly Window[] = ['main1', 'main2'];

/**
 * What a play-out gives an opponent's inner agent at one of its decisions: the play-out's state, which its
 * combat searches play on as their sample (built from the agent's sample, never the real game), and the
 * engine they make their calls through (`PlanCounter.inner`: counted in the decision's work).
 */
export interface Inner {
  readonly state: GameState;
  readonly engine: Engine;
}

/**
 * Inner HeuristicAgents (no sample, no planning): `start` gives a fresh one per seat for one play-out. With
 * `inner`, the agent's attack and block searches run on it (the opponents' decisions); without it, they answer
 * from the view (the agent's own seat).
 */
export interface SimAgents {
  readonly start: () => (
    seat: SeatId,
  ) => (view: GameView, inner?: Inner) => DecisionHandlers<Action>;
}

export interface PlayContext {
  readonly agents: SimAgents;
  readonly budget: Budget;
  readonly weights: AgentWeights;
  /**
   * The work of the planning (`heuristic-plan-work.ts`): every view and action of a play-out goes through it,
   * and what it has not kept is counted in the decision's budget; a play-out that runs past the budget's
   * limit (`Budget.over`) is dropped.
   */
  readonly work: PlanCounter;
  /** The answer the play-out's scenario put in an opponent's hand, used at its best (`heuristic-best-answer.ts`). */
  readonly answer?: Answer | null;
}

/** Enough actions for a turn of the agent and one turn of each opponent on a big board. */
const MAX_STEPS = 900;

/** The seat whose turn comes just before `me`'s (the opponent whose end step is the last before its turn). */
export function seatBefore(view: GameView, me: SeatId): SeatId {
  const living = view.seats.filter((s) => !s.hasLost || s.id === me).map((s) => s.id);
  const at = living.indexOf(me);
  return living[(at - 1 + living.length) % living.length] ?? me;
}

/** The window of a decision of `view.viewer`, or null when it is in none. */
export function windowOf(view: GameView, d: PendingDecision): Window | null {
  const me = view.viewer;
  // A declaration in which another player takes part (`attackingPlayer`, `chosenBy`, CR 508.1) is no window of the agent's own attack.
  if (d.kind === 'declareAttackers') {
    return view.activeSeat === me && d.attackingPlayer === undefined && d.chosenBy === undefined
      ? 'attack'
      : null;
  }
  if (d.kind !== 'priority' || view.stack.length > 0) return null;
  if (view.activeSeat === me) {
    if (view.step === 'precombatMain') return 'main1';
    if (view.step === 'postcombatMain') return 'main2';
    if (view.step === 'declareBlockers' && view.combat !== null) return 'afterBlocks';
    return null;
  }
  return view.step === 'end' && view.activeSeat === seatBefore(view, me) ? 'theirEnd' : null;
}

const same = (a: Action, o: PriorityDecision['options'][number]): boolean => {
  if (a.kind !== o.kind) return false;
  if (a.kind === 'castSpell' && o.kind === 'castSpell') {
    return (
      a.object === o.object &&
      a.alternative === o.alternative &&
      a.face === o.face &&
      a.fused === o.fused
    );
  }
  if (a.kind === 'activate' && o.kind === 'activate') {
    return a.object === o.object && a.abilityIndex === o.abilityIndex;
  }
  if (a.kind === 'playLand' && o.kind === 'playLand')
    return a.object === o.object && a.face === o.face;
  return a.kind === 'pass';
};

/** Whether the engine lists `action` for `d` (a priority option, or an attack its candidates allow). */
export function isListed(action: Action, d: PendingDecision): boolean {
  if (d.kind === 'priority') return d.options.some((o) => same(action, o));
  if (d.kind === 'declareAttackers' && action.kind === 'declareAttackers') {
    const going = new Set(action.attacks.map((a) => a.attacker));
    return (
      d.mustAttack.every((id) => going.has(id)) &&
      action.attacks.every((a) =>
        d.candidates.some(
          (c) =>
            c.attacker === a.attacker &&
            c.targets.some((t) => JSON.stringify(t) === JSON.stringify(a.target)),
        ),
      )
    );
  }
  return false;
}

/** The land today's rules play now in a main phase (null when none or when it waits for after combat). */
function landNow(view: GameView, d: PriorityDecision, weights: AgentWeights): Action | null {
  const land = planLand(view, d, weights);
  if (land === null || land.hold) return null;
  return { kind: 'playLand', object: land.play.obj.id, ...withFace(land.play.face) };
}

export type { Line, PlanStep, Window } from './heuristic-plan-types';

export interface PlayResult {
  readonly end: GameState;
  readonly steps: readonly PlanStep[];
}

/** A priority decision whose only options are passing and mana abilities. */
const onlyPass = (d: PendingDecision): boolean =>
  d.kind === 'priority' &&
  d.options.every((o) => o.kind === 'pass' || o.kind === 'activateAbility');

/** Whether the agent's priority now could be in a window (the cheap test of `windowOf`, on the state). */
function inWindow(state: GameState, me: SeatId): boolean {
  if (state.stack.length > 0) return false;
  const step = state.turn.step;
  if (state.turn.activeSeat === me) {
    return step === 'precombatMain' || step === 'postcombatMain' || step === 'declareBlockers';
  }
  return step === 'end';
}

/** Plays `line` on `state` for `me` to the start of its `horizon`th next turn (see the module comment). */
export function playLine(
  state: GameState,
  me: SeatId,
  line: Line,
  ctx: PlayContext,
  record: boolean,
  horizon = 1,
): PlayResult | null {
  const start = state.turn.number;
  // The round: how many turns of the agent have started since `start` (its extra turns count).
  let round = 0;
  let lastTurn = start;
  const used = new Map<string, number>();
  const steps: PlanStep[] = [];
  let fromLine = false;
  let current = state;
  const handlersOf = ctx.agents.start();
  const best =
    ctx.answer === undefined || ctx.answer === null
      ? null
      : new BestAnswer(ctx.answer, me, ctx.weights);
  const their = theirCasts(ctx.weights);
  for (let i = 0; i < MAX_STEPS * horizon; i += 1) {
    if (current.result !== null) return { end: current, steps };
    if (current.turn.activeSeat === me && current.turn.number > lastTurn) {
      lastTurn = current.turn.number;
      round += 1;
      if (round >= horizon) return { end: current, steps };
    }
    const why = ctx.budget.over();
    if (why !== null) {
      ctx.work.stop(why);
      return null;
    }
    ctx.work.step();
    const d = current.pending;
    if (d === null) return { end: current, steps };
    const seat = d.seat;
    // Nothing to do but pass (or tap mana, which no rule of the agent does by hand): pass without building a
    // view, the costliest part of a step on a big board. A recorded window of the agent still needs its print.
    if (onlyPass(d) && !(record && round === 0 && seat === me && inWindow(current, me))) {
      const passed = ctx.work.apply(current, seat, { kind: 'pass' });
      if (!passed.ok) return refused(passed.error, ctx);
      current = passed.state;
      continue;
    }
    // Issue 1152, step 3: the scenario's answer, used by its holder at the moment and on the target that hurt most.
    if (seat !== me && best !== null) {
      const over = (): boolean => ctx.budget.over() !== null;
      const answered = best.decide(current, d, ctx.work.inner(current), over);
      if (answered !== null) {
        const applied = ctx.work.apply(current, seat, answered);
        if (!applied.ok) return refused(applied.error, ctx);
        current = applied.state;
        continue;
      }
    }
    const view = ctx.work.view(current, seat);
    // An opponent's combat searches play on this state, their calls counted with the play-out's.
    const handlers =
      seat === me
        ? handlersOf(seat)(view)
        : handlersOf(seat)(view, { state: current, engine: ctx.work.inner(current) });
    let action: Action;
    try {
      if (seat !== me) {
        action = opponentAction(current, d, view, handlers, me, their);
      } else if (d.kind === 'payMana' && fromLine) {
        action = (line.reserve === null ? null : payHolding(view, d, line.reserve)) ?? {
          kind: 'payAuto',
        };
      } else if (d.kind === 'chooseModes') {
        action = chooseModesByOutcome(
          current,
          d,
          handleDecision(d, handlers),
          ctx.work.inner(current),
          ctx.weights,
          () => ctx.budget.over() !== null,
        );
      } else {
        const when = windowOf(view, d);
        const chosen =
          when === null ? null : lineAction(view, d, when, line, round, used, ctx.weights);
        if (chosen !== null) {
          action = chosen.action;
          fromLine = chosen.fromLine;
        } else {
          action =
            d.kind === 'priority'
              ? ((round === 0 ? heldRemoval(view, d, line) : null) ?? handleDecision(d, handlers))
              : handleDecision(d, handlers);
          if (d.kind === 'priority')
            fromLine =
              round === 0 &&
              action.kind === 'castSpell' &&
              line.holdRemoval.includes(action.object);
        }
        if (record && round === 0 && when !== null) {
          steps.push({
            when,
            action,
            expect: boardPrint(view),
            reserve: fromLine ? line.reserve : null,
          });
        }
      }
    } catch {
      return null;
    }
    const applied = ctx.work.apply(current, seat, action);
    if (!applied.ok) return refused(applied.error, ctx);
    current = applied.state;
  }
  ctx.work.stop('work');
  return null;
}

/**
 * An opponent's action in a play-out (issue 1152, step 5: only the moments that touch the agent's plan). At a
 * priority decision it plays by the opponents' quick casting rule (`theirCasts`: in its own main phase a land, then
 * a wipe when behind, removal, a creature), and passes otherwise: its answers to the agent come from the scenario
 * (`BestAnswer`), and the base scenario holds none. It attacks as the agent's attack search says, but only at the
 * agent (and the agent's planeswalkers): fights between other players are not played. Every other decision: the
 * inner agent's rules (its blocks, its targets, its choices).
 */
function opponentAction(
  state: GameState,
  d: PendingDecision,
  view: GameView,
  handlers: DecisionHandlers<Action>,
  me: SeatId,
  their: TheirChoice,
): Action {
  if (d.kind === 'priority') return their(state, d, () => view) ?? { kind: 'pass' };
  if (d.kind === 'targets') {
    const aimed = their(state, d, () => view);
    if (aimed !== null) return aimed;
  }
  const action = handleDecision(d, handlers);
  if (d.kind !== 'declareAttackers' || action.kind !== 'declareAttackers') return action;
  const atMe = action.attacks.filter((a) => {
    const t = a.target;
    return t.kind === 'player'
      ? t.seat === me
      : view.battlefield.find((o) => o.id === t.object)?.controller === me;
  });
  if (atMe.length === action.attacks.length) return action;
  const kept = { kind: 'declareAttackers' as const, attacks: atMe };
  return isListed(kept, d) ? kept : action;
}

/**
 * A play-out whose action the engine refused is dropped; one refused because its board is past the bound of
 * the search (`BOARD_BOUND`) is a cut by the work (`PlanCounter.bound`), and the planning keeps what it scored.
 */
function refused(error: string, ctx: PlayContext): null {
  if (error === BOARD_BOUND) ctx.work.bound();
  return null;
}

/** The agent's action in a window of the line, or null for today's rules. */
function lineAction(
  view: GameView,
  d: PendingDecision,
  when: Window,
  line: Line,
  round: number,
  used: Map<string, number>,
  weights: AgentWeights,
): { action: Action; fromLine: boolean } | null {
  if (d.kind !== 'priority') return null;
  if (MAIN_WINDOWS.includes(when)) {
    const land = landNow(view, d, weights);
    if (land !== null) return { action: land, fromLine: false };
  }
  // The line speaks for the turn it was made in only; later the agent plays by today's rules.
  if (round > 0) return null;
  const acts = line.acts[when] ?? [];
  const key = `${round}:${when}`;
  for (let i = used.get(key) ?? 0; i < acts.length; i += 1) {
    const a = acts[i] as Action;
    if (!isListed(a, d)) continue;
    used.set(key, i + 1);
    return { action: a, fromLine: true };
  }
  used.set(key, acts.length);
  return (line.rest[when] ?? 'today') === 'pass'
    ? { action: { kind: 'pass' }, fromLine: false }
    : null;
}

/** Held removal, cast in an opponent's combat once the blockers are declared and the stack is empty. */
function heldRemoval(view: GameView, d: PriorityDecision, line: Line): Action | null {
  if (
    line.holdRemoval.length === 0 ||
    view.activeSeat === view.viewer ||
    view.step !== 'declareBlockers' ||
    view.combat === null ||
    view.stack.length > 0
  ) {
    return null;
  }
  for (const id of line.holdRemoval) {
    const cast: Action = { kind: 'castSpell', object: id };
    if (isListed(cast, d)) return cast;
  }
  return null;
}
