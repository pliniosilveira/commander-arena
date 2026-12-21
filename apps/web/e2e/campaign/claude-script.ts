/**
 * A scripted Claude for the campaign browser tests (issue 1175): the page's real API clients, prompts, schema checks and cost
 * counting run, and only Anthropic's answers are canned. Requests to `api.anthropic.com` are answered from queues:
 *
 * - the Dungeon Master's calls, streamed (server-sent events) in their structured format, told apart by the format's schema: a plan
 *   (`pitch`), a scene (`narration`) or a summary (`summary`);
 * - the deck builder's calls (they carry `tools`), one JSON message each: a tool call, then the next, then a closing text.
 *
 * Every request body is kept, so a test can check what the DM was told. A placeholder key is saved in the page; it never reaches
 * Anthropic. SYNTHETIC: every reply here is made up.
 */
import type { Page, Route } from '@playwright/test';

export const PLACEHOLDER_KEY = 'sk-ant-e2e-placeholder-not-a-key';
const KEY_STORAGE = 'commander-arena.claude.key';

export interface ClaudeScript {
  readonly plans: object[];
  readonly scenes: object[];
  /** The builder's replies, in order: from `builderReplies`. */
  readonly builder?: object[];
}

export interface ScriptedCall {
  readonly kind: 'plan' | 'scene' | 'fold' | 'builder';
  /** The request's messages, as one text: what Claude would have read after the system prompt. */
  readonly text: string;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-expose-headers': '*',
};

const USAGE = {
  input_tokens: 4000,
  output_tokens: 600,
  cache_read_input_tokens: 2000,
  cache_creation_input_tokens: 0,
};

/** A streamed message whose only text is `text`, in the events the SDK reads. */
function sse(text: string, model: string): string {
  const events: string[] = [];
  const event = (type: string, data: object) =>
    events.push(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  event('message_start', {
    message: {
      id: 'msg_e2e',
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { ...USAGE, output_tokens: 1 },
    },
  });
  event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  for (let i = 0; i < text.length; i += 40) {
    event('content_block_delta', {
      index: 0,
      delta: { type: 'text_delta', text: text.slice(i, i + 40) },
    });
  }
  event('content_block_stop', { index: 0 });
  event('message_delta', {
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: USAGE.output_tokens },
  });
  event('message_stop', {});
  return events.join('');
}

function textOf(body: { messages?: { content: unknown }[] }): string {
  return (body.messages ?? [])
    .map((m) =>
      typeof m.content === 'string'
        ? m.content
        : (m.content as { type: string; text?: string; content?: unknown }[])
            .map((c) => c.text ?? (typeof c.content === 'string' ? c.content : ''))
            .join('\n'),
    )
    .join('\n');
}

function formatOf(body: Record<string, unknown>): 'plan' | 'scene' | 'fold' {
  const format = (body.output_config as { format?: { schema?: { properties?: object } } })?.format;
  const properties = format?.schema?.properties ?? {};
  if ('pitch' in properties) return 'plan';
  if ('narration' in properties) return 'scene';
  return 'fold';
}

/** Answers the page's calls to Anthropic from `script`; the returned list fills with every call as it comes. */
export async function scriptClaude(page: Page, script: ClaudeScript): Promise<ScriptedCall[]> {
  const calls: ScriptedCall[] = [];
  const plans = [...script.plans];
  const scenes = [...script.scenes];
  const builder = [...(script.builder ?? [])];
  await page.addInitScript(([storage, key]) => localStorage.setItem(storage, key), [
    KEY_STORAGE,
    PLACEHOLDER_KEY,
  ] as const);
  await page.route('https://api.anthropic.com/**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const body = request.postDataJSON() as Record<string, unknown>;
    const text = textOf(body as { messages?: { content: unknown }[] });
    if (Array.isArray(body.tools)) {
      calls.push({ kind: 'builder', text });
      const next = builder.shift();
      if (next === undefined) throw new Error('the script has no builder reply left');
      await route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json', 'request-id': 'req_e2e' },
        body: JSON.stringify({
          id: `msg_e2e_${calls.length}`,
          type: 'message',
          role: 'assistant',
          model: 'claude-sonnet-5-5',
          stop_sequence: null,
          usage: USAGE,
          ...next,
        }),
      });
      return;
    }
    const kind = formatOf(body);
    calls.push({ kind, text });
    const reply =
      kind === 'plan'
        ? plans.shift()
        : kind === 'scene'
          ? scenes.shift()
          : { summary: 'The story so far, in short.' };
    if (reply === undefined) throw new Error(`the script has no ${kind} reply left`);
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream', 'request-id': 'req_e2e' },
      body: sse(JSON.stringify(reply), String(body.model ?? 'claude-sonnet-5-5')),
    });
  });
  return calls;
}

/** The builder's replies for one enemy deck: build it around `commander`, finish it as `name`, then a closing word. */
export function builderReplies(commander: string, name: string): object[] {
  return [
    {
      content: [
        {
          type: 'tool_use',
          id: 'tool_e2e_1',
          name: 'build_deck',
          input: { commanders: [commander] },
        },
      ],
      stop_reason: 'tool_use',
    },
    {
      content: [{ type: 'tool_use', id: 'tool_e2e_2', name: 'finish', input: { deck_name: name } }],
      stop_reason: 'tool_use',
    },
    { content: [{ type: 'text', text: 'The enemy deck is ready.' }], stop_reason: 'end_turn' },
  ];
}

export const PLAN = {
  message: 'A short sea mystery. Shall we begin?',
  title: 'The Drowned Bell',
  pitch: 'A bell rings under the harbor every night, and the city above goes quiet.',
  setting: 'Sea Gate, a port city',
  tone: 'Moody mystery',
  difficulty: 'normal',
  battles: 3,
  scenes: 30,
  secretNotes: 'The harbor master rings the bell.',
};

/** A scene reply: the given fields over a quiet scene with two choices. */
export function scene(extra: object = {}): object {
  return {
    narration: 'Fog rolls over Sea Gate. An old fisher waves you toward the pier.',
    choices: ['Walk to the pier', 'Ask about the bell'],
    characters: [],
    factions: [],
    flagsAdded: [],
    flagsRemoved: [],
    enemyShift: 0,
    secretNotes: null,
    battle: null,
    end: false,
    cards: [],
    questsReleased: [],
    mentions: [],
    ...extra,
  };
}
