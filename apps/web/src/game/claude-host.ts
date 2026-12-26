/**
 * The host's side of the Claude opponent (issue 624), kept out of `host.ts`: the guard around the page's advisor
 * (a time limit, and no call ever rejects), the opponents' decklists the agent may know (A31), the game-log lines
 * of what the agent did with Claude, and the Claude section of the finished game (`ClaudeGameRecord`).
 * Framework-free. The API key is never here: the advisor is the page's object, reached through Comlink.
 */
import type {
  AdvisorFailure,
  AdvisorStatus,
  CheckReply,
  KnownDecklist,
  MulliganReply,
  PlanAdvisor,
  PlanNote,
  PlanReply,
  ShadowEntry,
} from '@commander-arena/ai';
import {
  type ClaudeCall,
  type ClaudeDisagreement,
  type ClaudeFollowed,
  type ClaudeGameRecord,
  type ClaudeSwitch,
  type ClaudeTrigger,
  claudeText,
} from '@commander-arena/cards';
import type { DeckConfig } from '@commander-arena/engine';
import { callCostUsd } from './claude/prices';

/**
 * The longest the host waits on one advisor call. The page's client has its own, shorter limits per model tier
 * (`claude/client.ts`); this one is the safety net for an advisor that never answers.
 */
export const ADVISOR_TIMEOUT_MS = 40_000;

/** What a failed call answers. */
type Failed = { ok: false; failure: AdvisorFailure; message: string; model: null };

const failed = (failure: AdvisorFailure, message: string): Failed => ({
  ok: false,
  failure,
  message,
  model: null,
});

/**
 * The advisor the agents get: it asks the page's advisor (`current()`, read at each call so that a game started
 * before the page set one still finds it), within `timeoutMs`, and turns a missing advisor, a rejection or a
 * timeout into a failed reply.
 */
export function guardedAdvisor(
  current: () => PlanAdvisor | null,
  timeoutMs: number = ADVISOR_TIMEOUT_MS,
): PlanAdvisor {
  async function run<R>(call: (a: PlanAdvisor) => Promise<R>): Promise<R | Failed> {
    const advisor = current();
    if (advisor === null) return failed('unavailable', 'no Claude API key is set');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Failed>((resolve) => {
      timer = setTimeout(
        () => resolve(failed('timeout', `no answer in ${Math.round(timeoutMs / 1000)} s`)),
        timeoutMs,
      );
    });
    try {
      return await Promise.race([call(advisor), late]);
    } catch (error) {
      return failed('error', error instanceof Error ? error.message : String(error));
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    plan: (request) => run<PlanReply>((a) => a.plan(request)),
    check: (request) => run<CheckReply>((a) => a.check(request)),
    mulligan: (request) =>
      run<MulliganReply>((a) =>
        a.mulligan === undefined
          ? Promise.resolve(failed('unavailable', 'the advisor does not answer mulligans'))
          : a.mulligan(request),
      ),
  };
}

/** Each seat's initial decklist, card names with counts, for the agents (A31: the AI may know them). */
export function decklistsOf(decks: readonly DeckConfig[]): KnownDecklist[] {
  return decks.map((deck, seat) => {
    const counts = new Map<string, number>();
    for (const card of deck.cards) counts.set(card.name, (counts.get(card.name) ?? 0) + 1);
    return { seat, cards: [...counts].map(([name, count]) => ({ name, count })) };
  });
}

const FAILURE_WORDS: Record<AdvisorFailure, string> = {
  error: 'API error',
  timeout: 'timeout',
  refusal: 'refusal',
  invalid: 'invalid plan',
  unavailable: 'no connection',
  'no-match': 'plan not playable',
  limit: 'call limit',
};

/** The short reason the badge and the log give for a failure. */
export function failureWords(failure: AdvisorFailure): string {
  return FAILURE_WORDS[failure];
}

const ROLE_WORDS = { checker: 'check', planner: 'plan', escalation: 'escalated plan' } as const;

/** A model id as the log shows it ("claude-sonnet-5-5" → "Sonnet 5.5"); an id it does not know stays as it is. */
export function modelLabel(model: string | null): string {
  if (model === null) return 'Claude';
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(model);
  if (m === null) return model;
  const family = `${m[1]?.charAt(0).toUpperCase() ?? ''}${m[1]?.slice(1) ?? ''}`;
  return `${family} ${m[2]}${m[3] === undefined ? '' : `.${m[3]}`}`;
}

/**
 * The visible game-log line of a note, and whether it is a major line; null for a note the log does not show.
 * Claude's reasoning never shows during a game (the owner's game of issue 747 logged "hold up Chaos Warp for their
 * commander", a card of the AI's hidden hand): no plan rationale, no verdict, reason or drift note of a check, no
 * adjust, no mulligan reason (the engine's own line says the seat kept or took a mulligan, as for any player). Only
 * the neutral status shows: the switches between Claude and the offline AI with their reason, which are about the
 * connection, not the game. The winning attack the built-in AI made in Claude's place (`plan-win.ts`) shows too: it is
 * on the board for all to see, and names no hidden card. The reasoning stays in the game record (`GameRecord.claude`), for after the game.
 */
export function noteLine(note: PlanNote): { text: string; major: boolean } | null {
  switch (note.kind) {
    case 'status':
      return statusLine(note.from, note.to);
    case 'fallback':
      return {
        text: `Claude's ${ROLE_WORDS[note.role]} call failed (${failureWords(note.failure)}).`,
        major: false,
      };
    case 'win':
      return {
        text: note.planned
          ? "Claude's plan missed a winning attack; the built-in AI made it."
          : 'An attack wins the game here; the built-in AI made it.',
        major: false,
      };
    case 'plan':
    case 'check':
    case 'adjust':
    case 'mulligan':
    case 'call':
    case 'trigger':
      return null;
  }
}

function statusLine(
  from: AdvisorStatus,
  to: AdvisorStatus,
): { text: string; major: boolean } | null {
  if (to.mode === 'offline') {
    return {
      text: `Claude unavailable (${failureWords(to.failure)}); the offline AI is playing.`,
      major: true,
    };
  }
  if (to.mode === 'limit') {
    return {
      text: `Claude reached its ${to.kind === 'plan' ? 'plan' : 'check'} limit for this turn: the plan in force stays, the built-in AI decides the rest.`,
      major: true,
    };
  }
  if (to.mode === 'claude' && from.mode === 'offline') {
    return { text: `Claude is back (${modelLabel(to.model)}) and plans again.`, major: true };
  }
  return null;
}

/** The Claude section of a game as the host collects it, turned into the record of the finished game. */
export class ClaudeLog {
  private readonly disagreements: ClaudeDisagreement[] = [];
  private readonly followedMoves: ClaudeFollowed[] = [];
  private readonly switches: ClaudeSwitch[] = [];
  private readonly calls: ClaudeCall[] = [];
  private readonly triggers: ClaudeTrigger[] = [];
  /** When the game's first call started, by the agent's clock: the zero of each call's `atMs`. */
  private firstCallMs: number | null = null;

  /** Keeps a call or a trigger's fate of the call log (issue 747); `actionIndex` is the next action of the log. */
  note(note: PlanNote, seat: number, actionIndex: number): void {
    if (note.kind === 'call') {
      const c = note.call;
      const usage = c.usage ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      if (c.startedMs !== undefined) this.firstCallMs ??= c.startedMs;
      const atMs =
        c.startedMs === undefined || this.firstCallMs === null
          ? undefined
          : Math.max(0, Math.round(c.startedMs - this.firstCallMs));
      this.calls.push({
        actionIndex,
        seat,
        turn: c.turn,
        step: c.step,
        kind: c.kind,
        role: c.role,
        reason: claudeText(c.reason),
        trigger: c.trigger === null ? null : claudeText(c.trigger),
        model: c.model,
        ...(c.verdict === undefined ? {} : { verdict: c.verdict }),
        ...(c.verdictReason === undefined ? {} : { verdictReason: claudeText(c.verdictReason) }),
        ...(c.drift === undefined ? {} : { drift: claudeText(c.drift) }),
        ...(c.rationale === undefined ? {} : { rationale: claudeText(c.rationale) }),
        ...(c.answer === undefined ? {} : { answer: c.answer }),
        ...(c.patch === undefined ? {} : { patch: c.patch }),
        ...(c.patchOutcome === undefined ? {} : { patchOutcome: c.patchOutcome }),
        ...(c.patchError === undefined ? {} : { patchError: claudeText(c.patchError) }),
        latencyMs: Math.max(0, Math.round(c.latencyMs)),
        ...(atMs === undefined ? {} : { atMs }),
        input: usage.input,
        output: usage.output,
        cacheRead: usage.cacheRead,
        cacheWrite: usage.cacheWrite,
        costUsd: callCostUsd(c.model, c.usage),
        ...(c.usage?.estimated === true ? { costEstimated: true } : {}),
        outcome: c.outcome,
      });
    } else if (note.kind === 'trigger') {
      const t = note.trigger;
      this.triggers.push({
        actionIndex,
        seat,
        turn: t.turn,
        step: t.step,
        rule: t.rule,
        text: claudeText(t.text),
        outcome: t.outcome,
        reason: t.reason,
      });
    }
  }

  /** Keeps a disagreement for the action at `actionIndex` (the action Claude's plan chose and the host applied). */
  disagreement(entry: ShadowEntry, actionIndex: number): void {
    this.disagreements.push({
      actionIndex,
      seat: entry.seat,
      turn: entry.turn,
      step: entry.step,
      decision: entry.decision,
      claude: entry.claude,
      heuristic: entry.heuristic,
      planStep: entry.planStep,
      rationale: claudeText(entry.rationale),
      names: entry.names,
    });
  }

  /** Keeps the action at `actionIndex` as one of Claude's plan. */
  followed(rationale: string, seat: number, actionIndex: number): void {
    this.followedMoves.push({ actionIndex, seat, rationale: claudeText(rationale) });
  }

  /** Keeps a switch between Claude and the offline AI; `actionIndex` is the next action of the log. */
  status(note: PlanNote, seat: number, turn: number, actionIndex: number): void {
    if (note.kind !== 'status' || note.to.mode === 'idle') return;
    const to = note.to;
    this.switches.push({
      actionIndex,
      seat,
      turn,
      to: to.mode,
      ...(to.mode === 'claude' ? { model: to.model } : {}),
      ...(to.mode === 'offline' ? { failure: to.failure, detail: claudeText(to.detail) } : {}),
      ...(to.mode === 'limit' ? { failure: to.kind } : {}),
    });
  }

  /** The record of the game's first `actions` actions (an undo may have dropped later ones). */
  record(counts: { agreements: number; skipped: number }, actions: number): ClaudeGameRecord {
    return {
      agreements: counts.agreements,
      skipped: counts.skipped,
      disagreements: this.disagreements.filter((d) => d.actionIndex < actions),
      followed: this.followedMoves.filter((f) => f.actionIndex < actions),
      switches: this.switches.filter((s) => s.actionIndex <= actions),
      calls: this.calls.filter((c) => c.actionIndex <= actions),
      triggers: this.triggers.filter((t) => t.actionIndex <= actions),
    };
  }
}
