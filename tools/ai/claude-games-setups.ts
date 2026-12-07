// The setups of tools/ai/claude-games.ts that call Claude: the web app's own client (`apps/web/src/game/claude/client.ts`), so the
// prompts, the effort, the structured output, the time limits and the prompt cache are the game's. One client a game, as in the app.

import { createClaudeAdvisor } from '../../apps/web/src/game/claude/client.ts';
import type { ModelMode } from '../../apps/web/src/game/claude/settings.ts';
import { OFFLINE, type Setup } from './claude-games-core.ts';

/**
 * Who answers in each setup, and a guess of what a game costs. `tiers` is the app's default (Haiku checks, Sonnet plans, Opus for an
 * escalation); the others give every role to one model. The guesses are rough, from one recorded game of the owner; the report has
 * the real cost.
 */
export const CLAUDE_SETUPS: Readonly<Record<string, { mode: ModelMode; guessUsd: number }>> = {
  tiers: { mode: { kind: 'tiers' }, guessUsd: 0.1 },
  haiku: { mode: { kind: 'single', model: 'claude-haiku-5-5' }, guessUsd: 0.01 },
  sonnet: { mode: { kind: 'single', model: 'claude-sonnet-5-5' }, guessUsd: 0.12 },
  opus: { mode: { kind: 'single', model: 'claude-opus-5-5' }, guessUsd: 0.25 },
};

export const SETUP_NAMES: readonly string[] = [...Object.keys(CLAUDE_SETUPS), OFFLINE.name];

/** The setup `name`; `fetchWith` is the test seam of the client. */
export function setupOf(name: string, apiKey: string, fetchWith?: typeof fetch): Setup {
  if (name === OFFLINE.name) return OFFLINE;
  const found = CLAUDE_SETUPS[name];
  if (found === undefined) throw new Error(`no setup "${name}": use ${SETUP_NAMES.join(', ')}`);
  return {
    name,
    guessUsd: found.guessUsd,
    advisor: (onUsage) =>
      createClaudeAdvisor({
        apiKey,
        mode: found.mode,
        onUsage,
        ...(fetchWith === undefined ? {} : { fetch: fetchWith }),
      }),
  };
}
