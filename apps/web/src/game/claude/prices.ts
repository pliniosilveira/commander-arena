/**
 * Anthropic's list prices of the Claude opponent's models, in US dollars per million tokens (issue 624): the cost
 * estimates of the Claude page, the Settings line and the call log are read from here. An estimate only.
 */
import type { TokenUsage } from '@commander-arena/ai';

export const PRICES: Readonly<
  Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>
> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

/**
 * Output tokens a second, by model, as measured in the owner's three-player game (output tokens over latency of
 * the calls that answered: Haiku 112, Sonnet 46, Opus 79): the estimate of a call the client gave up on.
 */
export const OUTPUT_TOKENS_PER_SECOND: Readonly<Record<string, number>> = {
  'claude-haiku-5-5': 110,
  'claude-sonnet-5-5': 45,
  'claude-opus-5-5': 80,
};

/** About four characters of JSON a token: the estimate of the input of a call that gave no usage back. */
export const CHARS_PER_TOKEN = 4;

/**
 * The estimated usage of a call the client gave up on (a timeout): the request's size as uncached input, and the
 * time it ran at the model's output rate. Marked `estimated`.
 */
export function abortedUsage(model: string, requestChars: number, elapsedMs: number): TokenUsage {
  return {
    input: Math.ceil(requestChars / CHARS_PER_TOKEN),
    output: Math.round((Math.max(0, elapsedMs) / 1000) * (OUTPUT_TOKENS_PER_SECOND[model] ?? 50)),
    cacheRead: 0,
    cacheWrite: 0,
    estimated: true,
  };
}

/** The estimated cost of one call in US dollars; 0 for a model without a known price or a call with no tokens. */
export function callCostUsd(model: string | null, usage: TokenUsage | null): number {
  const p = model === null ? undefined : PRICES[model];
  if (p === undefined || usage === null) return 0;
  return (
    (usage.input * p.input +
      usage.output * p.output +
      usage.cacheRead * p.cacheRead +
      usage.cacheWrite * p.cacheWrite) /
    1_000_000
  );
}
