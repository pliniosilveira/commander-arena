// The core of tools/ai/plan-compare.ts: where its positions come from, and how one turn plan is judged.
//
// A position is the first priority of a seat's own first main phase with a real choice, the moment the Claude opponent asks its
// planner for the turn plan (`PlannedAgent.maybePlan`, reason `main`). Positions come from games two HeuristicAgents play against
// each other (free, as many as wanted), or from the games of a "Share my games" file (the AI seats of games a person played).
//
// A plan is judged the way tools/ai/human-compare-playout.ts judges a move: on `samples` copies of the position as the seat saw it
// (`determinize(state, seat, createRng(k))`: its own cards stay, what it could not see is dealt again), the seat follows the plan for
// its turn through a PlannedAgent, then a HeuristicAgent plays every seat for `horizon` turns or to the end of the game. Copy k is the
// same for every plan of a position, so two plans are compared on paired copies. No plan (`null`) is the offline AI: the HeuristicAgent
// plays the turn itself.
//
// What the play-out leaves out, the same for every plan: later calls. A soft trigger keeps the plan (the checker would mostly say
// "holds"); a hard trigger (a planned step is illegal) drops it and the HeuristicAgent finishes the turn, where the game would ask the
// planner again. So a plan is judged as written. Logical clock: the result replays exactly.

import {
  type CheckReply,
  DEFAULT_BUDGET_MS,
  evaluate,
  HeuristicAgent,
  hasRealChoice,
  type KnownDecklist,
  opponentsOf,
  type PlanAdvisor,
  PlannedAgent,
  type PlanReply,
  type PlanRequest,
  type PlanSummary,
  summarize,
} from '@commander-arena/ai';
import { HISTORY_HUMAN_SEAT, type HistoryGame } from '@commander-arena/cards';
import {
  applyAction,
  createGame,
  createRng,
  type DeckConfig,
  determinize,
  type GameState,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { rebuildDecks } from './human-compare-core.ts';
import type { MoveOutcome } from './human-compare-playout.ts';

const MAX_ACTIONS = 8000;
/** A self-play game stops giving positions here: later boards are rare in real games and slow to play out. */
const MAX_TURN = 30;

export interface Position {
  /** Where it comes from, for the report: the game, the turn, the seat. */
  readonly label: string;
  readonly state: GameState;
  readonly seat: SeatId;
  /** Every seat's initial decklist (A31: the planner may know the opponents'). */
  readonly decklists: readonly KnownDecklist[];
}

/** Each seat's initial decklist, card names with counts (as the web host hands them to the agent). */
export function decklistsOf(decks: readonly DeckConfig[]): KnownDecklist[] {
  return decks.map((deck, seat) => {
    const counts = new Map<string, number>();
    for (const card of deck.cards) counts.set(card.name, (counts.get(card.name) ?? 0) + 1);
    return { seat, cards: [...counts].map(([name, count]) => ({ name, count })) };
  });
}

/** True when `state` is where the Claude opponent of `seat` would ask for its turn plan, for the first time this turn. */
function isPlanMoment(state: GameState, seen: Set<string>): SeatId | null {
  const pending = state.pending;
  if (pending === null || pending.kind !== 'priority') return null;
  const seat = pending.seat;
  if (state.turn.activeSeat !== seat || state.turn.step !== 'precombatMain') return null;
  if (state.stack.length > 0) return null;
  const key = `${state.turn.number}:${seat}`;
  if (seen.has(key)) return null;
  const view = getView(state, seat);
  if (view.pending === null || !hasRealChoice(view, view.pending)) return null;
  seen.add(key);
  return seat;
}

/** The plan moments of one game of two HeuristicAgents, in order. */
export async function selfPlayPositions(
  decks: readonly DeckConfig[],
  seed: number,
  name: string,
  maxTurn: number = MAX_TURN,
): Promise<Position[]> {
  let state = createGame({ seed, decks: [...decks] }).state;
  const agents = state.seats.map((_, seat) => new HeuristicAgent({ seed: 1000 * seed + seat }));
  const decklists = decklistsOf(decks);
  const seen = new Set<string>();
  const out: Position[] = [];
  let clock = 0;
  for (let i = 0; i < MAX_ACTIONS; i += 1) {
    if (state.result !== null || state.pending === null || state.turn.number > maxTurn) break;
    const planner = isPlanMoment(state, seen);
    if (planner !== null) {
      out.push({
        label: `${name}, turn ${state.turn.number}, seat ${planner}`,
        state,
        seat: planner,
        decklists,
      });
    }
    const seat = state.pending.seat;
    const view = getView(state, seat);
    const agent = agents[seat];
    if (view.pending === null || agent === undefined) break;
    const real = state;
    const action = await agent.decide(view, view.pending, {
      budgetMs: DEFAULT_BUDGET_MS,
      now: () => clock,
      sample: (s) => determinize(real, seat, createRng(s)),
    });
    clock += 1;
    const applied = applyAction(state, seat, action);
    if (!applied.ok) break;
    state = applied.state;
  }
  return out;
}

/** The plan moments of the AI seats of a recorded game, in order; throws, saying why, when the game does not replay. */
export async function recordedPositions(game: HistoryGame, name: string): Promise<Position[]> {
  const decks = await rebuildDecks(game);
  let state = createGame({
    seed: game.seed,
    decks,
    settings: { freeFirstMulligan: game.freeMulligan },
    ...(game.emblems.length === 0 ? {} : { startingEmblems: game.emblems }),
  }).state;
  const decklists = decklistsOf(decks);
  const seen = new Set<string>();
  const out: Position[] = [];
  for (const [index, step] of game.actions.entries()) {
    const planner = isPlanMoment(state, seen);
    if (planner !== null && planner !== HISTORY_HUMAN_SEAT) {
      out.push({
        label: `${name}, turn ${state.turn.number}, seat ${planner}`,
        state,
        seat: planner,
        decklists,
      });
    }
    const applied = applyAction(state, step.seat, step.action);
    if (!applied.ok) {
      throw new Error(
        `action ${index} (seat ${step.seat}, ${step.action.kind}) was refused: ${applied.error}`,
      );
    }
    state = applied.state;
  }
  return out;
}

/** `count` of `all`, evenly spread and in order (all of them when there are no more). */
export function spread<T>(all: readonly T[], count: number): T[] {
  if (count >= all.length) return [...all];
  if (count <= 0) return [];
  const out: T[] = [];
  for (let i = 0; i < count; i += 1) {
    const item = all[Math.floor(((i + 0.5) * all.length) / count)];
    if (item !== undefined) out.push(item);
  }
  return out;
}

/**
 * What the planner is sent at a position: the seat's summary, with the opponents' decklists and deck profiles. The profiles are
 * read on a copy of the game as the seat may see it, as the game reads them (`PlannedAgent`); only an arm with `+profile` sends them.
 */
export function summaryOf(position: Position): PlanSummary {
  const view = getView(position.state, position.seat);
  const copy = determinize(position.state, position.seat, createRng(0));
  return summarize(view, view.pending, position.decklists, opponentsOf(copy, position.seat));
}

/** What makes a position simple or hard to plan, for a rule that would route it to a cheaper or a stronger model. */
export interface Features {
  readonly turn: number;
  /** The round: the turn counted once for every seat (turn 7 of two players is round 4). */
  readonly round: number;
  /** Lethal is in range this turn, for the seat or against it, by the rule that calls the escalation model (`lethalOnBoard`). */
  readonly lethal: boolean;
  /** The plays legal now (lands, spells, abilities). */
  readonly legal: number;
  /** The spells among them. */
  readonly spells: number;
  /** The seat's creatures that could attack: untapped and not summoning sick. */
  readonly attackers: number;
  /** Everything on the battlefield. */
  readonly permanents: number;
}

export function featuresOf(summary: PlanSummary, lethal = false): Features {
  const seats = Math.max(1, summary.seats.length);
  return {
    turn: summary.turn,
    round: Math.ceil(summary.turn / seats),
    lethal,
    legal: summary.legalNow.length,
    spells: summary.legalNow.filter((l) => l.startsWith('cast ')).length,
    attackers: summary.battlefield.filter(
      (o) => o.controller === summary.you && o.pt !== null && !o.tapped && !o.sick,
    ).length,
    permanents: summary.battlefield.length,
  };
}

/** The advisor of a play-out: the plan under test for the turn plan, once; no other plan; every check holds. */
class FixedAdvisor implements PlanAdvisor {
  private given = false;
  private readonly raw: unknown;
  constructor(raw: unknown) {
    this.raw = raw;
  }

  async plan(request: PlanRequest): Promise<PlanReply> {
    if (this.given || request.reason !== 'main') {
      return {
        ok: false,
        failure: 'unavailable',
        message: 'a play-out has the one plan under test',
        model: null,
      };
    }
    this.given = true;
    return { ok: true, plan: this.raw, model: 'plan-under-test' };
  }

  async check(): Promise<CheckReply> {
    return { ok: true, holds: true, reason: 'a play-out keeps the plan', model: 'plan-under-test' };
  }
}

export interface PlanOutcome extends MoveOutcome {
  /**
   * Whether the plan broke during the turn on the first copy: a later step was not legal when its turn came, or used an object that
   * was gone (the game would ask the planner again, a call the plan cost). Null for no plan, or a plan that was not accepted.
   */
  readonly broke: boolean | null;
  /**
   * Whether the PlannedAgent took the plan: false when it is not a plan, names an object the seat cannot see, or its first step
   * matches no legal play. The game then asks again; the play-out lets the HeuristicAgent play the turn. Null for no plan.
   */
  readonly accepted: boolean | null;
}

/** The plan (the model's raw JSON, or null for the offline AI) played out on copies 1..samples of the position. */
export async function playPlan(
  position: Position,
  plan: unknown | null,
  samples: number,
  horizon: number,
): Promise<PlanOutcome> {
  const { state, seat } = position;
  const results: number[] = [];
  const scores: number[] = [];
  const start = state.turn.number;
  const stop = start + horizon;
  let accepted: boolean | null = null;
  let broke: boolean | null = null;
  for (let k = 1; k <= samples; k += 1) {
    let current = determinize(state, seat, createRng(k));
    const agents = current.seats.map((_, s) => new HeuristicAgent({ seed: 1000 * k + s }));
    const executor = agents[seat];
    if (executor === undefined) throw new Error(`the position has no seat ${seat}`);
    const planned =
      plan === null
        ? null
        : new PlannedAgent({
            executor,
            advisor: new FixedAdvisor(plan),
            decklists: position.decklists,
          });
    let clock = 0;
    for (let i = 0; i < MAX_ACTIONS; i += 1) {
      if (current.result !== null || current.turn.number > stop) break;
      const pending = current.pending;
      if (pending === null) break;
      const deciding = pending.seat;
      const view = getView(current, deciding);
      // The plan is the seat's for its turn; from the next turn on the HeuristicAgent plays it, as it plays the others.
      const agent =
        deciding === seat && planned !== null && current.turn.number === start
          ? planned
          : agents[deciding];
      if (view.pending === null || agent === undefined) break;
      const real = current;
      const action = await agent.decide(view, view.pending, {
        budgetMs: DEFAULT_BUDGET_MS,
        now: () => clock,
        sample: (s) => determinize(real, deciding, createRng(s)),
      });
      clock += 1;
      const applied = applyAction(current, deciding, action);
      if (!applied.ok) break;
      current = applied.state;
    }
    if (planned !== null && k === 1) {
      const notes = planned.drainNotes();
      accepted = notes.some((n) => n.kind === 'plan');
      broke = accepted
        ? notes.some(
            (n) =>
              n.kind === 'trigger' &&
              (n.trigger.rule === 'step-illegal' || n.trigger.rule === 'object-gone'),
          )
        : null;
    }
    const r = current.result;
    results.push(r?.kind === 'win' ? (r.winner === seat ? 1 : 0) : 0.5);
    scores.push(evaluate(getView(current, seat), seat).score);
  }
  return { results, scores, accepted, broke };
}

/** What a plan does, without its words: two plans with the same steps, responses and blocks play the same. */
export function planKey(plan: unknown): string | null {
  if (typeof plan !== 'object' || plan === null) return null;
  const p = plan as { steps?: unknown; responses?: unknown; blocks?: unknown };
  return JSON.stringify([p.steps ?? [], p.responses ?? [], p.blocks ?? []]);
}
