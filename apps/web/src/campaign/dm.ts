/**
 * The Dungeon Master's calls (issue 1175): a plan, a scene, a new summary. Each call asks for a reply in one of the formats of
 * `schema.ts` and checks it; a reply that fails the check, a refusal or a cut-off reply is a problem the player can retry, and
 * nothing is saved from it.
 *
 * The API is passed in (`DmApi`), so the tests answer with recorded replies and no network (`claude.ts` is the real one).
 */
import type { TokenUsage } from '@commander-arena/ai';
import type { z } from 'zod';
import {
  campaignBlock,
  DM_SYSTEM,
  FOLD_SYSTEM,
  foldBlock,
  PLAN_SYSTEM,
  planBlock,
  type SceneContext,
  sceneBlock,
} from './prompt';
import {
  type CampaignState,
  foldReplySchema,
  type PlanReply,
  planReplySchema,
  type SceneRecord,
  type SceneReply,
  sceneReplySchema,
} from './schema';

export const DM_FORMATS = {
  plan: planReplySchema,
  scene: sceneReplySchema,
  fold: foldReplySchema,
} as const;
export type DmFormat = keyof typeof DM_FORMATS;

/** Plans and scenes go to the planner's model (Sonnet by default); summaries to the cheaper checker's (Haiku). */
export type DmRole = 'planner' | 'checker';

export interface DmCall {
  readonly role: DmRole;
  readonly system: string;
  /** Text that stays the same between calls, before `message`, with a cache breakpoint after it. */
  readonly cached: string | null;
  readonly message: string;
  readonly format: DmFormat;
  /** The reply's text as it arrives. */
  readonly onText?: (delta: string) => void;
}

export interface DmAnswer {
  readonly text: string;
  readonly stopReason: string | null;
  readonly model: string;
  readonly usage: TokenUsage;
}

export interface DmApi {
  /** Throws an `Error` whose message the player can read (a bad key, no connection, a rate limit). */
  create(call: DmCall): Promise<DmAnswer>;
}

export interface CallCost {
  readonly model: string;
  readonly usage: TokenUsage;
}

export type DmResult<T> =
  | { readonly ok: true; readonly value: T; readonly cost: CallCost }
  | { readonly ok: false; readonly problem: string; readonly cost: CallCost | null };

/** The reply's text checked against its format. */
export function readReply<F extends DmFormat>(
  format: F,
  answer: DmAnswer,
): { ok: true; value: z.infer<(typeof DM_FORMATS)[F]> } | { ok: false; problem: string } {
  if (answer.stopReason === 'refusal') {
    return { ok: false, problem: 'Claude declined to write this part of the story.' };
  }
  if (answer.stopReason === 'max_tokens') {
    return { ok: false, problem: "Claude's reply was cut off before it was complete." };
  }
  let json: unknown;
  try {
    json = JSON.parse(answer.text);
  } catch {
    return { ok: false, problem: "Claude's reply was not in the expected format." };
  }
  const checked = DM_FORMATS[format].safeParse(json);
  if (!checked.success) {
    const first = checked.error.issues[0];
    const where =
      first === undefined ? '' : ` (${first.path.join('.') || 'reply'}: ${first.message})`;
    return { ok: false, problem: `Claude's reply was not in the expected format${where}.` };
  }
  return { ok: true, value: checked.data as z.infer<(typeof DM_FORMATS)[F]> };
}

async function ask<F extends DmFormat>(
  api: DmApi,
  call: DmCall & { readonly format: F },
): Promise<DmResult<z.infer<(typeof DM_FORMATS)[F]>>> {
  let answer: DmAnswer;
  try {
    answer = await api.create(call);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, problem: `The call to Claude failed: ${reason}.`, cost: null };
  }
  const cost = { model: answer.model, usage: answer.usage };
  const read = readReply(call.format, answer);
  return read.ok
    ? { ok: true, value: read.value, cost }
    : { ok: false, problem: read.problem, cost };
}

/** The DM's proposal: a first plan, or the plan on the table changed as the conversation asks. */
export function proposePlan(
  api: DmApi,
  state: CampaignState,
  commander: string,
): Promise<DmResult<PlanReply>> {
  return ask(api, {
    role: 'planner',
    system: PLAN_SYSTEM,
    cached: null,
    message: planBlock(state, commander),
    format: 'plan',
  });
}

/** One scene. `onNarration` gets the narration so far as it arrives. */
export function playScene(
  api: DmApi,
  context: SceneContext & { readonly commander: string },
  onNarration?: (narration: string) => void,
): Promise<DmResult<SceneReply>> {
  let text = '';
  return ask(api, {
    role: 'planner',
    system: DM_SYSTEM,
    cached: campaignBlock(context.state, context.commander),
    message: sceneBlock(context),
    format: 'scene',
    ...(onNarration === undefined
      ? {}
      : {
          onText: (delta: string) => {
            text += delta;
            onNarration(partialNarration(text));
          },
        }),
  });
}

/** The summary with these scenes folded in. */
export async function foldSummary(
  api: DmApi,
  summary: string,
  scenes: readonly { readonly seq: number; readonly scene: SceneRecord }[],
): Promise<DmResult<string>> {
  const result = await ask(api, {
    role: 'checker',
    system: FOLD_SYSTEM,
    cached: null,
    message: foldBlock(summary, scenes),
    format: 'fold',
  });
  return result.ok ? { ...result, value: result.value.summary } : result;
}

const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
};

/**
 * The value of the reply's `narration` field so far, from the start of its JSON text: what the scene screen shows while the reply
 * streams. Empty until the field starts; an escape cut in half waits for the rest.
 */
export function partialNarration(json: string): string {
  const start = /"narration"\s*:\s*"/.exec(json);
  if (start === null) return '';
  let out = '';
  for (let i = start.index + start[0].length; i < json.length; i += 1) {
    const ch = json[i];
    if (ch === '"') break;
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = json[i + 1];
    if (next === undefined) break;
    if (next === 'u') {
      const hex = json.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) break;
      out += String.fromCharCode(Number.parseInt(hex, 16));
      i += 5;
      continue;
    }
    out += ESCAPES[next] ?? next;
    i += 1;
  }
  return out;
}
