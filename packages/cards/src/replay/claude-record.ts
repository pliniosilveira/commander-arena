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
}

export interface ClaudeSwitch {
  readonly actionIndex: number;
  readonly seat: number;
  readonly turn: number;
  readonly to: 'claude' | 'offline';
  /** With `claude`: the model of the plan. With `offline`: why (error, timeout, refusal, invalid, ...). */
  readonly model?: string;
  readonly failure?: string;
  readonly detail?: string;
}

export interface ClaudeGameRecord {
  readonly agreements: number;
  readonly skipped: number;
  readonly disagreements: readonly ClaudeDisagreement[];
  readonly switches: readonly ClaudeSwitch[];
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
    }),
  ),
  switches: z.array(
    z.strictObject({
      actionIndex: index,
      seat: seatSchema,
      turn: index,
      to: z.enum(['claude', 'offline']),
      model: z.string().max(80).optional(),
      failure: z.string().max(40).optional(),
      detail: text.optional(),
    }),
  ),
});

/** Cuts Claude's free text to the record's limit. */
export function claudeText(value: string): string {
  return value.length <= CLAUDE_TEXT_MAX ? value : `${value.slice(0, CLAUDE_TEXT_MAX - 1)}…`;
}
