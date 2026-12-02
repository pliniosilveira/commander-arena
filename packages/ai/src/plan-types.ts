/**
 * The types of a turn plan written by an outside planner (the Claude opponent, issue 624) and followed by
 * `PlannedAgent` (`planned-agent.ts`). The planner is injected: this package never reaches a network, it only
 * asks the `PlanAdvisor` it was given and checks what comes back (`plan-schema.ts`). Every object is named by
 * the id the summary gave it (`plan-summary.ts`), never by a name alone.
 */
import type { SeatId } from '@commander-arena/engine';
import type { PlanSummary } from './plan-summary';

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
  readonly role: 'planner' | 'escalation';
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
  readonly plan: Plan;
  /** What changed since the plan was made, in words. */
  readonly change: string;
}

/** Why a call gave no usable answer. `no-match`: a plan whose first step matched no legal action. */
export type AdvisorFailure =
  /** No call went out: the turn's cap of calls or of failed calls was reached, or a backoff is running. */
  'limit' | 'error' | 'timeout' | 'refusal' | 'invalid' | 'unavailable' | 'no-match';

/** A planner's answer. `plan` is the raw JSON the model returned: the agent validates it. */
export type PlanReply =
  | { readonly ok: true; readonly plan: unknown; readonly model: string }
  | {
      readonly ok: false;
      readonly failure: AdvisorFailure;
      readonly message: string;
      readonly model: string | null;
    };

export type CheckReply =
  | { readonly ok: true; readonly holds: boolean; readonly reason: string; readonly model: string }
  | {
      readonly ok: false;
      readonly failure: AdvisorFailure;
      readonly message: string;
      readonly model: string | null;
    };

/** The injected advisor. Both calls must resolve, never reject; the agent treats a rejection as `error` all the same. */
export interface PlanAdvisor {
  plan(request: PlanRequest): Promise<PlanReply>;
  check(request: CheckRequest): Promise<CheckReply>;
}

/**
 * Who decides for the seat, as the page shows it: `idle` before the first plan, `claude` while a valid plan made by
 * that role and model is followed, `offline` once a call failed or a plan could not be used (the HeuristicAgent then
 * decides) until a plan is made again. Decisions a plan never covers (mana payment, trigger order) change nothing.
 * Waiting on a call is the page's own state (it sees the call in flight).
 */
export type AdvisorStatus =
  | { readonly mode: 'idle' }
  | { readonly mode: 'claude'; readonly role: 'planner' | 'escalation'; readonly model: string }
  | { readonly mode: 'offline'; readonly failure: AdvisorFailure; readonly detail: string };

/** What the agent did with the advisor, for the game log; drained by the host (`PlannedAgent.drainNotes`). */
export type PlanNote =
  | {
      readonly kind: 'plan';
      readonly role: 'planner' | 'escalation';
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
  | {
      readonly kind: 'fallback';
      readonly role: ModelRole;
      readonly model: string | null;
      readonly failure: AdvisorFailure;
      readonly message: string;
    };
