/**
 * The Claude advisor (issue 624): calls Anthropic's Messages API from the browser with the player's own key
 * (`dangerouslyAllowBrowser`: the key is the player's, typed into this page, and goes only to Anthropic). The SDK
 * is loaded on the first call, so a player who never picks Claude never downloads it.
 *
 * Every call:
 * - goes to the model of its role (`settings.ts`: Haiku checks, Sonnet plans, Opus escalates; or one model);
 * - uses adaptive thinking at effort `low` for the checker and the planner, `medium` for the escalation: a turn plan
 *   has to arrive within a few seconds of a player waiting, the HeuristicAgent executes the details (payment,
 *   damage, triggers), and the escalation role is asked only when the turn may decide the game;
 * - returns structured output (`output_config.format` with the plan's JSON schema: forced tool choice is refused by
 *   Sonnet 5.5 and Opus 5.5), which the agent checks again on receipt;
 * - puts the static system prompt first, then the game's decklists, each a prompt-cache breakpoint, then the cards
 *   the seat has seen so far, as blocks that only grow, with a breakpoint on the last and on the one the same
 *   model's previous call ended on (`cardBlocks`);
 * - asks for the server-side refusal fallback (`fallbacks: "default"`), and reports a refusal that remains;
 * - has a time limit per role and no automatic retry: the agent's own backoff decides when to try again.
 * The key is never logged and is removed from any error message before it leaves this module.
 */

import type Anthropic from '@anthropic-ai/sdk';
import {
  type AdvisorFailure,
  CHECK_JSON_SCHEMA,
  type CheckReply,
  type CheckRequest,
  type ModelRole,
  MULLIGAN_JSON_SCHEMA,
  type MulliganReply,
  type MulliganRequest,
  PLAN_JSON_SCHEMA,
  type PlanAdvisor,
  type PlanReply,
  type PlanRequest,
  parseCheck,
  type TokenUsage,
} from '@commander-arena/ai';
import { CARDS_HEADER, type CardBook, learnCards } from './board-text';
import { abortedUsage } from './prices';
import {
  CHECKER_SYSTEM,
  checkMessage,
  decklistsText,
  MULLIGAN_SYSTEM,
  mulliganMessage,
  PLANNER_SYSTEM,
  planMessage,
} from './prompt';
import { type ModelMode, modelFor } from './settings';

type Sdk = typeof import('@anthropic-ai/sdk');
type Body = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Message = Anthropic.Beta.Messages.BetaMessage;
type System = Anthropic.Beta.Messages.BetaTextBlockParam[];

/** The tokens of one call, for the cost display. `model` is the model that answered (a fallback may differ). */
export interface CallUsage {
  readonly role: ModelRole;
  readonly model: string;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

/** The thinking effort a call may ask for. */
export type Effort = 'low' | 'medium' | 'high';

export const EFFORT: Readonly<Record<ModelRole, Effort>> = {
  checker: 'low',
  planner: 'low',
  // Low since the owner's three-player game: Opus turn plans averaged about 20 s and two hit the 30 s limit.
  escalation: 'low',
};

export const MAX_TOKENS: Readonly<Record<ModelRole, number>> = {
  checker: 1500,
  planner: 8000,
  escalation: 16000,
};

export const TIMEOUT_MS: Readonly<Record<ModelRole, number>> = {
  checker: 10_000,
  planner: 20_000,
  escalation: 30_000,
};

export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export interface ClaudeAdvisorOptions {
  readonly apiKey: string;
  readonly mode: ModelMode;
  /** Called after every call that reached the API, with its tokens. */
  readonly onUsage?: (usage: CallUsage) => void;
  /** Test seam: the fetch the SDK uses (the tests answer without a network). */
  readonly fetch?: typeof fetch;
  /** Test seam: how the SDK is loaded. */
  readonly loadSdk?: () => Promise<Sdk>;
  /** Test seam: the clock that times a call, for the estimate of a timed-out call. */
  readonly now?: () => number;
  /**
   * The thinking effort of some roles, in place of `EFFORT` (the comparison tools, `tools/ai/plan-compare.ts` and
   * `tools/ai/claude-games.ts`, try other levels; the app uses `EFFORT`).
   */
  readonly effort?: Partial<Record<ModelRole, Effort>>;
  /** The time limits of `TIMEOUT_MS`, times this (a tool trying a higher effort may give it more time); 1 by default. */
  readonly timeoutScale?: number;
  /**
   * Send the opponents' deck profiles (`PlanSummary.opponents`) with the decklists, and the lines on how to use them
   * (`profilesText`). Off by default until a comparison shows it helps (issue 846).
   */
  readonly opponentProfiles?: boolean;
}

type Failure = {
  ok: false;
  failure: AdvisorFailure;
  message: string;
  model: string | null;
  usage?: TokenUsage;
};

export function createClaudeAdvisor(options: ClaudeAdvisorOptions): PlanAdvisor {
  const { apiKey } = options;
  let loaded: Promise<{ sdk: Sdk; client: Anthropic }> | null = null;
  const load = () => {
    loaded ??= (options.loadSdk ?? (() => import('@anthropic-ai/sdk')))().then((sdk) => ({
      sdk,
      client: new sdk.Anthropic({
        apiKey,
        dangerouslyAllowBrowser: true,
        maxRetries: 0,
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      }),
    }));
    return loaded;
  };
  const redact = (text: string) => text.split(apiKey).join('[key]');

  function failure(sdk: Sdk | null, error: unknown, model: string): Failure {
    const message = redact(error instanceof Error ? error.message : String(error));
    if (sdk !== null) {
      if (error instanceof sdk.APIConnectionTimeoutError) {
        return { ok: false, failure: 'timeout', message: 'the call timed out', model };
      }
      if (error instanceof sdk.APIConnectionError) {
        return { ok: false, failure: 'unavailable', message: 'no connection to the API', model };
      }
      if (error instanceof sdk.AuthenticationError) {
        // An organization with zero data retention or a customer-managed key refuses calls from a browser with
        // a valid key; Anthropic's docs give the message's opening words, so the player is told why.
        const cors = message.includes('CORS requests are not allowed');
        return {
          ok: false,
          failure: 'error',
          message: cors
            ? 'this Anthropic organization does not allow calls from a browser'
            : 'the API key was refused',
          model,
        };
      }
      if (error instanceof sdk.RateLimitError) {
        return { ok: false, failure: 'error', message: 'rate limited by the API', model };
      }
      if (error instanceof sdk.APIError) {
        return {
          ok: false,
          failure: 'error',
          message: `API error ${error.status ?? ''}: ${message}`,
          model,
        };
      }
    }
    return { ok: false, failure: 'error', message, model };
  }

  /** One call; the parsed JSON of the answer, or why there is none. */
  async function call(
    role: ModelRole,
    system: System,
    message: string,
    schema: Record<string, unknown>,
    // The limits of another role: a plan written by the checker's model needs a plan's room.
    limits: ModelRole = role,
  ): Promise<{ ok: true; json: unknown; model: string; usage: TokenUsage } | Failure> {
    const model = modelFor(options.mode, role);
    let sdk: Sdk | null = null;
    let answer: Message;
    const now = options.now ?? (() => performance.now());
    const started = now();
    let sent: Body | null = null;
    try {
      const { sdk: s, client } = await load();
      sdk = s;
      const body: Body = {
        model,
        max_tokens: MAX_TOKENS[limits],
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: {
          effort: options.effort?.[role] ?? EFFORT[role],
          format: { type: 'json_schema', schema },
        },
        system,
        messages: [{ role: 'user', content: message }],
      };
      sent = body;
      answer = await client.beta.messages.create(body, {
        timeout: TIMEOUT_MS[limits] * (options.timeoutScale ?? 1),
      });
    } catch (error) {
      const failed = failure(sdk, error, model);
      // A call the client gave up on was likely billed for what the model read and wrote until then; the SDK
      // returns no usage for it, so it is estimated (`abortedUsage`) and marked as such.
      if (failed.failure === 'timeout' && sent !== null) {
        const usage = abortedUsage(model, JSON.stringify(sent).length, now() - started);
        options.onUsage?.({ role, model, ...usage });
        return { ...failed, usage };
      }
      return failed;
    }
    const usage: TokenUsage = {
      input: answer.usage.input_tokens ?? 0,
      output: answer.usage.output_tokens,
      cacheRead: answer.usage.cache_read_input_tokens ?? 0,
      cacheWrite: answer.usage.cache_creation_input_tokens ?? 0,
    };
    options.onUsage?.({ role, model: answer.model, ...usage });
    if (answer.stop_reason === 'refusal') {
      const category = answer.stop_details?.category ?? 'unspecified';
      return {
        ok: false,
        failure: 'refusal',
        message: `declined (${category})`,
        model: answer.model,
        usage,
      };
    }
    if (answer.stop_reason === 'max_tokens') {
      return {
        ok: false,
        failure: 'invalid',
        message: 'the answer was cut off',
        model: answer.model,
        usage,
      };
    }
    const text = answer.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    try {
      return { ok: true, json: JSON.parse(text) as unknown, model: answer.model, usage };
    } catch {
      return {
        ok: false,
        failure: 'invalid',
        message: 'the answer is not JSON',
        model: answer.model,
        usage,
      };
    }
  }

  // The card texts each seat's calls have listed, as the blocks they were sent in. A seat has its own (a card in
  // one Claude seat's hand must not reach another's calls), and the advisor is a game's, so they start empty.
  // `sentTo` holds, by model, how many blocks that model's last call of the seat ended with: each model has its own
  // cache.
  const seen = new Map<number, { book: CardBook; blocks: string[]; sentTo: Map<string, number> }>();

  /**
   * The seat's card blocks for a call of `model` that shows `summary`: the blocks sent before, unchanged and in
   * order, then one more for the names this summary shows for the first time.
   *
   * Breakpoints go on the last block and on the block this model's previous call ended on. The second is where that
   * call wrote its cache entry: marked again, it is a read point of its own, so the call reads every block sent
   * before and writes only the new one. With the last block marked alone, the owner's game of issue 846 found
   * nothing there: each turn plan read the system prompt and the decklists and wrote the whole card list again,
   * 800 tokens growing to 3,500, about a third of the game's cost. With the system prompt and the decklists that is
   * four breakpoints, the API's limit.
   */
  function cardBlocks(
    seat: number,
    summary: PlanRequest['summary'],
    model: string,
  ): { system: System; book: CardBook } {
    let state = seen.get(seat);
    if (state === undefined) {
      state = { book: new Map(), blocks: [], sentTo: new Map() };
      seen.set(seat, state);
    }
    const fresh = learnCards(state.book, summary);
    if (fresh !== null) {
      state.blocks.push(
        state.blocks.length === 0 ? `\n\n${CARDS_HEADER}\n${fresh}\n` : `${fresh}\n`,
      );
    }
    const last = state.blocks.length - 1;
    const previous = (state.sentTo.get(model) ?? 0) - 1;
    state.sentTo.set(model, state.blocks.length);
    return {
      book: state.book,
      system: state.blocks.map((text, i) => ({
        type: 'text' as const,
        text,
        ...(i === last || i === previous ? { cache_control: { type: 'ephemeral' as const } } : {}),
      })),
    };
  }

  return {
    async plan(request: PlanRequest): Promise<PlanReply> {
      const cards = cardBlocks(request.seat, request.summary, modelFor(options.mode, request.role));
      const system: System = [
        { type: 'text', text: PLANNER_SYSTEM, cache_control: { type: 'ephemeral' } },
        {
          type: 'text',
          text: decklistsText(request.summary, options.opponentProfiles === true),
          cache_control: { type: 'ephemeral' },
        },
        ...cards.system,
      ];
      // A simple defensive plan goes to the checker's model (Haiku) with a plan's limits (`defenseTier`).
      const limits = request.role === 'checker' ? 'planner' : request.role;
      const r = await call(
        request.role,
        system,
        planMessage(request, cards.book),
        PLAN_JSON_SCHEMA,
        limits,
      );
      return r.ok ? { ok: true, plan: r.json, model: r.model, usage: r.usage } : r;
    },
    async mulligan(request: MulliganRequest): Promise<MulliganReply> {
      const system: System = [
        { type: 'text', text: MULLIGAN_SYSTEM, cache_control: { type: 'ephemeral' } },
      ];
      const r = await call('planner', system, mulliganMessage(request), MULLIGAN_JSON_SCHEMA);
      return r.ok ? { ok: true, answer: r.json, model: r.model, usage: r.usage } : r;
    },
    async check(request: CheckRequest): Promise<CheckReply> {
      const cards = cardBlocks(request.seat, request.summary, modelFor(options.mode, 'checker'));
      const system: System = [
        { type: 'text', text: CHECKER_SYSTEM, cache_control: { type: 'ephemeral' } },
        ...cards.system,
      ];
      const r = await call('checker', system, checkMessage(request, cards.book), CHECK_JSON_SCHEMA);
      if (!r.ok) return r;
      const verdict = parseCheck(r.json);
      if (verdict === null) {
        return {
          ok: false,
          failure: 'invalid',
          message: 'the check is not a verdict',
          model: r.model,
          usage: r.usage,
        };
      }
      return {
        ok: true,
        holds: verdict.holds,
        reason: verdict.reason,
        model: r.model,
        usage: r.usage,
        ...(verdict.patch == null ? {} : { patch: verdict.patch }),
        ...(verdict.drift === undefined ? {} : { drift: verdict.drift }),
      };
    },
  };
}
