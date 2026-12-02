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
