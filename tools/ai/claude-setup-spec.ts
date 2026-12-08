// The names of the Claude setups of tools/ai/plan-compare.ts and tools/ai/claude-games.ts (issue 846: what model to call, and what
// effort to use, measured instead of guessed): a model, then optionally "@" and a thinking effort, then optionally "+profile" for the
// opponents' deck profiles in the prompt. `sonnet`, `sonnet@medium`, `opus@high+profile`. Without "@" the effort is the app's
// (`EFFORT` of apps/web/src/game/claude/client.ts); the effort given applies to every role the setup calls.

import type { Effort } from '../../apps/web/src/game/claude/client.ts';

export const EFFORTS: readonly Effort[] = ['low', 'medium', 'high'];

export interface SetupSpec {
  /** The name as given, for the report. */
  readonly name: string;
  /** The model part: one of the names the tool knows. */
  readonly model: string;
  /** The effort given, or null for the app's. */
  readonly effort: Effort | null;
  /** Whether the prompt carries the opponents' deck profiles. */
  readonly profiles: boolean;
}

const SPEC = /^([a-z]+)(?:@([a-z]+))?(\+profile)?$/;

/** The setup `name` means, or why it is not one; `models` are the model parts the tool knows. */
export function parseSetup(
  name: string,
  models: readonly string[],
): { ok: true; spec: SetupSpec } | { ok: false; error: string } {
  const m = SPEC.exec(name);
  const usage = `use a model (${models.join(', ')}), optionally @${EFFORTS.join('|')}, optionally +profile; for example sonnet@medium+profile`;
  if (m === null) return { ok: false, error: `"${name}" is not a setup: ${usage}` };
  const [, model = '', effort, profile] = m;
  if (!models.includes(model)) return { ok: false, error: `unknown model "${model}": ${usage}` };
  if (effort !== undefined && !(EFFORTS as readonly string[]).includes(effort)) {
    return { ok: false, error: `unknown effort "${effort}": ${usage}` };
  }
  return {
    ok: true,
    spec: {
      name,
      model,
      effort: (effort as Effort | undefined) ?? null,
      profiles: profile !== undefined,
    },
  };
}

/** The client options a spec adds: the effort of every role, the deck profiles. */
export function clientOptionsOf(spec: SetupSpec): {
  effort?: { checker: Effort; planner: Effort; escalation: Effort };
  opponentProfiles?: true;
} {
  return {
    ...(spec.effort === null
      ? {}
      : { effort: { checker: spec.effort, planner: spec.effort, escalation: spec.effort } }),
    ...(spec.profiles ? { opponentProfiles: true as const } : {}),
  };
}
