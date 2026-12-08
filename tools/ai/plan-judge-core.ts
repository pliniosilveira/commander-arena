// The Claude judge of tools/ai/plan-judge.ts (issue 846): a strong model compares two turn plans of the blind review blind and says
// why, so a person only checks its reasons instead of working out each turn. It reads the board as the planner did (the same text,
// with every card's rules text, the mana and the legal plays) and the two plans as moves with card names, never the planners'
// explanations (fine words must not win). Known biases of a model judge, and what is done about them:
// - order: a judge leans to the plan it reads first, so every pair is judged twice, in both orders; a verdict stands only when both
//   orders agree;
// - self-preference: a model may like its own plans, so a second judge of another model can be asked, and every judge must agree;
// - length: the plans are moves, so a long explanation cannot sway it.
// The API is called with the web app's copy of the SDK (resolved from apps/web; tools add no npm dependency) and the key in
// ANTHROPIC_API_KEY. The board goes first as a cached block, so the second order and the other pairs of a position read it from the
// prompt cache.

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { callCostUsd } from '../../apps/web/src/game/claude/prices.ts';
import type { ReviewData } from './plan-review-data.ts';

export const JUDGE_MODELS: Readonly<Record<string, string>> = {
  opus: 'claude-opus-5-5',
  sonnet: 'claude-sonnet-5-5',
  haiku: 'claude-haiku-5-5',
};

const EFFORTS = ['low', 'medium', 'high'] as const;
type Effort = (typeof EFFORTS)[number];

/** A verdict in the review's terms: plan a or plan b of the pair, equal, or both bad. */
export type JudgeVerdict = 'a' | 'b' | 'equal' | 'bad';

/** The judge's reasons, as it wrote them: "A" is the plan it read first in that call. */
export interface JudgeText {
  readonly facts: readonly string[];
  readonly aProblems: readonly string[];
  readonly bProblems: readonly string[];
  readonly reason: string;
  readonly confidence: 'low' | 'medium' | 'high';
}

export interface JudgeCall {
  readonly judge: string;
  readonly model: string;
  /** `ab`: the pair's plan a was shown as A; `ba`: plan b was. */
  readonly order: 'ab' | 'ba';
  /** Mapped back to the pair's plans. Null for a failed call. */
  readonly verdict: JudgeVerdict | null;
  readonly text: JudgeText | null;
  readonly failure: string | null;
  readonly costUsd: number;
  readonly ms: number;
}

export interface PairJudgment {
  /** The index of the pair in `ReviewData.pairs`. */
  readonly pair: number;
  readonly calls: readonly JudgeCall[];
  /** The verdict every call gave, `split` when they differ, `failed` when no call answered. */
  readonly verdict: JudgeVerdict | 'split' | 'failed';
}

export interface JudgmentsFile {
  /** The review id (`ReviewData.id`): the judgments of one plan-compare file only. */
  readonly review: string;
  readonly judges: readonly string[];
  readonly pairs: readonly PairJudgment[];
}

export const JUDGE_SYSTEM = `You judge turn plans in a game of Magic: The Gathering, Commander format (100-card singleton decks, 40 life, 21 commander damage from one commander loses). You get the board as the player whose turn it is sees it: you are that player ("You are seat N"). It lists every player's life and battlefield, your hand, every card's rules text, the mana you can make now and the plays legal now. Opponents' hands are hidden. Then two plans for your turn, Plan A and Plan B, as moves in order.

Decide which plan is the better turn for you. For each plan, check:
1. Can every move be made, in order? Count the mana: your untapped lands and mana sources, the plan's own land drop (does that land enter tapped?) and mana rocks it casts, against each spell's cost ("castNow" when given). A move that cannot be paid fails, and so does every move that needed it.
2. Does it use the turn well: the land drop, the mana, the cards that matter now? Or does it waste them?
3. Attacks: for each attacker, which untapped creatures of the defender can block it (flying needs flying or reach to block), would it die or trade badly, how much damage gets through? Is lethal damage available and missed? Does attacking leave you open to a deadly counterattack?
4. Threats: does it deal with the most dangerous thing on the board when it can? Is removal spent on a small target while a bigger one is out?
5. Risk: does it commit too much into a likely board wipe, or play into an obvious answer?
6. Cards and development: does it build toward winning?

Be concrete and brief: name cards, counts, power and toughness, mana. Write the facts you relied on (at most 6), each plan's clear mistakes (empty when none), then the verdict:
- "A" or "B": that plan is clearly the better turn;
- "equal": both are fine and about as good, or differ in nothing that matters;
- "both bad": each has a clear mistake and neither is a good turn.
When the difference is small or unclear, say "equal". Judge only the moves shown.`;

export const JUDGMENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['facts', 'plan_a_mistakes', 'plan_b_mistakes', 'verdict', 'confidence', 'reason'],
  properties: {
    facts: { type: 'array', items: { type: 'string' } },
    plan_a_mistakes: { type: 'array', items: { type: 'string' } },
    plan_b_mistakes: { type: 'array', items: { type: 'string' } },
    verdict: { type: 'string', enum: ['A', 'B', 'equal', 'both bad'] },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    reason: { type: 'string' },
  },
} as const;

/** The plans block of a call: the first plan shown as A. */
export function plansText(first: readonly string[], second: readonly string[]): string {
  const list = (moves: readonly string[]) => moves.map((m, i) => `${i + 1}. ${m}`).join('\n');
  return `Plan A:\n${list(first)}\n\nPlan B:\n${list(second)}`;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const strings = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];

/** The judge's answer, or null when it is not one. */
export function parseJudgment(
  json: unknown,
): { verdict: 'A' | 'B' | 'equal' | 'both bad'; text: JudgeText } | null {
  if (!isRecord(json)) return null;
  const { verdict, confidence, reason } = json;
  if (verdict !== 'A' && verdict !== 'B' && verdict !== 'equal' && verdict !== 'both bad') {
    return null;
  }
  if (confidence !== 'low' && confidence !== 'medium' && confidence !== 'high') return null;
  if (typeof reason !== 'string') return null;
  return {
    verdict,
    text: {
      facts: strings(json.facts),
      aProblems: strings(json.plan_a_mistakes),
      bProblems: strings(json.plan_b_mistakes),
      reason,
      confidence,
    },
  };
}

/** The verdict of a pair from its calls: what every answered call says, or split. */
export function combine(calls: readonly JudgeCall[]): PairJudgment['verdict'] {
  const answered = calls.flatMap((c) => (c.verdict === null ? [] : [c.verdict]));
  const [first] = answered;
  if (first === undefined) return 'failed';
  return answered.every((v) => v === first) ? first : 'split';
}

/** The judge `name`: a model, optionally @low, @medium or @high (high by default). Throws when it is not one. */
export function judgeSpec(name: string): { model: string; effort: Effort } {
  const m = /^([a-z]+)(?:@([a-z]+))?$/.exec(name);
  const model = m?.[1] === undefined ? undefined : JUDGE_MODELS[m[1]];
  const effort = (m?.[2] ?? 'high') as Effort;
  if (model === undefined || !EFFORTS.includes(effort)) {
    throw new Error(
      `"${name}" is not a judge: use ${Object.keys(JUDGE_MODELS).join(', ')}, optionally @${EFFORTS.join('|')}`,
    );
  }
  return { model, effort };
}

interface Usage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_read_input_tokens?: number | null;
  readonly cache_creation_input_tokens?: number | null;
}

interface MessageLike {
  readonly model: string;
  readonly content: readonly { readonly type: string; readonly text?: string }[];
  readonly stop_reason: string | null;
  readonly usage: Usage;
}

/** The part of the SDK the judge uses. */
export interface JudgeSdk {
  readonly Anthropic: new (options: {
    apiKey: string;
    maxRetries: number;
    fetch?: typeof fetch;
  }) => {
    readonly messages: {
      create(body: unknown, options: { timeout: number }): Promise<MessageLike>;
    };
  };
}

/** The web app's copy of the SDK. */
export async function loadSdk(): Promise<JudgeSdk> {
  const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
  return (await import(pathToFileURL(require.resolve('@anthropic-ai/sdk')).href)) as JudgeSdk;
}

const MAX_TOKENS = 16_000;
const TIMEOUT_MS = 300_000;

export type Judge = (
  board: string,
  a: readonly string[],
  b: readonly string[],
  order: 'ab' | 'ba',
) => Promise<JudgeCall>;

/** The judge `name` (`judgeSpec`). One client for the whole run; `fetchWith` is the test seam. */
export function createJudge(
  name: string,
  apiKey: string,
  options: { readonly fetch?: typeof fetch; readonly sdk?: Promise<JudgeSdk> } = {},
): Judge {
  const { model, effort } = judgeSpec(name);
  const client = (options.sdk ?? loadSdk()).then(
    (sdk) =>
      new sdk.Anthropic({
        apiKey,
        maxRetries: 2,
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      }),
  );
  const redact = (text: string) => text.split(apiKey).join('[key]');
  return async (board, a, b, order) => {
    const [first, second] = order === 'ab' ? [a, b] : [b, a];
    const started = performance.now();
    const failed = (failure: string, costUsd = 0): JudgeCall => ({
      judge: name,
      model,
      order,
      verdict: null,
      text: null,
      failure,
      costUsd,
      ms: performance.now() - started,
    });
    let answer: MessageLike;
    try {
      answer = await (await client).messages.create(
        {
          model,
          max_tokens: MAX_TOKENS,
          thinking: { type: 'adaptive' },
          output_config: { effort, format: { type: 'json_schema', schema: JUDGMENT_SCHEMA } },
          system: [{ type: 'text', text: JUDGE_SYSTEM, cache_control: { type: 'ephemeral' } }],
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: board, cache_control: { type: 'ephemeral' } },
                { type: 'text', text: plansText(first, second) },
              ],
            },
          ],
        },
        { timeout: TIMEOUT_MS },
      );
    } catch (error) {
      return failed(redact(error instanceof Error ? error.message : String(error)));
    }
    const costUsd = callCostUsd(answer.model, {
      input: answer.usage.input_tokens,
      output: answer.usage.output_tokens,
      cacheRead: answer.usage.cache_read_input_tokens ?? 0,
      cacheWrite: answer.usage.cache_creation_input_tokens ?? 0,
    });
    if (answer.stop_reason === 'refusal') return failed('declined', costUsd);
    if (answer.stop_reason === 'max_tokens') return failed('the answer was cut off', costUsd);
    const text = answer.content.map((c) => (c.type === 'text' ? (c.text ?? '') : '')).join('');
    let parsed: ReturnType<typeof parseJudgment>;
    try {
      parsed = parseJudgment(JSON.parse(text));
    } catch {
      parsed = null;
    }
    if (parsed === null) return failed('the answer is not a judgment', costUsd);
    const shownFirst: JudgeVerdict = order === 'ab' ? 'a' : 'b';
    const shownSecond: JudgeVerdict = order === 'ab' ? 'b' : 'a';
    const verdict: JudgeVerdict =
      parsed.verdict === 'A'
        ? shownFirst
        : parsed.verdict === 'B'
          ? shownSecond
          : parsed.verdict === 'equal'
            ? 'equal'
            : 'bad';
    return {
      judge: name,
      model: answer.model,
      order,
      verdict,
      text: parsed.text,
      failure: null,
      costUsd,
      ms: performance.now() - started,
    };
  };
}

/** Every judge on pair `index` of the review, each in both orders (the board is then read from the prompt cache). */
export async function judgePair(
  judges: readonly Judge[],
  data: ReviewData,
  index: number,
): Promise<PairJudgment> {
  const pair = data.pairs[index];
  const position = pair === undefined ? undefined : data.positions[pair.position];
  const a = pair === undefined ? undefined : position?.groups[pair.a];
  const b = pair === undefined ? undefined : position?.groups[pair.b];
  if (position === undefined || a === undefined || b === undefined) {
    throw new Error(`the review has no pair ${index}`);
  }
  const board = `${position.board}\n\nOpponents' hands are hidden.`;
  const calls = (
    await Promise.all(
      judges.map(async (judge) => [
        await judge(board, a.moves, b.moves, 'ab'),
        await judge(board, a.moves, b.moves, 'ba'),
      ]),
    )
  ).flat();
  return { pair: index, calls, verdict: combine(calls) };
}

/** A rough cost of judging pair `index` with `judges`, before any call: what is sent at the input price, plus a guessed answer. */
export function roughPairCost(judges: readonly string[], data: ReviewData, index: number): number {
  const pair = data.pairs[index];
  const position = pair === undefined ? undefined : data.positions[pair.position];
  if (pair === undefined || position === undefined) return 0;
  const sent =
    JUDGE_SYSTEM.length +
    position.board.length +
    plansText(position.groups[pair.a]?.moves ?? [], position.groups[pair.b]?.moves ?? []).length;
  return judges.reduce((n, name) => {
    const { model, effort } = judgeSpec(name);
    // Unmeasured guesses of the thinking and the answer at each effort.
    const output = { low: 800, medium: 1500, high: 3000 }[effort];
    const usage = { input: sent / 3.5, output, cacheRead: 0, cacheWrite: 0 };
    return n + 2 * callCostUsd(model, usage);
  }, 0);
}
