// The setups of tools/ai/claude-games.ts that call Claude: the web app's own client (`apps/web/src/game/claude/client.ts`), so the
// prompts, the structured output, the time limits and the prompt cache are the game's. One client a game, as in the app. A setup is
// named as `claude-setup-spec.ts` says: a model, an optional effort (`@medium`) and the opponents' deck profiles (`+profile`).

import { createClaudeAdvisor } from '../../apps/web/src/game/claude/client.ts';
import type { ModelMode } from '../../apps/web/src/game/claude/settings.ts';
import { OFFLINE, type Setup } from './claude-games-core.ts';
import { clientOptionsOf, parseSetup } from './claude-setup-spec.ts';

/**
 * Who answers for each model part, and a guess of what a game costs at the app's effort. `tiers` is the app's default (Haiku checks,
 * Sonnet plans, Opus for an escalation); the others give every role to one model. The guesses are rough, from one recorded game of
 * the owner; the report has the real cost.
 */
export const CLAUDE_SETUPS: Readonly<Record<string, { mode: ModelMode; guessUsd: number }>> = {
  tiers: { mode: { kind: 'tiers' }, guessUsd: 0.1 },
  haiku: { mode: { kind: 'single', model: 'claude-haiku-5-5' }, guessUsd: 0.01 },
  sonnet: { mode: { kind: 'single', model: 'claude-sonnet-5-5' }, guessUsd: 0.12 },
  opus: { mode: { kind: 'single', model: 'claude-opus-5-5' }, guessUsd: 0.25 },
};

/** A guess of how much more a game costs at each effort than at the app's (more thinking is more output). Unmeasured. */
const EFFORT_GUESS = { low: 1, medium: 1.6, high: 2.5 } as const;

export const SETUP_NAMES: readonly string[] = [...Object.keys(CLAUDE_SETUPS), OFFLINE.name];

/** The setup `name`; `fetchWith` is the test seam of the client, `timeoutScale` multiplies the client's time limits. */
export function setupOf(
  name: string,
  apiKey: string,
  fetchWith?: typeof fetch,
  timeoutScale = 1,
): Setup {
  if (name === OFFLINE.name) return OFFLINE;
  const parsed = parseSetup(name, Object.keys(CLAUDE_SETUPS));
  if (!parsed.ok) throw new Error(`${parsed.error}; or ${OFFLINE.name}`);
  const { spec } = parsed;
  const found = CLAUDE_SETUPS[spec.model];
  if (found === undefined) throw new Error(`no setup "${name}"`);
  return {
    name,
    guessUsd: found.guessUsd * EFFORT_GUESS[spec.effort ?? 'low'],
    advisor: (onUsage) =>
      createClaudeAdvisor({
        apiKey,
        mode: found.mode,
        onUsage,
        timeoutScale,
        ...clientOptionsOf(spec),
        ...(fetchWith === undefined ? {} : { fetch: fetchWith }),
      }),
  };
}
