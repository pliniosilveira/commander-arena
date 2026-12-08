// The Claude judge of the blind review (issue 846), with the real SDK and a fake fetch: no key, no network. It checks what a call
// sends (model, effort, the judgment schema, the cached board, the plans in the order asked), how a verdict maps back to the pair's
// plans in both orders, and how the calls of a pair combine. The key used here is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import {
  combine,
  createJudge,
  JUDGE_SYSTEM,
  type Judge,
  type JudgeCall,
  judgePair,
  judgeSpec,
  parseJudgment,
  roughPairCost,
} from './plan-judge-core.ts';
import { reviewData } from './plan-review-data.ts';
import { evalFile } from './plan-review-fixtures.ts';
import { reviewPage } from './plan-review-page.ts';

const KEY = 'sk-ant-SYNTHETIC-test-key-000000';

const judgment = (verdict: string) => ({
  facts: ['You have 2 untapped lands.'],
  plan_a_mistakes: [],
  plan_b_mistakes: ['Leaves Shock in hand with mana open.'],
  verdict,
  confidence: 'high',
  reason: 'A uses its mana; B does not.',
});

function fakeFetch(answer: (body: Record<string, unknown>) => { status: number; body: unknown }) {
  const sent: Record<string, unknown>[] = [];
  const fetch = (async (_input: unknown, init?: { body?: unknown }) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push(body);
    const a = answer(body);
    return new Response(JSON.stringify(a.body), {
      status: a.status,
      headers: { 'content-type': 'application/json', 'request-id': 'req_1' },
    });
  }) as unknown as typeof globalThis.fetch;
  return { sent, fetch };
}

const message = (text: string) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [{ type: 'text', text }],
  stop_reason: 'end_turn',
  stop_details: null,
  stop_sequence: null,
  usage: {
    input_tokens: 1000,
    output_tokens: 2000,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  },
});

describe('the judge', () => {
  test('a judge name: a model, high effort unless one is given', () => {
    expect(judgeSpec('opus')).toEqual({ model: 'claude-opus-5-5', effort: 'high' });
    expect(judgeSpec('sonnet@medium')).toEqual({ model: 'claude-sonnet-5-5', effort: 'medium' });
    expect(() => judgeSpec('gpt')).toThrow(/is not a judge/);
    expect(() => judgeSpec('opus@max')).toThrow(/is not a judge/);
  });

  test('sends the board as a cached block and the plans in the order asked; the verdict maps back to the pair', async () => {
    const { sent, fetch } = fakeFetch(() => ({
      status: 200,
      body: message(JSON.stringify(judgment('A'))),
    }));
    const judge = createJudge('opus@high', KEY, { fetch });
    const ab = await judge('THE BOARD', ['Cast Shock'], ['Play land: Forest'], 'ab');
    const ba = await judge('THE BOARD', ['Cast Shock'], ['Play land: Forest'], 'ba');
    // "A" is the plan shown first: plan a in the first call, plan b in the second.
    expect(ab).toMatchObject({
      verdict: 'a',
      order: 'ab',
      failure: null,
      model: 'claude-opus-5-5',
    });
    expect(ba).toMatchObject({ verdict: 'b', order: 'ba' });
    expect(ab.text?.bProblems).toEqual(['Leaves Shock in hand with mana open.']);
    // Opus: 1000 in at $4 and 2000 out at $20, a million.
    expect(ab.costUsd).toBeCloseTo(0.044, 6);
    const [first, second] = sent;
    expect(first).toMatchObject({
      model: 'claude-opus-5-5',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: { type: 'json_schema' } },
      system: [{ text: JUDGE_SYSTEM, cache_control: { type: 'ephemeral' } }],
    });
    const content = (body: Record<string, unknown> | undefined) => {
      const messages = body?.messages as
        | { content: { text: string; cache_control?: unknown }[] }[]
        | undefined;
      return messages?.[0]?.content ?? [];
    };
    expect(content(first)[0]).toEqual({
      type: 'text',
      text: 'THE BOARD',
      cache_control: { type: 'ephemeral' },
    });
    expect(content(first)[1]?.text).toBe('Plan A:\n1. Cast Shock\n\nPlan B:\n1. Play land: Forest');
    expect(content(second)[1]?.text).toBe(
      'Plan A:\n1. Play land: Forest\n\nPlan B:\n1. Cast Shock',
    );
  });

  test('a refused key, an answer that is not a judgment and a cut-off answer are failures, and no failure carries the key', async () => {
    const refused = createJudge('sonnet', KEY, {
      fetch: fakeFetch(() => ({
        status: 401,
        body: { type: 'error', error: { type: 'authentication_error', message: `bad key ${KEY}` } },
      })).fetch,
    });
    const call = await refused('B', ['x'], ['y'], 'ab');
    expect(call.verdict).toBeNull();
    expect(call.failure).not.toContain(KEY);
    const nonsense = createJudge('sonnet', KEY, {
      fetch: fakeFetch(() => ({ status: 200, body: message('{"verdict":"maybe"}') })).fetch,
    });
    expect((await nonsense('B', ['x'], ['y'], 'ab')).failure).toBe('the answer is not a judgment');
    const cut = createJudge('sonnet', KEY, {
      fetch: fakeFetch(() => ({
        status: 200,
        body: { ...message('{'), stop_reason: 'max_tokens' },
      })).fetch,
    });
    expect((await cut('B', ['x'], ['y'], 'ab')).failure).toBe('the answer was cut off');
  });

  test('an answer is read only when it has a known verdict, confidence and reason', () => {
    expect(parseJudgment(judgment('both bad'))?.verdict).toBe('both bad');
    expect(parseJudgment({ ...judgment('A'), confidence: 'total' })).toBeNull();
    expect(parseJudgment('A')).toBeNull();
  });
});

const call = (judge: string, order: 'ab' | 'ba', verdict: JudgeCall['verdict']): JudgeCall => ({
  judge,
  model: 'm',
  order,
  verdict,
  text: null,
  failure: verdict === null ? 'down' : null,
  costUsd: 0.01,
  ms: 1,
});

describe('a pair', () => {
  test('stands when every call agrees, is split otherwise, and failed when no call answered', () => {
    expect(combine([call('opus', 'ab', 'a'), call('opus', 'ba', 'a')])).toBe('a');
    expect(combine([call('opus', 'ab', 'a'), call('opus', 'ba', 'b')])).toBe('split');
    expect(combine([call('opus', 'ab', 'equal'), call('opus', 'ba', null)])).toBe('equal');
    expect(combine([call('opus', 'ab', null)])).toBe('failed');
  });

  test('every judge reads the pair in both orders, with the plans of the review', async () => {
    const data = reviewData(evalFile(), 'id1');
    const seen: string[] = [];
    const fake =
      (name: string, verdict: JudgeCall['verdict']): Judge =>
      async (board, a, b, order) => {
        seen.push(
          `${name} ${order} ${a.length}/${b.length} ${board.includes('Turn 5') ? 'board' : '?'}`,
        );
        return call(name, order, verdict);
      };
    const first = data.pairs.findIndex((p) => p.position === 0);
    const agreed = await judgePair([fake('opus', 'a'), fake('sonnet', 'a')], data, first);
    expect(agreed.verdict).toBe('a');
    expect(agreed.calls.map((c) => `${c.judge} ${c.order}`)).toEqual([
      'opus ab',
      'opus ba',
      'sonnet ab',
      'sonnet ba',
    ]);
    expect(seen.every((s) => s.endsWith('board'))).toBe(true);
    const split = await judgePair([fake('opus', 'a'), fake('sonnet', 'b')], data, first);
    expect(split.verdict).toBe('split');
    expect(roughPairCost(['opus@high', 'sonnet@high'], data, first)).toBeGreaterThan(0);
  });

  test('the page takes the judgments of its own file only', () => {
    const data = reviewData(evalFile(), 'id1');
    const judgments = { review: 'id1', judges: ['opus'], pairs: [] };
    expect(reviewPage(data, judgments)).toContain('"judgments":{"review":"id1"');
    expect(() => reviewPage(data, { ...judgments, review: 'other' })).toThrow(
      /another plan-compare file/,
    );
  });
});
