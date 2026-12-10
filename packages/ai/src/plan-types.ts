/**
 * The types of a turn plan written by an outside planner (the Claude opponent, issue 624) and followed by
 * `PlannedAgent` (`planned-agent.ts`). The planner is injected: this package never reaches a network, it only
 * asks the `PlanAdvisor` it was given and checks what comes back (`plan-schema.ts`). Every object is named by
 * the id the summary gave it (`plan-summary.ts`), never by a name alone.
 */
import type { SeatId } from '@commander-arena/engine';
import type { PlanSummary, SummaryObject } from './plan-summary';

/** What one step of a plan does. `attack` with no attacks says "do not attack"; `holdMana` passes in a main phase. */
export type StepAction = 'playLand' | 'cast' | 'activate' | 'attack' | 'holdMana';

/** A target: an object id, the word `trigger` (the opponent's spell or ability a response answers), or a player seat. */
export interface PlanTarget {
  readonly object: string | null;
  readonly player: number | null;
}

/** One attacker and what it attacks: a player seat, or a planeswalker or battle by id. */
export interface PlanAttack {
  readonly attacker: string;
  readonly player: number | null;
  readonly permanent: string | null;
}

export interface PlanStep {
  readonly action: StepAction;
  /** The card to play or cast, or the permanent whose ability is activated. Null for `attack` and `holdMana`. */
  readonly object: string | null;
  /** The ability index of `activate`, as the summary's legal list gives it. Null otherwise. */
  readonly ability: number | null;
  readonly targets: readonly PlanTarget[];
  /** The modes of a modal spell, by index. Empty when it has none or the follower may choose. */
  readonly modes: readonly number[];
  /** The value of X, or null. */
  readonly x: number | null;
  /** With `attack`: the attackers. */
  readonly attacks: readonly PlanAttack[];
}

/** When a conditional response fires: the opponent's spell or ability on top of the stack. */
export type ResponseWhen =
  | 'opponentTargetsMyPermanent'
  | 'opponentTargetsMe'
  | 'opponentCastsSpell';

export interface PlanResponse {
  readonly when: ResponseWhen;
  /** With `opponentTargetsMyPermanent`: only when it targets this permanent (by id). Null: any of mine. */
  readonly about: string | null;
  /** Only when the spell's name or text contains this (any case), such as "destroy all". Null: any. */
  readonly textContains: string | null;
  readonly action: 'cast' | 'activate';
  readonly object: string;
  readonly ability: number | null;
  readonly targets: readonly PlanTarget[];
}

/** A planned block. `attacker` is an id, or the word `biggest`: the attacker of greatest power this blocker can block. */
export interface PlanBlock {
  readonly blocker: string;
  readonly attacker: string;
}

export interface Plan {
  /** One or two sentences, shown in the game log. */
  readonly rationale: string;
  readonly steps: readonly PlanStep[];
  readonly responses: readonly PlanResponse[];
  readonly blocks: readonly PlanBlock[];
}

/** Why a plan is asked for: the three scheduled points of a turn, or a replan trigger. */
export type PlanReason = 'main' | 'postCombat' | 'defense' | 'replan';

/**
 * The three tiers of the advisor: `checker` answers "does the plan still hold?" for a soft trigger, `planner`
 * writes and updates plans, `escalation` writes a plan when the rule of `plan-escalation.ts` says so. The web
 * app maps each role to a model (by default Haiku, Sonnet and Opus; or one model for all three).
 */
export type ModelRole = 'checker' | 'planner' | 'escalation';

export interface PlanRequest {
  /** `checker` for a simple defensive plan (`defenseTier`): the cheap model writes it. */
  readonly role: ModelRole;
  readonly seat: SeatId;
  readonly reason: PlanReason;
  /** For a replan: what changed (the trigger, in words). Null otherwise. */
  readonly trigger: string | null;
  /** For an escalation: why (`plan-escalation.ts`). Null otherwise. */
  readonly escalation: string | null;
  readonly summary: PlanSummary;
  /** The plan being replaced, if any. */
  readonly previous: Plan | null;
}

export interface CheckRequest {
  readonly role: 'checker';
  readonly seat: SeatId;
  readonly summary: PlanSummary;
  /** The plan in force (the planner's, with the patches applied since). */
  readonly plan: Plan;
  /** What changed since the plan was made, in words. */
  readonly change: string;
  /** The plan as the planner last made it, so the checker can weigh how far the patches drifted (issue 747). */
  readonly original?: Plan | null;
  /** The patches applied since, oldest first, each with the triggers that caused it. */
  readonly adjustments?: readonly AdjustRecord[];
}

/** One "adjust" of the checker that was applied (`plan-patch.ts`). */
export interface AdjustRecord {
  readonly trigger: string;
  readonly patch: unknown;
  readonly reason: string;
}

/** Why a call gave no usable answer. `no-match`: a plan whose first step matched no legal action. */
export type AdvisorFailure =
  /** No call went out: the turn's cap of calls or of failed calls was reached, or a backoff is running. */
  'limit' | 'error' | 'timeout' | 'refusal' | 'invalid' | 'unavailable' | 'no-match';

/** A planner's answer. `plan` is the raw JSON the model returned: the agent validates it. */
export type PlanReply =
  | {
      readonly ok: true;
      readonly plan: unknown;
      readonly model: string;
      readonly usage?: TokenUsage;
    }
  | {
      readonly ok: false;
      readonly failure: AdvisorFailure;
      readonly message: string;
      readonly model: string | null;
      readonly usage?: TokenUsage;
    };

export type CheckReply =
  | {
      readonly ok: true;
      /** True for "holds". False with a `patch` is "adjust" (`plan-patch.ts`); false without one is "update". */
      readonly holds: boolean;
      readonly reason: string;
      readonly model: string;
      readonly usage?: TokenUsage;
      /** The raw patch of an "adjust", which the agent checks. */
      readonly patch?: unknown;
      /** The checker's one-line note on how far the plan has drifted from the planner's (issue 747). */
      readonly drift?: string;
    }
  | {
      readonly ok: false;
      readonly failure: AdvisorFailure;
      readonly message: string;
      readonly model: string | null;
      readonly usage?: TokenUsage;
    };

/** The tokens of one call, when it reached the API (the call log, issue 624). */
export interface TokenUsage {
  readonly input: number;
  /** Output tokens, thinking included (the API's `output_tokens` counts the thinking, billed as output). */
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  /** True for a call the client gave up on: the API returned no usage, so these are estimates. */
  readonly estimated?: boolean;
}

/** One call to the advisor, for the call log of the game record. */
export interface CallRecord {
  readonly turn: number;
  readonly step: string;
  /** `plan` at a scheduled point, `replan` after a trigger, `check` for a soft trigger. */
  readonly kind: 'plan' | 'replan' | 'check' | 'mulligan';
  readonly role: ModelRole;
  /** The scheduled point (`main`, `postCombat`, `defense`) or `replan`/`check`. */
  readonly reason: string;
  /** What changed, for a replan or a check: every trigger it covers, in words. */
  readonly trigger: string | null;
  readonly model: string | null;
  /** For a check that answered. */
  readonly verdict?: 'holds' | 'adjust' | 'update';
  readonly verdictReason?: string;
  /** The checker's note on the plan's drift. */
  readonly drift?: string;
  /** For a plan: its rationale (for after the game, never shown during it). */
  readonly rationale?: string;
  /** For a mulligan: Claude's raw answer (decision, bottom cards, reason). */
  readonly answer?: unknown;
  /** For an adjust: the patch as the checker wrote it, and whether it was applied or refused (and why). */
  readonly patch?: unknown;
  readonly patchOutcome?: 'applied' | 'refused';
  readonly patchError?: string;
  /** The wait, by the context's clock. */
  readonly latencyMs: number;
  /**
   * When the call started, by the context's clock. Anthropic's prompt cache lives five minutes from the start of the
   * call that last wrote or read it, so the starts tell whether a call came after a gap that long.
   */
  readonly startedMs?: number;
  readonly usage: TokenUsage | null;
  /** `ok`, or why the call gave nothing usable. */
  readonly outcome: 'ok' | AdvisorFailure;
}

/**
 * What happened to a soft trigger (`plan-triggers.ts`), for tuning: `batched` waits for the next decision with a
 * real choice; `checked` went to the checker with the others pending then; `skipped` needed no call (the seat had no
 * response to make); `limit` met the turn's cap of checks; `replanned` is a hard trigger that went to the planner.
 */
export interface TriggerRecord {
  readonly turn: number;
  readonly step: string;
  readonly rule: string;
  readonly text: string;
  readonly outcome: 'batched' | 'checked' | 'skipped' | 'limit' | 'replanned';
  readonly reason: string;
}

/** The injected advisor. Every call must resolve, never reject; the agent treats a rejection as `error` all the same. */
export interface PlanAdvisor {
  plan(request: PlanRequest): Promise<PlanReply>;
  check(request: CheckRequest): Promise<CheckReply>;
  /** The mulligan decision of the seat (`plan-mulligan.ts`). Absent: the executor decides it. */
  mulligan?(request: MulliganRequest): Promise<MulliganReply>;
}

export interface MulliganRequest {
  readonly seat: number;
  readonly hand: readonly SummaryObject[];
  readonly commanders: readonly SummaryObject[];
  /** The seat's own decklist (it knows its own deck), card names with counts. */
  readonly decklist: readonly string[];
  /** Mulligans taken so far. */
  readonly mulligans: number;
  /** Cards a keep now puts on the bottom of the library (the engine's count). */
  readonly bottomIfKeep: number;
  /** Cards a keep after one more mulligan would put on the bottom. */
  readonly bottomAfterNext: number;
  readonly canMulligan: boolean;
  readonly freeFirstMulligan: boolean;
  /** The seat that plays first. */
  readonly startingSeat: number;
}

export type MulliganReply =
  | {
      readonly ok: true;
      readonly answer: unknown;
      readonly model: string;
      readonly usage?: TokenUsage;
    }
  | {
      readonly ok: false;
      readonly failure: AdvisorFailure;
      readonly message: string;
      readonly model: string | null;
      readonly usage?: TokenUsage;
    };

/**
 * Who decides for the seat, as the page shows it: `idle` before the first plan, `claude` while a valid plan made by
 * that role and model is followed, `offline` once a call failed or a plan could not be used (the HeuristicAgent then
 * decides) until a plan is made again. Decisions a plan never covers (mana payment, trigger order) change nothing.
 * Waiting on a call is the page's own state (it sees the call in flight).
 */
export type AdvisorStatus =
  | { readonly mode: 'idle' }
  | { readonly mode: 'claude'; readonly role: ModelRole; readonly model: string }
  | { readonly mode: 'offline'; readonly failure: AdvisorFailure; readonly detail: string }
  /**
   * The turn's cap of calls was reached: no failure, the connection is fine. The plan in force (if any) is still
   * followed; what it does not cover goes to the HeuristicAgent until the next turn.
   */
  | { readonly mode: 'limit'; readonly kind: 'plan' | 'check'; readonly model: string | null };

/** What the agent did with the advisor, for the game log; drained by the host (`PlannedAgent.drainNotes`). */
export type PlanNote =
  | {
      readonly kind: 'plan';
      readonly role: ModelRole;
      readonly model: string;
      readonly reason: PlanReason;
      readonly trigger: string | null;
      readonly escalation: string | null;
      readonly rationale: string;
    }
  | {
      readonly kind: 'check';
      readonly model: string;
      readonly holds: boolean;
      readonly reason: string;
      readonly change: string;
    }
  | { readonly kind: 'status'; readonly from: AdvisorStatus; readonly to: AdvisorStatus }
  | { readonly kind: 'call'; readonly call: CallRecord }
  | {
      readonly kind: 'mulligan';
      readonly model: string;
      readonly decision: 'keep' | 'mulligan';
      readonly bottom: readonly string[];
      readonly reason: string;
    }
  | {
      readonly kind: 'adjust';
      readonly model: string;
      readonly reason: string;
      readonly applied: boolean;
      readonly error: string | null;
    }
  | { readonly kind: 'trigger'; readonly trigger: TriggerRecord }
  /**
   * At the declare attackers decision an attack wins the game (`plan-win.ts`) and the plan attacked some other way
   * (`planned`) or not at all: the agent made the winning attack.
   */
  | { readonly kind: 'win'; readonly planned: boolean }
  | {
      readonly kind: 'fallback';
      readonly role: ModelRole;
      readonly model: string | null;
      readonly failure: AdvisorFailure;
      readonly message: string;
    };
