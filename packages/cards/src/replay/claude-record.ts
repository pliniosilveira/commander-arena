/**
 * The Claude section of a finished game (issue 624): what the analysis of the Claude opponent needs, kept next to
 * the replay in the game history (`game-history.ts`). It holds only public game information and the text Claude
 * wrote: never the API key, never a hidden card.
 *
 * - `agreements`, `skipped`: the decisions where the plan's action equalled the shadow HeuristicAgent's, and those
 *   where the shadow call was skipped for time.
 * - `disagreements`: each decision the plan answered differently from the shadow HeuristicAgent, with both actions,
 *   the part of the plan it came from and Claude's rationale. `actionIndex` is the index of Claude's action in the
 *   game's action log.
 * - `followed`: every action that came from Claude's plan (or its mulligan answer), agreed or not, with the rationale.
 *   Any other action of a Claude seat was the built-in AI's.
 * - `switches`: each time a seat went from Claude to the offline AI or back, with the reason and the index of the
 *   next action in the log (the first decided under the new mode).
 *
 * Claude's text (`rationale`, `detail`, the plan step) is untrusted when it is read later: it is data, shown as
 * text, and nothing executes it.
 */
import type { Action } from '@commander-arena/engine';
import { z } from 'zod';

// Its own seat schema (the one of `ai-report.ts` would make the two modules import each other).
const seatSchema = z.number().int().min(0).max(3);

export const CLAUDE_TEXT_MAX = 1000;

export interface ClaudeDisagreement {
  readonly actionIndex: number;
  readonly seat: number;
  readonly turn: number;
  readonly step: string;
  readonly decision: string;
  readonly claude: Action;
  readonly heuristic: Action;
  readonly planStep: unknown;
  readonly rationale: string;
  /** The card names of the visible objects both actions and the plan step name, by id (issue 747). */
  readonly names?: Readonly<Record<string, string>>;
}

/** An action that came from Claude's plan: its index in the game's action log, and Claude's rationale. */
export interface ClaudeFollowed {
  readonly actionIndex: number;
  readonly seat: number;
  readonly rationale: string;
}

export interface ClaudeSwitch {
  readonly actionIndex: number;
  readonly seat: number;
  readonly turn: number;
  readonly to: 'claude' | 'offline' | 'limit';
  /**
   * With `claude`: the model of the plan. With `offline`: why (error, timeout, refusal, invalid, ...). With `limit`:
   * the turn's cap of plans or checks was reached (`failure` says which: `plan` or `check`); no failure.
   */
  readonly model?: string;
  readonly failure?: string;
  readonly detail?: string;
}

/** One call to Claude (issue 747): what it was for, which model answered, how long it took, what it cost. */
export interface ClaudeCall {
  readonly actionIndex: number;
  readonly seat: number;
  readonly turn: number;
  readonly step: string;
  readonly kind: 'plan' | 'replan' | 'check' | 'mulligan';
  readonly role: string;
  /**
   * Why the call went out: `scheduled mulligan`, `scheduled turn plan`, `scheduled defensive plan`, `trigger: <rules>` (a replan) or
   * `check: <rules>` (the soft triggers it checks).
   */
  readonly reason: string;
  /** The triggers a replan or a check answers, in words. */
  readonly trigger: string | null;
  readonly model: string | null;
  readonly verdict?: 'holds' | 'adjust' | 'update';
  readonly verdictReason?: string;
  /** The checker's one-line note on how far the plan has drifted from the planner's. */
  readonly drift?: string;
  /** For a plan: its rationale. For a mulligan: Claude's answer (decision, bottom cards, reason). */
  readonly rationale?: string;
  readonly answer?: unknown;
  /** For an adjust: the patch as the checker wrote it, and whether it was applied or refused (and why). */
  readonly patch?: unknown;
  readonly patchOutcome?: 'applied' | 'refused';
  readonly patchError?: string;
  readonly latencyMs: number;
  /** When the call started, in milliseconds after the game's first call started (games recorded since issue 846). */
  readonly atMs?: number;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  /** Estimated from the list prices, in US dollars. */
  readonly costUsd: number;
  /** True when the tokens themselves are estimated: a call that timed out returned no usage. */
  readonly costEstimated?: boolean;
  /** `ok`, or why the call gave nothing usable (error, timeout, refusal, invalid, ...). */
  readonly outcome: string;
}

/** A soft trigger's fate (issue 747): batched into a check, skipped (nothing to answer), or met the cap. */
export interface ClaudeTrigger {
  readonly actionIndex: number;
  readonly seat: number;
  readonly turn: number;
  readonly step: string;
  readonly rule: string;
  readonly text: string;
  readonly outcome: 'batched' | 'checked' | 'skipped' | 'limit' | 'replanned';
  readonly reason: string;
}

export interface ClaudeGameRecord {
  readonly agreements: number;
  readonly skipped: number;
  readonly disagreements: readonly ClaudeDisagreement[];
  /** Every action of Claude's plan, oldest first (absent in older records, which name only the disagreements). */
  readonly followed?: readonly ClaudeFollowed[];
  readonly switches: readonly ClaudeSwitch[];
  /** Every call to Claude, oldest first (absent in records made before issue 747). */
  readonly calls?: readonly ClaudeCall[];
  /** Every soft or hard trigger and what became of it (absent in records made before issue 747). */
  readonly triggers?: readonly ClaudeTrigger[];
}

const action = z.looseObject({ kind: z.string().min(1) });
const text = z.string().max(CLAUDE_TEXT_MAX);
const index = z.number().int().min(0);

export const claudeRecordSchema = z.strictObject({
  agreements: index,
  skipped: index,
  disagreements: z.array(
    z.strictObject({
      actionIndex: index,
      seat: seatSchema,
      turn: index,
      step: z.string().max(40),
      decision: z.string().max(40),
      claude: action,
      heuristic: action,
      planStep: z.unknown(),
      rationale: text,
      names: z.record(z.string(), z.string().max(200)).optional(),
    }),
  ),
  followed: z
    .array(z.strictObject({ actionIndex: index, seat: seatSchema, rationale: text }))
    .optional(),
  switches: z.array(
    z.strictObject({
      actionIndex: index,
      seat: seatSchema,
      turn: index,
      to: z.enum(['claude', 'offline', 'limit']),
      model: z.string().max(80).optional(),
      failure: z.string().max(40).optional(),
      detail: text.optional(),
    }),
  ),
  calls: z
    .array(
      z.strictObject({
        actionIndex: index,
        seat: seatSchema,
        turn: index,
        step: z.string().max(40),
        kind: z.enum(['plan', 'replan', 'check', 'mulligan']),
        role: z.string().max(20),
        reason: text,
        trigger: text.nullable(),
        model: z.string().max(80).nullable(),
        verdict: z.enum(['holds', 'adjust', 'update']).optional(),
        verdictReason: text.optional(),
        drift: text.optional(),
        rationale: text.optional(),
        answer: z.unknown().optional(),
        patch: z.unknown().optional(),
        patchOutcome: z.enum(['applied', 'refused']).optional(),
        patchError: text.optional(),
        latencyMs: z.number().min(0),
        atMs: z.number().min(0).optional(),
        input: index,
        output: index,
        cacheRead: index,
        cacheWrite: index,
        costUsd: z.number().min(0),
        costEstimated: z.boolean().optional(),
        outcome: z.string().max(40),
      }),
    )
    .optional(),
  triggers: z
    .array(
      z.strictObject({
        actionIndex: index,
        seat: seatSchema,
        turn: index,
        step: z.string().max(40),
        rule: z.string().max(40),
        text,
        outcome: z.enum(['batched', 'checked', 'skipped', 'limit', 'replanned']),
        reason: z.string().max(200),
      }),
    )
    .optional(),
});

/** Cuts Claude's free text to the record's limit. */
export function claudeText(value: string): string {
  return value.length <= CLAUDE_TEXT_MAX ? value : `${value.slice(0, CLAUDE_TEXT_MAX - 1)}…`;
}
