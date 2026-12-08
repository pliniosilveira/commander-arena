/**
 * The Claude advisor's API client (issue 624) with the real SDK and a fake `fetch`: no key, no network. It checks
 * the request each role sends (model, adaptive thinking, effort, structured output, the refusal fallback, prompt
 * caching) and how answers, refusals and errors come back. The key used here is SYNTHETIC.
 */

import * as realSdk from '@anthropic-ai/sdk';
import type { PlanOpponent, PlanRequest, PlanSummary } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import {
  type CallUsage,
  createClaudeAdvisor,
  FALLBACK_BETA,
  TIMEOUT_MS,
} from '../src/game/claude/client';
import { abortedUsage, callCostUsd, PRICES } from '../src/game/claude/prices';
import { decklistsText, PLANNER_SYSTEM, profilesText } from '../src/game/claude/prompt';

const KEY = 'sk-ant-SYNTHETIC-test-key-000000';

const summary: PlanSummary = {
  you: 1,
  turn: 3,
  activeSeat: 1,
  step: 'precombatMain',
  seats: [],
  battlefield: [],
  yourHand: [],
  commandZone: [],
  graveyards: [],
  exile: [],
  stack: [],
  combat: [],
  commanderDamage: {},
  manaNow: [],
  legalNow: ['playLand o5 (Forest)'],
  decklists: [{ seat: 0, cards: ['1 Sol Ring'] }],
};

const request = (role: PlanRequest['role']): PlanRequest => ({
  role,
  seat: 1,
  reason: 'main',
  trigger: null,
  escalation: null,
  summary,
  previous: null,
});

const NO_CAN: PlanOpponent['can'] = {
  removal: 0,
  wipe: 0,
  counter: 0,
  haste: 0,
  hasteGiver: 0,
  flash: 0,
  trick: 0,
  fog: 0,
  reach: 0,
  extraCombat: 0,
};

const PLAN = { rationale: 'Land, then pass.', steps: [], responses: [], blocks: [] };

interface Sent {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

function message(text: string, extra: Record<string, unknown> = {}) {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_details: null,
    stop_sequence: null,
    usage: {
      input_tokens: 120,
      output_tokens: 40,
      cache_read_input_tokens: 900,
      cache_creation_input_tokens: 0,
    },
    ...extra,
  };
}

/** A fetch that records each request and answers with `status` and `body`. */
function fakeFetch(
  answer: (body: Record<string, unknown>) => { status: number; body: unknown } | Error,
) {
  const sent: Sent[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push({ url: String(input), headers: new Headers(init?.headers), body });
    const a = answer(body);
    if (a instanceof Error) throw a;
    return new Response(JSON.stringify(a.body), {
      status: a.status,
      headers: { 'content-type': 'application/json', 'request-id': 'req_1' },
    });
  };
  return { sent, fetch: fetch as typeof globalThis.fetch };
}

describe('the Claude advisor client', () => {
  test('a plan request: the planner model, adaptive thinking, low effort, the plan schema, caching', async () => {
    const { sent, fetch } = fakeFetch(() => ({ status: 200, body: message(JSON.stringify(PLAN)) }));
    const usage: CallUsage[] = [];
    const advisor = createClaudeAdvisor({
      apiKey: KEY,
      mode: { kind: 'tiers' },
      fetch,
      onUsage: (u) => usage.push(u),
    });
    expect(await advisor.plan(request('planner'))).toEqual({
      ok: true,
      plan: PLAN,
      model: 'claude-sonnet-5-5',
      usage: { input: 120, output: 40, cacheRead: 900, cacheWrite: 0 },
    });
    const [call] = sent;
    expect(call?.url).toContain('api.anthropic.com/v1/messages');
    // The key goes to Anthropic's API only, in the SDK's authentication header.
    const auth = call?.headers.get('x-api-key') ?? call?.headers.get('authorization');
    expect(auth?.endsWith(KEY)).toBe(true);
    expect(call?.headers.get('anthropic-beta')).toContain(FALLBACK_BETA);
    expect(call?.body).toMatchObject({
      model: 'claude-sonnet-5-5',
      thinking: { type: 'adaptive' },
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    expect(call?.body.tool_choice).toBeUndefined();
    const system = call?.body.system as { text: string; cache_control?: unknown }[];
    expect(system[0]).toMatchObject({ text: PLANNER_SYSTEM, cache_control: { type: 'ephemeral' } });
    expect(system[1]?.text).toContain('1 Sol Ring');
    expect(usage).toEqual([
      {
        role: 'planner',
        model: 'claude-sonnet-5-5',
        input: 120,
        output: 40,
        cacheRead: 900,
        cacheWrite: 0,
      },
    ]);
  });

  test('the cards seen are cached blocks that only grow, each seat with its own', async () => {
    const { sent, fetch } = fakeFetch(() => ({ status: 200, body: message(JSON.stringify(PLAN)) }));
    const advisor = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    // SYNTHETIC cards.
    const card = (id: string, name: string, text: string) => ({
      id,
      name,
      controller: 1,
      types: 'creature - Beast',
      cost: '1G',
      pt: '2/2',
      text,
    });
    const first = { ...summary, yourHand: [card('o5', 'SYNTHETIC Ox', 'Reach')] };
    const second = {
      ...summary,
      battlefield: [card('o9', 'SYNTHETIC Ox', 'Reach')],
      yourHand: [card('o7', 'SYNTHETIC Elk', 'Vigilance')],
    };
    await advisor.plan({ ...request('planner'), summary: first });
    await advisor.plan({ ...request('planner'), summary: second });
    await advisor.plan({ ...request('planner'), summary: second });
    await advisor.plan({ ...request('planner'), seat: 2, summary: { ...second, you: 2 } });
    type Block = { text: string; cache_control?: unknown };
    const blocks = (i: number) => ((sent[i]?.body.system ?? []) as Block[]).slice(2);
    const user = (i: number) =>
      ((sent[i]?.body.messages ?? []) as { content: string }[])[0]?.content ?? '';
    // The first call lists the Ox; the second sends that block unchanged, then the Elk alone. Both keep a
    // breakpoint: the Ox's is where the first call wrote, so the second reads it and writes only the Elk.
    expect(blocks(0)).toHaveLength(1);
    expect(blocks(0)[0]?.text).toContain('- SYNTHETIC Ox (creature - Beast; cost 1G): Reach');
    expect(blocks(0)[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(blocks(1)).toHaveLength(2);
    expect(blocks(1)[0]).toEqual(blocks(0)[0]);
    expect(blocks(1)[1]).toEqual({
      type: 'text',
      text: '- SYNTHETIC Elk (creature - Beast; cost 1G): Vigilance\n',
      cache_control: { type: 'ephemeral' },
    });
    // Nothing new: the same blocks again, the breakpoint on the last only, where the previous call wrote.
    expect(blocks(2).map((b) => b.text)).toEqual(blocks(1).map((b) => b.text));
    expect(blocks(2)[0]?.cache_control).toBeUndefined();
    expect(blocks(2)[1]?.cache_control).toEqual({ type: 'ephemeral' });
    // The board names the cards and leaves their text to the blocks.
    expect(user(1)).toContain('- o9 SYNTHETIC Ox: 2/2');
    expect(user(1)).not.toContain('Reach');
    // Another seat starts its own list: what seat 1 saw is not carried into its calls.
    expect(blocks(3)).toHaveLength(1);
    expect(blocks(3)[0]?.text).toContain('SYNTHETIC Ox');
    expect(blocks(3)[0]?.text).toContain('SYNTHETIC Elk');
    // At most four cache breakpoints a request: the system prompt, the decklists, the previous and the last card
    // blocks.
    const marked = ((sent[1]?.body.system ?? []) as Block[]).filter(
      (b) => b.cache_control !== undefined,
    );
    expect(marked).toHaveLength(4);
  });

  test('a card block keeps its breakpoint until the same model has read past it', async () => {
    const { sent, fetch } = fakeFetch((body) => ({
      status: 200,
      body: message(
        JSON.stringify(
          body.model === 'claude-haiku-5-5'
            ? { verdict: 'holds', reason: 'fine', drift: 'none', patch: [] }
            : PLAN,
        ),
      ),
    }));
    const advisor = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    // SYNTHETIC cards, one new name a call.
    const withCard = (n: number): PlanSummary => ({
      ...summary,
      yourHand: Array.from({ length: n }, (_, i) => ({
        id: `o${i + 1}`,
        name: `SYNTHETIC Card ${i + 1}`,
        controller: 1,
        types: 'artifact',
        cost: '1',
        pt: null,
      })),
    });
    await advisor.plan({ ...request('planner'), summary: withCard(1) }); // Sonnet: block 0
    await advisor.check({
      role: 'checker',
      seat: 1,
      summary: withCard(2),
      plan: PLAN,
      change: 'x',
    }); // Haiku: 0-1
    await advisor.plan({ ...request('planner'), summary: withCard(3) }); // Sonnet: 0-2
    await advisor.plan({ ...request('planner'), summary: withCard(4) }); // Sonnet: 0-3
    type Block = { text: string; cache_control?: unknown };
    const marks = (i: number, skip: number) =>
      ((sent[i]?.body.system ?? []) as Block[])
        .slice(skip)
        .flatMap((b, j) => (b.cache_control === undefined ? [] : [j]));
    expect(sent.map((s) => s.body.model)).toEqual([
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'claude-sonnet-5-5',
      'claude-sonnet-5-5',
    ]);
    expect(marks(0, 2)).toEqual([0]);
    // Haiku's first call: no earlier Haiku entry, so only the last block.
    expect(marks(1, 1)).toEqual([1]);
    // Sonnet's last call ended on block 0, not on Haiku's block 1.
    expect(marks(2, 2)).toEqual([0, 2]);
    expect(marks(3, 2)).toEqual([2, 3]);
  });

  test('a mulligan request: the planner model, the mulligan schema, the answer passed back', async () => {
    const answer = { decision: 'keep', bottom: [], reason: 'lands and a curve' };
    const { sent, fetch } = fakeFetch(() => ({
      status: 200,
      body: message(JSON.stringify(answer)),
    }));
    const advisor = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    const mulligan = advisor.mulligan;
    if (mulligan === undefined) throw new Error('the client answers mulligans');
    const reply = await mulligan({
      seat: 1,
      hand: [],
      commanders: [],
      decklist: ['1 Sol Ring'],
      mulligans: 0,
      bottomIfKeep: 0,
      bottomAfterNext: 1,
      canMulligan: true,
      freeFirstMulligan: false,
      startingSeat: 0,
    });
    expect(reply).toMatchObject({ ok: true, answer, model: 'claude-sonnet-5-5' });
    expect(sent[0]?.body.model).toBe('claude-sonnet-5-5');
    const config = sent[0]?.body.output_config as
      | { format: { schema: { required: string[] } } }
      | undefined;
    expect(config?.format.schema.required).toEqual(['decision', 'bottom', 'reason']);
  });

  test('each role goes to its tier, or every role to the one model chosen', async () => {
    const { sent, fetch } = fakeFetch(() => ({
      status: 200,
      body: message(JSON.stringify({ verdict: 'holds', reason: 'ok', drift: 'none', patch: [] })),
    }));
    const tiers = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    await tiers.check({ role: 'checker', seat: 1, summary, plan: PLAN, change: 'x' });
    await tiers.plan(request('escalation'));
    const single = createClaudeAdvisor({
      apiKey: KEY,
      mode: { kind: 'single', model: 'claude-haiku-5-5' },
      fetch,
    });
    await single.plan(request('escalation'));
    expect(
      sent.map((s) => [s.body.model, (s.body.output_config as { effort: string }).effort]),
    ).toEqual([
      ['claude-haiku-5-5', 'low'],
      ['claude-opus-5-5', 'low'],
      ['claude-haiku-5-5', 'low'],
    ]);
  });

  test('a comparison tool may set the effort of each role and scale the time limits', async () => {
    const { sent, fetch } = fakeFetch(() => ({ status: 200, body: message(JSON.stringify(PLAN)) }));
    const advisor = createClaudeAdvisor({
      apiKey: KEY,
      mode: { kind: 'tiers' },
      fetch,
      effort: { planner: 'high' },
    });
    await advisor.plan(request('planner'));
    await advisor.plan(request('escalation'));
    expect(sent.map((s) => (s.body.output_config as { effort: string }).effort)).toEqual([
      'high',
      'low',
    ]);
    // The time limit handed to the SDK, read from a client that records its options.
    const timeouts: number[] = [];
    class Recording {
      beta = {
        messages: {
          create: async (_body: unknown, opts: { timeout: number }) => {
            timeouts.push(opts.timeout);
            return message(JSON.stringify(PLAN));
          },
        },
      };
    }
    const scaled = createClaudeAdvisor({
      apiKey: KEY,
      mode: { kind: 'tiers' },
      timeoutScale: 2,
      loadSdk: async () => ({ ...realSdk, Anthropic: Recording }) as never,
    });
    await scaled.plan(request('planner'));
    await scaled.plan(request('escalation'));
    expect(timeouts).toEqual([2 * TIMEOUT_MS.planner, 2 * TIMEOUT_MS.escalation]);
  });

  test("the opponents' deck profiles go with the decklists only when asked for", async () => {
    const opponent: PlanOpponent = {
      seat: 0,
      archetype: 'aggro',
      route: 'combat',
      curve: 2.4,
      cards: 100,
      creatures: 38,
      spells: 63,
      can: { ...NO_CAN, removal: 6, haste: 4 },
      threats: ['Krenko, Mob Boss (commander)', 'Goblin Rabblemaster'],
    };
    const withOpponents: PlanSummary = { ...summary, opponents: [opponent] };
    const { sent, fetch } = fakeFetch(() => ({ status: 200, body: message(JSON.stringify(PLAN)) }));
    const plain = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    await plain.plan({ ...request('planner'), summary: withOpponents });
    const profiled = createClaudeAdvisor({
      apiKey: KEY,
      mode: { kind: 'tiers' },
      fetch,
      opponentProfiles: true,
    });
    await profiled.plan({ ...request('planner'), summary: withOpponents });
    const decklists = sent.map((s) => (s.body.system as { text: string }[])[1]?.text ?? '');
    expect(decklists[0]).toContain('1 Sol Ring');
    expect(decklists[0]).not.toContain('Threats to plan around');
    expect(decklists[1]).toContain('1 Sol Ring');
    expect(decklists[1]).toContain(
      'Threats to plan around, biggest first: Krenko, Mob Boss (commander); Goblin Rabblemaster.',
    );
    expect(decklists[1]).toContain('Seat 0: aggro, wins by combat with many creatures.');
    expect(decklists[1]).toContain('Cards that can: 6 removal, 4 haste creatures.');
  });

  test('a profile with nothing notable says so, and the text needs a decklist to go with', () => {
    const quiet: PlanOpponent = {
      seat: 2,
      archetype: 'midrange',
      route: 'commander',
      curve: 3.1,
      cards: 100,
      creatures: 30,
      spells: 62,
      can: NO_CAN,
      threats: [],
    };
    const text = profilesText([quiet]);
    expect(text).toContain('none of removal, wipes, counters or haste');
    expect(text).toContain('none stands out');
    expect(text).toContain('Keep your best removal for the threats listed');
    expect(decklistsText({ ...summary, decklists: [], opponents: [quiet] }, true)).toBe(
      'The opponents’ decklists are not known.',
    );
    expect(decklistsText({ ...summary, opponents: [quiet] }, false)).not.toContain('Seat 2');
  });

  test('a check answers holds, adjust (with its patch and drift note) or update', async () => {
    const patch = [
      {
        op: 'dropStep',
        step: 0,
        targetIndex: null,
        object: null,
        player: null,
        blocker: null,
        attacker: null,
        order: [],
      },
    ];
    const answers = [
      message(
        JSON.stringify({ verdict: 'adjust', reason: 'the target died', drift: 'small', patch }),
      ),
      message(JSON.stringify({ verdict: 'update', reason: 'new threat', drift: 'far', patch: [] })),
    ];
    const { sent, fetch } = fakeFetch(() => ({ status: 200, body: answers.shift() }));
    const advisor = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    const request = { role: 'checker', seat: 1, summary, plan: PLAN, change: 'x' } as const;
    expect(await advisor.check(request)).toMatchObject({
      ok: true,
      holds: false,
      reason: 'the target died',
      drift: 'small',
      patch,
    });
    const update = await advisor.check(request);
    expect(update).toMatchObject({ ok: true, holds: false, drift: 'far' });
    expect('patch' in update).toBe(false);
    const config = sent[0]?.body.output_config as
      | { format: { schema: { required: string[] } } }
      | undefined;
    expect(config?.format.schema.required).toEqual(['verdict', 'reason', 'drift', 'patch']);
  });

  test('a refusal, a cut-off answer and an answer that is not JSON are failures with the reason', async () => {
    const answers = [
      message('', {
        stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'cyber', explanation: null },
      }),
      message('{"rationale": "half', { stop_reason: 'max_tokens' }),
      message('not json'),
    ];
    const { fetch } = fakeFetch(() => ({ status: 200, body: answers.shift() }));
    const advisor = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    expect(await advisor.plan(request('planner'))).toMatchObject({
      ok: false,
      failure: 'refusal',
      message: 'declined (cyber)',
    });
    expect(await advisor.plan(request('planner'))).toMatchObject({ ok: false, failure: 'invalid' });
    expect(await advisor.plan(request('planner'))).toMatchObject({ ok: false, failure: 'invalid' });
  });

  test('a refused key and a lost connection are failures, and no message carries the key', async () => {
    const answers: ({ status: number; body: unknown } | Error)[] = [
      {
        status: 401,
        body: { type: 'error', error: { type: 'authentication_error', message: `bad key ${KEY}` } },
      },
      new TypeError('Failed to fetch'),
    ];
    const { fetch } = fakeFetch(() => answers.shift() ?? new Error('no more'));
    const advisor = createClaudeAdvisor({ apiKey: KEY, mode: { kind: 'tiers' }, fetch });
    const refused = await advisor.plan(request('planner'));
    expect(refused).toMatchObject({
      ok: false,
      failure: 'error',
      message: 'the API key was refused',
    });
    const offline = await advisor.plan(request('planner'));
    expect(offline).toMatchObject({ ok: false, failure: 'unavailable' });
    expect(JSON.stringify([refused, offline])).not.toContain(KEY);
  });
});

describe('the cost of a call', () => {
  test('a timed-out call gets estimated usage: the request size and the time it ran at the model rate', async () => {
    let clock = 0;
    // The SDK's own timeout error, thrown by a client that has run for 30 s.
    class TimingOut {
      beta = {
        messages: {
          create: async () => {
            clock += 30_000;
            throw new realSdk.APIConnectionTimeoutError();
          },
        },
      };
    }
    const usages: CallUsage[] = [];
    const advisor = createClaudeAdvisor({
      apiKey: KEY,
      mode: { kind: 'tiers' },
      now: () => clock,
      onUsage: (u) => usages.push(u),
      loadSdk: async () => ({ ...realSdk, Anthropic: TimingOut }) as never,
    });
    const reply = await advisor.plan(request('escalation'));
    expect(reply).toMatchObject({ ok: false, failure: 'timeout', model: 'claude-opus-5-5' });
    const usage = reply.ok ? null : reply.usage;
    expect(usage?.estimated).toBe(true);
    // 30 s at Opus's 80 output tokens a second.
    expect(usage?.output).toBe(2400);
    expect(usage?.input).toBeGreaterThan(100);
    expect(callCostUsd('claude-opus-5-5', usage ?? null)).toBeGreaterThan(0.048);
    expect(usages).toHaveLength(1);
    expect(abortedUsage('claude-sonnet-5-5', 4000, 10_000)).toEqual({
      input: 1000,
      output: 450,
      cacheRead: 0,
      cacheWrite: 0,
      estimated: true,
    });
  });

  test('the prices are the list prices of the claude-api reference, cache writes at 1.25 times input', () => {
    expect(PRICES).toEqual({
      'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
      'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
      'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    });
  });
});
