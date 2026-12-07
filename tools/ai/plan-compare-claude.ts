// The arms of tools/ai/plan-compare.ts that call Claude: the web app's own client (`apps/web/src/game/claude/client.ts`), so the
// prompts, the effort, the structured output and the prompt cache are the game's. One model plays the planner; a position gets a new
// advisor, so its list of cards seen holds that position's cards only.

import type { PlanSummary, TokenUsage } from '@commander-arena/ai';
import { boardText } from '../../apps/web/src/game/claude/board-text.ts';
import { createClaudeAdvisor } from '../../apps/web/src/game/claude/client.ts';
import { callCostUsd, PRICES } from '../../apps/web/src/game/claude/prices.ts';
import { decklistsText, PLANNER_SYSTEM } from '../../apps/web/src/game/claude/prompt.ts';
import type { ClaudeModel } from '../../apps/web/src/game/claude/settings.ts';
import type { Arm, PlanAnswer } from './plan-compare-report.ts';

export const MODELS: Readonly<Record<string, ClaudeModel>> = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
};

/** `name`'s model as the planner, asked for the turn plan of a position as the game asks. */
export function claudeArm(name: string, apiKey: string, fetchWith?: typeof fetch): Arm {
  const model = MODELS[name];
  if (model === undefined) throw new Error(`no model for the arm "${name}"`);
  return {
    name,
    async ask(position, summary): Promise<PlanAnswer> {
      const advisor = createClaudeAdvisor({
        apiKey,
        mode: { kind: 'single', model },
        ...(fetchWith === undefined ? {} : { fetch: fetchWith }),
      });
      const started = performance.now();
      const reply = await advisor.plan({
        role: 'planner',
        seat: position.seat,
        reason: 'main',
        trigger: null,
        escalation: null,
        summary,
        previous: null,
      });
      const ms = performance.now() - started;
      const usage: TokenUsage | null = reply.usage ?? null;
      const tokens =
        usage === null
          ? null
          : {
              input: usage.input,
              output: usage.output,
              cacheRead: usage.cacheRead,
              cacheWrite: usage.cacheWrite,
            };
      const costUsd = callCostUsd(reply.model ?? model, usage);
      return reply.ok
        ? { plan: reply.plan, model: reply.model, failure: null, costUsd, ms, tokens }
        : {
            plan: null,
            model: reply.model,
            failure: `${reply.failure}: ${reply.message}`,
            costUsd,
            ms,
            tokens,
          };
    },
  };
}

/** A rough cost of one plan call of `name` at a position, before any call: what is sent at the input price, plus a short plan. */
export function roughCost(name: string, summary: PlanSummary): number {
  const price = PRICES[MODELS[name] ?? ''];
  if (price === undefined) return 0;
  const sent = PLANNER_SYSTEM.length + decklistsText(summary).length + boardText(summary).length;
  return ((sent / 3.5) * price.input + 250 * price.output) / 1_000_000;
}
