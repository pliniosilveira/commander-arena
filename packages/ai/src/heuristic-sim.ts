/**
 * Combat on a copy (M7c, PRIOR_ART 7.2 heuristic 3, D-163): plays a determinized sample forward through
 * the engine's own `applyAction`, so first strike, deathtouch, trample, lifelink, menace, indestructible
 * and every trigger are resolved by the rules code and never by an imitation in the AI. The sample is
 * never changed (`applyAction` is pure), so one sample serves every candidate of a decision.
 *
 * What the copy assumes about the seats that are not the agent: they pass priority (no tricks, no
 * spells) unless `policy.theirChoices` says otherwise, divide combat damage with the engine's default division,
 * attack as `policy.theirAttacks` says and block as `policy.blocks` says (neither without a policy). The agent attacks as `policy.attacks` says and blocks
 * as `policy.ownBlocks` says (neither without one). Every other decision (a trigger's targets, an
 * optional payment, ...) is answered by the casual handlers with a fixed draw, so a run is
 * deterministic. A run that the engine refuses at any point returns `null`: the caller drops that
 * candidate instead of guessing.
 */
import {
  type Action,
  type DeclareAttackersDecision,
  type DeclareBlockersDecision,
  type GameState,
  type GameView,
  handleDecision,
  type PendingDecision,
  type SeatId,
} from '@commander-arena/engine';
import { createCasualHandlers } from './casual-agent';
import { divideDamage } from './casual-damage';
import { chooseForcedAttack, isForcedAttack } from './forced-attacks';
import { type Budget, DIRECT, type Engine } from './heuristic-budget';

export interface SimPolicy {
  /** How the agent attacks. Without it, the agent does not attack. */
  readonly attacks?: (view: GameView, d: DeclareAttackersDecision) => Action;
  /** How a seat other than the agent attacks. Without it, the other seats do not attack. */
  readonly theirAttacks?: (view: GameView, d: DeclareAttackersDecision) => Action;
  /** How a seat other than the agent blocks. Without it, nothing blocks. */
  readonly blocks?: (view: GameView, d: DeclareBlockersDecision) => Action;
  /** How the agent blocks. Without it, the agent does not block. */
  readonly ownBlocks?: (view: GameView, d: DeclareBlockersDecision) => Action;
  /**
   * What a seat other than the agent does at a decision other than its attack and its blocks (`view` builds its
   * view, only when asked); null leaves it to the defaults. Without it, those seats pass and answer by the defaults.
   */
  readonly theirChoices?: (
    state: GameState,
    d: PendingDecision,
    view: () => GameView,
  ) => Action | null;
  /**
   * Asked before each engine step: when it says true the play-out is dropped (null), like a refused
   * action, so a candidate on a huge board cannot run past the decision's budget (D-164).
   */
  readonly abort?: () => boolean;
  /** The engine calls of the play-out: the decision's, counted in its budget (uncounted when absent). */
  readonly engine?: Engine;
}

/** The policy of a play-out inside a decision's budget: its calls are counted there and stop with it. */
export const within = (budget: Budget): Required<Pick<SimPolicy, 'abort' | 'engine'>> => ({
  abort: () => budget.over() !== null,
  engine: budget.engine,
});

/** Enough actions for any combat: priority passes, damage choices, a few triggers and payments. */
const MAX_STEPS = 120;

/** The combat phase is over, or the game is. */
export const combatOver = (s: GameState): boolean =>
  s.result !== null ||
  s.pending === null ||
  s.turn.phase !== 'combat' ||
  s.turn.step === 'endOfCombat';

/** The action the copy takes for the pending decision of any seat, or null when nothing is pending. */
function simAction(state: GameState, me: SeatId, policy: SimPolicy): Action | null {
  const d = state.pending;
  if (d === null) return null;
  if (d.seat !== me && policy.theirChoices !== undefined) {
    const chosen = policy.theirChoices(state, d, () =>
      (policy.engine ?? DIRECT).view(state, d.seat),
    );
    if (chosen !== null) return chosen;
  }
  if (d.kind === 'priority') return { kind: 'pass' };
  if (d.kind === 'assignDamage')
    return { kind: 'assignDamage', assignments: divideDamage(d.choices) };
  if (d.kind === 'declareAttackers') {
    // CR 508.1: another player takes part in the declaration (`attackingPlayer`, `chosenBy`): its own answer, whoever the policy attacks for.
    if (isForcedAttack(d)) {
      return (
        chooseForcedAttack((policy.engine ?? DIRECT).view(state, d.seat), d) ?? {
          kind: 'declareAttackers',
          attacks: [],
        }
      );
    }
    const attacks = d.seat === me ? policy.attacks : policy.theirAttacks;
    return attacks === undefined
      ? { kind: 'declareAttackers', attacks: [] }
      : attacks((policy.engine ?? DIRECT).view(state, d.seat), d);
  }
  if (d.kind === 'declareBlockers') {
    const blocks = d.seat === me ? policy.ownBlocks : policy.blocks;
    return blocks === undefined
      ? { kind: 'declareBlockers', blocks: [] }
      : blocks((policy.engine ?? DIRECT).view(state, d.seat), d);
  }
  const view = (policy.engine ?? DIRECT).view(state, d.seat);
  if (d.kind === 'payMana') return { kind: 'payAuto' };
  return handleDecision(
    d,
    createCasualHandlers(view, () => 0),
  );
}

/** Applies one action of `seat` (through `engine`, uncounted by default); null when the engine refuses it. */
export function applyOrNull(
  state: GameState,
  seat: SeatId,
  action: Action,
  engine: Engine = DIRECT,
): GameState | null {
  const applied = engine.apply(state, seat, action);
  return applied.ok ? applied.state : null;
}

/**
 * Plays `state` forward until `stop` holds (by default the end of combat) or `maxSteps` actions have
 * been taken. Returns the state reached, or null when the engine refused an action or the limit hit
 * before `stop` held.
 */
export function playOut(
  state: GameState,
  me: SeatId,
  policy: SimPolicy = {},
  stop: (s: GameState) => boolean = combatOver,
  maxSteps: number = MAX_STEPS,
): GameState | null {
  let current = state;
  for (let i = 0; i < maxSteps; i += 1) {
    if (stop(current)) return current;
    if (policy.abort?.() === true) return null;
    const seat = current.pending?.seat;
    let action: Action | null;
    try {
      action = simAction(current, me, policy);
    } catch {
      return null;
    }
    if (action === null || seat === undefined) return current;
    const next = applyOrNull(current, seat, action, policy.engine);
    if (next === null) return null;
    current = next;
  }
  return stop(current) ? current : null;
}

/** The first state in which `me` is asked `kind` again or the combat is over: used to answer a follow-up. */
export function answerFollowUps(
  state: GameState,
  me: SeatId,
  until: (s: GameState) => boolean,
  maxSteps: number = 12,
): GameState | null {
  let current = state;
  for (let i = 0; i < maxSteps; i += 1) {
    if (until(current)) return current;
    const d = current.pending;
    if (d === null || d.seat !== me || d.kind === 'priority') return current;
    const action = simAction(current, me, {});
    if (action === null) return current;
    const next = applyOrNull(current, me, action);
    if (next === null) return null;
    current = next;
  }
  return current;
}
