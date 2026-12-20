/**
 * The deck builder's calls to Anthropic's Messages API (issue 1174), from the browser with the player's own key, as
 * the Claude opponent does (`game/claude/client.ts`): the same key and model settings, the SDK loaded on the first
 * call. The builder uses the planner's model (Sonnet by default) with adaptive thinking.
 *
 * The static part (tools and system prompt) and the conversation so far are prompt-cache breakpoints, so each call of
 * a build pays the full price only for what is new. The key is never logged and is removed from error messages.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { FALLBACK_BETA } from '../game/claude/client';
import { type ModelMode, modelFor } from '../game/claude/settings';
import type { BuilderAnswer, BuilderApi, BuilderCall } from './agent';

type Sdk = typeof import('@anthropic-ai/sdk');
type Body = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

export const BUILDER_MAX_TOKENS = 16000;
export const BUILDER_TIMEOUT_MS = 120_000;

export interface BuilderApiOptions {
  readonly apiKey: string;
  readonly mode: ModelMode;
  /** Test seam: the fetch the SDK uses. */
  readonly fetch?: typeof fetch;
  /** Test seam: how the SDK is loaded. */
  readonly loadSdk?: () => Promise<Sdk>;
}

/** A copy of the messages with a cache breakpoint on the last block of the last one. */
export function withCacheBreakpoint(messages: BuilderCall['messages']): unknown[] {
  return messages.map((message, i) => {
    if (i !== messages.length - 1 || message.content.length === 0) return message;
    const content = [...message.content] as Record<string, unknown>[];
    const last = content[content.length - 1];
    if (last !== undefined && (last.type === 'text' || last.type === 'tool_result')) {
      content[content.length - 1] = { ...last, cache_control: { type: 'ephemeral' } };
    }
    return { ...message, content };
  });
}

export function createBuilderApi(options: BuilderApiOptions): BuilderApi {
  const { apiKey } = options;
  let loaded: Promise<{ sdk: Sdk; client: Anthropic }> | null = null;
  const load = () => {
    loaded ??= (options.loadSdk ?? (() => import('@anthropic-ai/sdk')))().then((sdk) => ({
      sdk,
      client: new sdk.Anthropic({
        apiKey,
        dangerouslyAllowBrowser: true,
        maxRetries: 1,
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      }),
    }));
    return loaded;
  };
  const redact = (text: string) => text.split(apiKey).join('[key]');

  return {
    async create(call: BuilderCall): Promise<BuilderAnswer> {
      const { sdk, client } = await load();
      const body = {
        model: modelFor(options.mode, 'planner'),
        max_tokens: BUILDER_MAX_TOKENS,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        system: [{ type: 'text', text: call.system, cache_control: { type: 'ephemeral' } }],
        tools: call.tools,
        messages: withCacheBreakpoint(call.messages),
      } as unknown as Body;
      try {
        const answer = await client.beta.messages.create(body, { timeout: BUILDER_TIMEOUT_MS });
        return answer as unknown as BuilderAnswer;
      } catch (error) {
        if (error instanceof sdk.AuthenticationError) {
          throw new Error(
            redact(error.message).includes('CORS requests are not allowed')
              ? 'this Anthropic organization does not allow calls from a browser'
              : 'the API key was refused',
          );
        }
        if (error instanceof sdk.RateLimitError)
          throw new Error('rate limited by the API: try again in a minute');
        if (error instanceof sdk.APIConnectionTimeoutError)
          throw new Error('the call to Claude timed out');
        if (error instanceof sdk.APIConnectionError) throw new Error('no connection to the API');
        throw new Error(redact(error instanceof Error ? error.message : String(error)));
      }
    },
  };
}
