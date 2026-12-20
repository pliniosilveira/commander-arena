/**
 * The Dungeon Master's calls to Anthropic's Messages API (issue 1175), from the browser with the player's own key, as the deck
 * builder and the Claude opponent do: the same key and model settings, the SDK loaded on the first call. Plans and scenes go to the
 * planner's model (Sonnet by default), summaries to the checker's (Haiku by default), with adaptive thinking.
 *
 * Every reply is asked for in its format (structured outputs, `output_config.format`) and streamed, so the scene screen can show
 * the narration as it arrives. The fixed instructions and the campaign's own block are prompt-cache breakpoints. The key is never
 * logged and is removed from error messages.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { FALLBACK_BETA } from '../game/claude/client';
import { type ModelMode, modelFor } from '../game/claude/settings';
import { DM_FORMATS, type DmAnswer, type DmApi, type DmCall } from './dm';

type Sdk = typeof import('@anthropic-ai/sdk');
type Body = Parameters<Anthropic['beta']['messages']['stream']>[0];

export const DM_MAX_TOKENS = 16000;
export const DM_TIMEOUT_MS = 180_000;

export interface DmApiOptions {
  readonly apiKey: string;
  readonly mode: ModelMode;
  /** Test seam: the fetch the SDK uses. */
  readonly fetch?: typeof fetch;
  /** Test seam: how the SDK is loaded. */
  readonly loadSdk?: () => Promise<Sdk>;
}

/** The request body of a call, apart from the model: what the tests check. */
export function dmBody(call: DmCall, model: string): Record<string, unknown> {
  const content: Record<string, unknown>[] = [];
  if (call.cached !== null) {
    content.push({ type: 'text', text: call.cached, cache_control: { type: 'ephemeral' } });
  }
  content.push({ type: 'text', text: call.message });
  return {
    model,
    max_tokens: DM_MAX_TOKENS,
    betas: [FALLBACK_BETA],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: {
      effort: call.role === 'planner' ? 'medium' : 'low',
      format: zodOutputFormat(DM_FORMATS[call.format]),
    },
    system: [{ type: 'text', text: call.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
  };
}

export function createDmApi(options: DmApiOptions): DmApi {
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
    async create(call: DmCall): Promise<DmAnswer> {
      const { sdk, client } = await load();
      const model = modelFor(options.mode, call.role);
      try {
        const stream = client.beta.messages.stream(dmBody(call, model) as unknown as Body, {
          timeout: DM_TIMEOUT_MS,
        });
        if (call.onText !== undefined) stream.on('text', call.onText);
        const message = await stream.finalMessage();
        const text = message.content
          .map((block) => (block.type === 'text' ? block.text : ''))
          .join('');
        return {
          text,
          stopReason: message.stop_reason,
          model: message.model,
          usage: {
            input: message.usage.input_tokens,
            output: message.usage.output_tokens,
            cacheRead: message.usage.cache_read_input_tokens ?? 0,
            cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
          },
        };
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
