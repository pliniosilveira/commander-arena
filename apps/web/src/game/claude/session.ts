/**
 * The page's side of a game against the Claude opponent (issue 624): it builds the game's advisor from the stored
 * key and model choice (`settings.ts`), hands it to the Worker before the game starts (`withClaudeAdvisor`), and
 * keeps what the page shows: whether a call is in flight ("Claude is planning…"), the tokens of the game by model
 * with an estimated cost, and when each model's prompt cache was last used (the cache timer, `cache-timer.ts`). The key stays here, on the page: the Worker gets a proxy of the advisor, never the key.
 *
 * `?fakeclaude=ok|fail` (a test seam like `?aidelay`, read only from the URL) replaces the API with a fake advisor:
 * `ok` plans a land drop and holds, `fail` fails every call. It never reaches the network.
 */
import type {
  CheckReply,
  MulliganReply,
  MulliganRequest,
  PlanAdvisor,
  PlanReply,
  TokenUsage,
} from '@commander-arena/ai';
import type { GameClient, NewGameOptions } from '../protocol';
import type { Caches } from './cache-timer';
import { type CallUsage, createClaudeAdvisor } from './client';
import { PRICES } from './prices';
import { type ModelMode, modelFor, readKey, readMode } from './settings';

export { PRICES } from './prices';

export interface ModelUsage {
  readonly calls: number;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export interface SessionState {
  /** Calls in flight now. */
  readonly inFlight: number;
  /** This game's tokens, by the model that answered. */
  readonly usage: Readonly<Record<string, ModelUsage>>;
  /** Each model's prompt cache as its last call left it: when that call started, and the tokens it wrote or read. */
  readonly caches: Caches;
}

/** What the session reads of a reply: who answered, and with which tokens. */
type Answered = { readonly model: string | null; readonly usage?: TokenUsage };

/** The size of the cache the fake advisor of `?fakeclaude=ok` pretends to keep, so the cache timer can be seen. */
export const FAKE_CACHED_TOKENS = 10_000;

/**
 * The assumed calls of one game, for the rough cost the Claude page shows: 10 AI turns, each with two plans of the
 * planner and one check, and one escalated plan a game. A plan reads about 5,000 new tokens (the board) and 2,000
 * cached ones (the system prompt and the decklists) and writes about 1,500 (thinking included); an escalated plan
 * writes twice as much; a check reads about 4,000 and writes about 300. Assumptions, not measurements.
 */
export const GAME_ASSUMPTIONS = {
  plans: 20,
  checks: 10,
  escalations: 1,
  plan: { input: 5000, cacheRead: 2000, output: 1500 },
  escalation: { input: 5000, cacheRead: 2000, output: 3000 },
  check: { input: 4000, cacheRead: 0, output: 300 },
} as const;

function callCost(
  model: string,
  call: { input: number; cacheRead: number; output: number },
): number {
  const p = PRICES[model];
  if (p === undefined) return 0;
  return (call.input * p.input + call.cacheRead * p.cacheRead + call.output * p.output) / 1_000_000;
}

/** The rough cost in dollars of one game with `mode` (`GAME_ASSUMPTIONS` at the list prices of `PRICES`). */
export function gameCostEstimate(mode: ModelMode): number {
  const a = GAME_ASSUMPTIONS;
  return (
    a.plans * callCost(modelFor(mode, 'planner'), a.plan) +
    a.checks * callCost(modelFor(mode, 'checker'), a.check) +
    a.escalations * callCost(modelFor(mode, 'escalation'), a.escalation)
  );
}

/** The estimated cost of `usage` in dollars; models without a known price count nothing. */
export function estimatedCost(usage: SessionState['usage']): number {
  let total = 0;
  for (const [model, u] of Object.entries(usage)) {
    const p = PRICES[model];
    if (p === undefined) continue;
    total +=
      (u.input * p.input +
        u.output * p.output +
        u.cacheRead * p.cacheRead +
        u.cacheWrite * p.cacheWrite) /
      1_000_000;
  }
  return total;
}

export type FakeMode = 'ok' | 'fail';

export function fakeModeFrom(params: URLSearchParams): FakeMode | null {
  const value = params.get('fakeclaude');
  return value === 'ok' || value === 'fail' ? value : null;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The fake advisor of `?fakeclaude` and of the tests: no network, a short delay so the page can show it waiting. */
export function fakeAdvisor(mode: FakeMode, delayMs = 300): PlanAdvisor {
  return {
    async plan(request): Promise<PlanReply> {
      await wait(delayMs);
      if (mode === 'fail') {
        return { ok: false, failure: 'error', message: 'the fake advisor fails', model: null };
      }
      const land = request.summary.legalNow
        .map((line) => /^playLand (o\d+)/.exec(line)?.[1])
        .find((id) => id !== undefined);
      const steps =
        land === undefined
          ? []
          : [
              {
                action: 'playLand',
                object: land,
                ability: null,
                targets: [],
                modes: [],
                x: null,
                attacks: [],
              },
            ];
      return {
        ok: true,
        plan: { rationale: 'Fake plan: play a land and see.', steps, responses: [], blocks: [] },
        model: 'claude-sonnet-5-5',
      };
    },
    async mulligan(request): Promise<MulliganReply> {
      await wait(delayMs);
      if (mode === 'fail') {
        return { ok: false, failure: 'error', message: 'the fake advisor fails', model: null };
      }
      return {
        ok: true,
        answer: {
          decision: 'keep',
          bottom: request.hand.slice(0, request.bottomIfKeep).map((c) => c.id),
          reason: 'Fake mulligan: keep.',
        },
        model: 'claude-sonnet-5-5',
      };
    },
    async check(): Promise<CheckReply> {
      await wait(delayMs);
      if (mode === 'fail') {
        return { ok: false, failure: 'error', message: 'the fake advisor fails', model: null };
      }
      return { ok: true, holds: true, reason: 'fake check', model: 'claude-haiku-5-5' };
    },
  };
}

export interface SessionOptions {
  readonly fake?: FakeMode | null;
  /** How long each call of the fake advisor takes (`?fakeclaudedelay=<ms>`, `slow-opponent.ts`); 300 ms when absent. */
  readonly fakeDelayMs?: number;
  /** The real advisor for a key and a model choice (a test passes its own). */
  readonly makeAdvisor?: (
    apiKey: string,
    mode: ModelMode,
    onUsage: (u: CallUsage) => void,
  ) => PlanAdvisor;
  readonly readKey?: () => string | null;
  readonly readMode?: () => ModelMode;
  /** The clock of the cache timer, in milliseconds (the wall clock when absent; a test passes its own). */
  readonly now?: () => number;
}

export class ClaudeSession {
  private state: SessionState = { inFlight: 0, usage: {}, caches: {} };
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: SessionOptions = {}) {}

  getState = (): SessionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private set(next: SessionState): void {
    this.state = next;
    for (const l of this.listeners) l();
  }

  private record(u: CallUsage): void {
    const was = this.state.usage[u.model] ?? {
      calls: 0,
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    };
    this.set({
      ...this.state,
      usage: {
        ...this.state.usage,
        [u.model]: {
          calls: was.calls + 1,
          input: was.input + u.input,
          output: was.output + u.output,
          cacheRead: was.cacheRead + u.cacheRead,
          cacheWrite: was.cacheWrite + u.cacheWrite,
        },
      },
    });
  }

  /**
   * A call in flight, and afterwards the cache it used. A reply whose tokens were written to or read from the prompt
   * cache restarts that model's five minutes, counted from the start of the call (Anthropic counts from the start of
   * the request that writes or reads the entry). A call that timed out on this side started on Anthropic's and read
   * the cache there, though it returned no usage: it restarts the five minutes of a cache already known, at the size
   * last seen. Without that, the timer counted from the call before and ran out while the cache was still there. A
   * failed call that never reached the model, or a prompt too short to cache, leaves the cache as it was.
   */
  private tracked<R extends Answered>(run: () => Promise<R>): Promise<R> {
    const startedAt = (this.options.now ?? Date.now)();
    this.set({ ...this.state, inFlight: this.state.inFlight + 1 });
    return run()
      .then((reply) => {
        const known = reply.model === null ? undefined : this.state.caches[reply.model];
        const tokens =
          reply.usage === undefined
            ? this.options.fake === 'ok'
              ? FAKE_CACHED_TOKENS
              : 0
            : reply.usage.estimated === true
              ? (known?.tokens ?? 0)
              : reply.usage.cacheRead + reply.usage.cacheWrite;
        if (reply.model !== null && tokens > 0) {
          this.set({
            ...this.state,
            caches: { ...this.state.caches, [reply.model]: { at: startedAt, tokens } },
          });
        }
        return reply;
      })
      .finally(() => this.set({ ...this.state, inFlight: this.state.inFlight - 1 }));
  }

  /**
   * The advisor of a new game, with this game's counters reset: the fake of `?fakeclaude`, or the API with the
   * stored key and model choice. Null without a key: the game then plays with the offline AI and says why.
   */
  advisorForGame(): PlanAdvisor | null {
    this.set({ inFlight: 0, usage: {}, caches: {} });
    const inner = this.innerAdvisor();
    if (inner === null) return null;
    return {
      plan: (request) => this.tracked(() => inner.plan(request)),
      check: (request) => this.tracked(() => inner.check(request)),
      ...(inner.mulligan === undefined
        ? {}
        : {
            mulligan: (request: MulliganRequest) =>
              this.tracked(
                () => inner.mulligan?.(request) ?? Promise.reject(new Error('no mulligan')),
              ),
          }),
    };
  }

  private innerAdvisor(): PlanAdvisor | null {
    if (this.options.fake != null) return fakeAdvisor(this.options.fake, this.options.fakeDelayMs);
    const key = (this.options.readKey ?? readKey)();
    if (key === null) return null;
    const mode = (this.options.readMode ?? readMode)();
    const onUsage = (u: CallUsage) => this.record(u);
    const make =
      this.options.makeAdvisor ??
      ((apiKey: string, m: ModelMode, on: (u: CallUsage) => void) =>
        createClaudeAdvisor({ apiKey, mode: m, onUsage: on }));
    return make(key, mode, onUsage);
  }
}

/**
 * `client`, except that a new game first hands the Worker its advisor: the session's for a game against Claude,
 * none otherwise. `wrapForWorker` makes the advisor callable from the Worker (Comlink's `proxy` on the page).
 */
export function withClaudeAdvisor(
  client: GameClient,
  session: ClaudeSession,
  wrapForWorker: (advisor: PlanAdvisor) => PlanAdvisor = (a) => a,
): GameClient {
  return {
    async newGame(options: NewGameOptions) {
      const advisor = options.ai === 'claude' ? session.advisorForGame() : null;
      await client.setAdvisor?.(advisor === null ? null : wrapForWorker(advisor));
      return client.newGame(options);
    },
    act: (action) => client.act(action),
    undo: () => client.undo(),
    gameRecord: () => client.gameRecord(),
    ...(client.playOn === undefined
      ? {}
      : { playOn: () => client.playOn?.() ?? Promise.reject(new Error('The game cannot go on.')) }),
    setAdvisor: (advisor) => client.setAdvisor?.(advisor) ?? Promise.resolve(),
    // A resumed game of a table (issue 753 step 4) may be against Claude: the advisor is set whenever a key is saved, and a
    // game against the built-in AI never asks it.
    ...(client.resumeGame === undefined
      ? {}
      : {
          async resumeGame() {
            const advisor = session.advisorForGame();
            await client.setAdvisor?.(advisor === null ? null : wrapForWorker(advisor));
            return (await client.resumeGame?.()) ?? null;
          },
        }),
  };
}
