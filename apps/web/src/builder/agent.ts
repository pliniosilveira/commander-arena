/**
 * The deck builder's conversation with Claude (issue 1174): one turn runs from the player's message until Claude
 * answers in words, calling the tools as often as it needs (at most `MAX_STEPS` calls to the API). The history is kept
 * by the caller, so the player can ask for changes in later turns with everything Claude saw.
 *
 * The API is passed in (`BuilderApi`), so the tests answer with recorded replies and no network.
 */
import { BUILDER_SYSTEM } from './prompt';
import type { BuilderSession } from './session';
import { type Finished, runTool, TOOLS } from './tools';

export interface TextBlock {
  readonly type: 'text';
  readonly text: string;
}
export interface ToolUseBlock {
  readonly type: 'tool_use';
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}
/** Any other block (thinking) is sent back as it came. */
export type AnswerBlock = TextBlock | ToolUseBlock | { readonly type: string };

export interface BuilderAnswer {
  readonly content: readonly AnswerBlock[];
  readonly stop_reason: string | null;
  readonly model: string;
  readonly usage: {
    readonly input_tokens: number;
    readonly output_tokens: number;
    readonly cache_read_input_tokens?: number | null;
    readonly cache_creation_input_tokens?: number | null;
  };
}

export type HistoryMessage =
  | { readonly role: 'user'; readonly content: readonly unknown[] }
  | { readonly role: 'assistant'; readonly content: readonly AnswerBlock[] };

export interface BuilderCall {
  readonly system: string;
  readonly tools: typeof TOOLS;
  readonly messages: readonly HistoryMessage[];
}

export interface BuilderApi {
  create(call: BuilderCall): Promise<BuilderAnswer>;
}

export interface BuilderUsage {
  readonly model: string;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export type BuilderEvent =
  | { readonly kind: 'step'; readonly text: string }
  | { readonly kind: 'reply'; readonly text: string }
  | { readonly kind: 'finished'; readonly deck: Finished };

/** The most API calls in one turn; a build takes about 5 to 15. */
export const MAX_STEPS = 30;

export interface TurnOptions {
  readonly api: BuilderApi;
  readonly session: BuilderSession;
  /** The conversation so far; the turn appends to it. */
  readonly history: HistoryMessage[];
  readonly message: string;
  readonly onEvent?: (event: BuilderEvent) => void;
  readonly onUsage?: (usage: BuilderUsage) => void;
  readonly maxSteps?: number;
}

export interface TurnResult {
  /** Claude's words to the player in this turn. */
  readonly reply: string;
  /** The deck of the last `finish` in this turn, if any. */
  readonly finished: Finished | null;
  /** Why the turn stopped early, if it did. */
  readonly problem: string | null;
}

function list(value: unknown): string {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string').join(', ') : '';
}

/** A plain-words line for the progress list. */
export function stepText(name: string, input: unknown): string {
  const i = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  switch (name) {
    case 'search_cards':
      return `Searching cards: ${typeof i.query === 'string' ? i.query : ''}`;
    case 'card_details':
      return `Reading ${list(i.names)}`;
    case 'build_deck':
      return `Building the deck around ${list(i.commanders)}`;
    case 'swap_cards': {
      const out = list(i.remove);
      const into = list(i.add);
      return `Swapping${out ? ` out ${out}` : ''}${into ? ` in ${into}` : ''}`;
    }
    case 'finish':
      return 'Finishing the deck';
    default:
      return name;
  }
}

function userMessage(history: HistoryMessage[], text: string): void {
  const last = history[history.length - 1];
  // A turn that stopped after tool results leaves a user message last: the new words join it, so roles alternate.
  if (last?.role === 'user') {
    history[history.length - 1] = {
      role: 'user',
      content: [...last.content, { type: 'text', text }],
    };
  } else {
    history.push({ role: 'user', content: [{ type: 'text', text }] });
  }
}

export async function runTurn(options: TurnOptions): Promise<TurnResult> {
  const { api, session, history } = options;
  const maxSteps = options.maxSteps ?? MAX_STEPS;
  userMessage(history, options.message);
  const replies: string[] = [];
  let finished: Finished | null = null;

  for (let step = 0; step < maxSteps; step += 1) {
    const answer = await api.create({ system: BUILDER_SYSTEM, tools: TOOLS, messages: history });
    options.onUsage?.({
      model: answer.model,
      input: answer.usage.input_tokens,
      output: answer.usage.output_tokens,
      cacheRead: answer.usage.cache_read_input_tokens ?? 0,
      cacheWrite: answer.usage.cache_creation_input_tokens ?? 0,
    });
    history.push({ role: 'assistant', content: answer.content });
    for (const block of answer.content) {
      if (block.type === 'text' && 'text' in block && block.text.trim() !== '') {
        replies.push(block.text.trim());
        options.onEvent?.({ kind: 'reply', text: block.text.trim() });
      }
    }
    if (answer.stop_reason === 'refusal') {
      return { reply: replies.join('\n\n'), finished, problem: 'Claude declined this request.' };
    }
    if (answer.stop_reason === 'max_tokens') {
      return { reply: replies.join('\n\n'), finished, problem: 'Claude’s answer was cut off.' };
    }
    const calls = answer.content.filter((b): b is ToolUseBlock => b.type === 'tool_use');
    if (answer.stop_reason !== 'tool_use' || calls.length === 0) {
      return { reply: replies.join('\n\n'), finished, problem: null };
    }
    const results: unknown[] = [];
    for (const call of calls) {
      options.onEvent?.({ kind: 'step', text: stepText(call.name, call.input) });
      const outcome = await runTool(session, call.name, call.input);
      if (outcome.finished !== undefined) {
        finished = outcome.finished;
        options.onEvent?.({ kind: 'finished', deck: outcome.finished });
      }
      results.push({
        type: 'tool_result',
        tool_use_id: call.id,
        content: outcome.content,
        ...(outcome.isError ? { is_error: true } : {}),
      });
    }
    history.push({ role: 'user', content: results });
  }
  return {
    reply: replies.join('\n\n'),
    finished,
    problem: `Claude used its ${maxSteps} steps for this message; ask it to go on.`,
  };
}
