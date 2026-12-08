// tools/ai/plan-compare.ts: positions are the moments the Claude opponent asks for its turn plan, a plan is played out on paired
// copies, and the arms are set against the reference. No call goes out: the arms are fakes, and the Claude arm answers from a fake
// fetch with a SYNTHETIC key. The games are short games of the hidden test decks (fixtures, some cards SYNTHETIC).

import { CasualAgent, runGame } from '@commander-arena/ai';
import { HISTORY_GAME_FORMAT, type HistoryGame, PARSER_VERSION } from '@commander-arena/cards';
import { ENGINE_VERSION } from '@commander-arena/engine';
import { describe, expect, test, vi } from 'vitest';
import { deckFor, preconById } from '../../apps/web/src/game/precons.ts';
import { claudeArm, roughCost } from './plan-compare-claude.ts';
import {
  type Position,
  planKey,
  playPlan,
  recordedPositions,
  selfPlayPositions,
  spread,
  summaryOf,
} from './plan-compare-core.ts';
import { type Arm, comparePositions, compareText, OFFLINE } from './plan-compare-report.ts';

// These tests play games: seconds here, several times that on a CI runner, past the default limit of 5 s.
vi.setConfig({ testTimeout: 60_000 });

const decks = () => [deckFor(preconById('white-knights')), deckFor(preconById('swamp-forest'))];
const positions = selfPlayPositions(decks(), 7, 'test game', 6);

/** A plan that plays the first land the position's legal plays list, or does nothing. */
function landPlan(position: Position, rationale = 'Play a land.') {
  const line = summaryOf(position).legalNow.find((l) => l.startsWith('playLand '));
  const object = line?.split(' ')[1];
  return {
    rationale,
    steps:
      object === undefined
        ? []
        : [
            {
              action: 'playLand',
              object,
              ability: null,
              targets: [],
              modes: [],
              x: null,
              attacks: [],
            },
          ],
    responses: [],
    blocks: [],
  };
}

const fixed = (name: string, plan: (p: Position) => unknown): Arm => ({
  name,
  ask: async (p) => ({
    plan: plan(p),
    model: name,
    failure: null,
    costUsd: 0.01,
    ms: 1000,
    tokens: null,
  }),
});

describe('the positions', () => {
  test('self-play gives the plan moments: the seat’s own first main phase, an empty stack, once a turn', async () => {
    const all = await positions;
    expect(all.length).toBeGreaterThan(2);
    const keys = new Set<string>();
    for (const p of all) {
      expect(p.state.pending).toMatchObject({ kind: 'priority', seat: p.seat });
      expect(p.state.turn).toMatchObject({ activeSeat: p.seat, step: 'precombatMain' });
      expect(p.state.stack).toHaveLength(0);
      keys.add(`${p.state.turn.number}:${p.seat}`);
      expect(p.decklists).toHaveLength(2);
    }
    expect(keys.size).toBe(all.length);
    // The same seed gives the same game.
    const again = await selfPlayPositions(decks(), 7, 'test game', 6);
    expect(again.map((p) => p.label)).toEqual(all.map((p) => p.label));
  });

  test('a recorded game gives the plan moments of its AI seats only', async () => {
    const run = await runGame(
      { seed: 21, decks: decks(), settings: { freeFirstMulligan: true } },
      [new CasualAgent({ seed: 1 }), new CasualAgent({ seed: 2 })],
      { maxTurns: 5, maxActions: 3000 },
    );
    const game: HistoryGame = {
      format: HISTORY_GAME_FORMAT,
      engine: ENGINE_VERSION,
      parser: PARSER_VERSION,
      app: 'abc1234',
      seats: 2,
      seed: 21,
      freeMulligan: true,
      ai: 'normal',
      decks: [
        { name: 'white-knights', hidden: 'white-knights' },
        { name: 'swamp-forest', hidden: 'swamp-forest' },
      ],
      emblems: [],
      actions: run.log,
      result: run.result ?? { kind: 'draw' },
      turns: run.state.turn.number,
    };
    const found = await recordedPositions(game, 'game 1');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((p) => p.seat === 1)).toBe(true);
  });

  test('spread takes evenly, in order', () => {
    expect(spread([1, 2, 3, 4, 5, 6], 3)).toEqual([2, 4, 6]);
    expect(spread([1, 2], 5)).toEqual([1, 2]);
  });
});

describe('the play-out of a plan', () => {
  test('a legal plan is taken; a plan naming an unknown object is not, and plays as the offline AI', async () => {
    const position = (await positions).find((p) =>
      summaryOf(p).legalNow.some((l) => l.startsWith('playLand ')),
    );
    if (position === undefined) throw new Error('no position with a land drop');
    const good = await playPlan(position, landPlan(position), 2, 1);
    expect(good.accepted).toBe(true);
    expect(good.results).toHaveLength(2);
    const offline = await playPlan(position, null, 2, 1);
    expect(offline.accepted).toBeNull();
    const bad = landPlan(position);
    const broken = { ...bad, steps: bad.steps.map((s) => ({ ...s, object: 'o99999' })) };
    const refused = await playPlan(position, broken, 2, 1);
    expect(refused.accepted).toBe(false);
    expect(refused.scores).toEqual(offline.scores);
    // The same plan on the same copies plays the same: the comparison is paired and replays.
    expect((await playPlan(position, landPlan(position), 2, 1)).scores).toEqual(good.scores);
  });

  test('two plans with the same steps are the same plan, whatever their words', async () => {
    const [position] = await positions;
    if (position === undefined) throw new Error('no position');
    expect(planKey(landPlan(position, 'One.'))).toBe(planKey(landPlan(position, 'Other words.')));
    expect(planKey('not a plan')).toBeNull();
  });
});

describe('the comparison', () => {
  test('every arm against the first: same plans share a play-out, the offline AI is an arm', async () => {
    const two = spread(await positions, 2);
    const seen: string[] = [];
    const results = await comparePositions(
      two,
      [fixed('big', (p) => landPlan(p)), fixed('small', (p) => landPlan(p, 'Land.')), OFFLINE],
      { samples: 2, horizon: 1, progress: (m) => seen.push(m) },
    );
    expect(results).toHaveLength(2);
    for (const r of results) {
      expect(r.arms).toHaveLength(3);
      // The same plan was played once: the two arms hold the very same outcome.
      expect(r.arms[1]?.outcome).toBe(r.arms[0]?.outcome);
    }
    expect(seen.filter((m) => m.includes('playing out small'))).toHaveLength(0);
    const text = compareText(results, ['big', 'small', 'offline'], { samples: 2, horizon: 1 });
    expect(text).toContain(
      '2 positions; each plan played on 2 copies for 1 turns. Reference: big.',
    );
    expect(text).toContain('| big | 2 | 0 | 0 | 0 | 1.0 s | 1.0 s | $0.0200 | $0.0100 |');
    // The breakdown by situation: every position is early or not, busy or quiet; the same plan is a gap of 0.
    expect(text).toContain('By situation: the score gap against big');
    expect(text).toContain('| Situation | small | offline |');
    const rounds = ['early (rounds 1-3)', 'middle (rounds 4-7)', 'late (round 8 on)'];
    const counted = rounds.flatMap((name) => {
      const row = text.split('\n').find((l) => l.startsWith(`| ${name} |`));
      const m = row === undefined ? null : /\| [^|]+ \| \+?0\.0[^(]*\((\d+)\)/.exec(row);
      return m?.[1] === undefined ? [] : [Number(m[1])];
    });
    expect(counted.reduce((a, b) => a + b, 0)).toBe(2);
    expect(text).toMatch(/\| small \| 2 \| 0 \| 0 \| 0 \|/);
    expect(text).toContain('- small [same plan]: Land.');
    expect(text).toContain('- offline');
  });

  test('a call that failed has no plan and plays as the offline AI', async () => {
    const [position] = await positions;
    if (position === undefined) throw new Error('no position');
    const failing: Arm = {
      name: 'down',
      ask: async () => ({
        plan: null,
        model: null,
        failure: 'timeout: the call timed out',
        costUsd: 0,
        ms: 20000,
        tokens: null,
      }),
    };
    const results = await comparePositions([position], [OFFLINE, failing], {
      samples: 2,
      horizon: 1,
    });
    const text = compareText(results, ['offline', 'down'], { samples: 2, horizon: 1 });
    expect(text).toContain('| down | 0 | 1 | 0 |');
    expect(text).toContain('no plan (timeout: the call timed out); played as offline');
  });
});

describe('the Claude arm', () => {
  test('asks the planner as the game does and returns its plan, tokens and cost', async () => {
    const [position] = await positions;
    if (position === undefined) throw new Error('no position');
    const plan = landPlan(position);
    const sent: Record<string, unknown>[] = [];
    const fetch = (async (
      _input: Parameters<typeof globalThis.fetch>[0],
      init?: Parameters<typeof globalThis.fetch>[1],
    ) => {
      sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text: JSON.stringify(plan) }],
          stop_reason: 'end_turn',
          stop_details: null,
          stop_sequence: null,
          usage: {
            input_tokens: 1000,
            output_tokens: 100,
            cache_read_input_tokens: 0,
            cache_creation_input_tokens: 2000,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_1' } },
      );
    }) as typeof globalThis.fetch;
    const answer = await claudeArm('haiku', 'sk-ant-SYNTHETIC-test-key-000000', fetch).ask(
      position,
      summaryOf(position),
    );
    expect(answer.plan).toEqual(plan);
    expect(answer.failure).toBeNull();
    expect(answer.tokens).toEqual({ input: 1000, output: 100, cacheRead: 0, cacheWrite: 2000 });
    // Haiku: 1000 in at $0.1, 100 out at $0.5, 2000 written at $0.125, a million.
    expect(answer.costUsd).toBeCloseTo(0.0004, 6);
    expect(sent[0]).toMatchObject({ model: 'claude-haiku-5-5' });
    // An arm named with an effort and the profiles sends both; a higher effort is guessed to cost more.
    await claudeArm('haiku@high+profile', 'sk-ant-SYNTHETIC-test-key-000000', fetch).ask(
      position,
      summaryOf(position),
    );
    expect(sent[1]).toMatchObject({ output_config: { effort: 'high' } });
    expect(sent[0]).toMatchObject({ output_config: { effort: 'low' } });
    const decklists = (body: Record<string, unknown> | undefined) =>
      (body?.system as { text: string }[] | undefined)?.[1]?.text ?? '';
    expect(decklists(sent[1])).toContain('Threats to plan around');
    expect(decklists(sent[0])).not.toContain('Threats to plan around');
    expect(() => claudeArm('gpt', '')).toThrow(/unknown model/);
    expect(roughCost('sonnet@high', summaryOf(position))).toBeGreaterThan(
      roughCost('sonnet', summaryOf(position)),
    );
    expect(roughCost('sonnet', summaryOf(position))).toBeGreaterThan(0);
    expect(roughCost('offline', summaryOf(position))).toBe(0);
  });
});
