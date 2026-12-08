// tools/ai/claude-games.ts: whole games of a setup of the Claude opponent against the offline AI, in pairs, with a spending cap.
// No call goes out: the advisors are fakes, and the Claude setup answers from a fake fetch with a SYNTHETIC key. The games are short
// games of the hidden test decks (fixtures, some cards SYNTHETIC).

import type { PlanAdvisor } from '@commander-arena/ai';
import { describe, expect, test, vi } from 'vitest';
import { deckFor, preconById } from '../../apps/web/src/game/precons.ts';
import {
  type CallTokens,
  type GameRecord,
  type Matchup,
  OFFLINE,
  type PairResult,
  playGame,
  runGames,
  type Setup,
  Spending,
  schedule,
} from './claude-games-core.ts';
import { gamesText, pairedGap } from './claude-games-report.ts';
import { SETUP_NAMES, setupOf } from './claude-games-setups.ts';

// These tests play games: seconds here, several times that on a CI runner, past the default limit of 5 s.
vi.setConfig({ testTimeout: 60_000 });

const LIMITS = { maxTurns: 5, maxActions: 3000 };
const entries = () => [
  { name: 'White Knights', deck: deckFor(preconById('white-knights')) },
  { name: 'Swamp Forest', deck: deckFor(preconById('swamp-forest')) },
];
const matchup = (): Matchup => {
  const [first] = schedule(entries(), 1, 7);
  if (first === undefined) throw new Error('no matchup');
  return first;
};
/** A clock that moves a second at every reading, so a backoff ends. */
const clock = () => {
  let t = 0;
  return () => {
    t += 1000;
    return t;
  };
};

const PASS = { rationale: 'Pass.', steps: [], responses: [], blocks: [] };

/** A setup whose planner answers `PASS` and reports `tokens` for every plan call; its checks hold. */
function fake(name: string, tokens: Omit<CallTokens, 'role'> | null, guessUsd = 0): Setup {
  return {
    name,
    guessUsd,
    advisor: (onUsage): PlanAdvisor => ({
      plan: async () => {
        if (tokens !== null) onUsage({ role: 'planner', ...tokens });
        return { ok: true, plan: PASS, model: tokens?.model ?? name };
      },
      check: async () => ({ ok: true, holds: true, reason: 'fine', model: name }),
    }),
  };
}

const DOWN: Setup = {
  name: 'down',
  guessUsd: 0,
  advisor: () => ({
    plan: async () => ({ ok: false, failure: 'unavailable', message: 'no network', model: null }),
    check: async () => ({ ok: false, failure: 'unavailable', message: 'no network', model: null }),
  }),
};

describe('the schedule', () => {
  test('pair i plays seed + i on two different precons, and the matchups change', () => {
    const decks = ['A', 'B', 'C'].map((name) => ({
      name,
      deck: deckFor(preconById('white-knights')),
    }));
    const all = schedule(decks, 7, 10);
    expect(all.map((m) => m.seed)).toEqual([10, 11, 12, 13, 14, 15, 16]);
    expect(all.map((m) => m.names.join('-'))).toEqual([
      'A-B',
      'B-C',
      'C-A',
      'A-C',
      'B-A',
      'C-B',
      'A-B',
    ]);
    expect(() => schedule(decks.slice(0, 1), 1, 1)).toThrow(/two different precons/);
  });
});

describe('a game', () => {
  test('the offline setup is the offline AI: the two games of a pair split, and nothing is called', async () => {
    const spending = new Spending(1);
    const games = [
      await playGame(OFFLINE, matchup(), 0, { spending, now: clock(), limits: LIMITS }),
      await playGame(OFFLINE, matchup(), 1, { spending, now: clock(), limits: LIMITS }),
    ];
    // The same two agents played the same game twice; the setup sat on the other side the second time.
    const score = (g: GameRecord) => (g.outcome === 'win' ? 1 : g.outcome === 'loss' ? 0 : 0.5);
    expect(score(games[0] as GameRecord) + score(games[1] as GameRecord)).toBe(1);
    expect(games[0]?.turns).toBe(games[1]?.turns);
    expect(games.map((g) => g.calls)).toEqual([{}, {}]);
    expect(spending.spent).toBe(0);
  });

  test('a game gives way to the event loop, so another game’s call is not held up behind it', async () => {
    let finished = false;
    let firedDuringTheGame = false;
    const timer = new Promise<void>((resolve) =>
      setTimeout(() => {
        firedDuringTheGame = !finished;
        resolve();
      }, 0),
    );
    await playGame(OFFLINE, matchup(), 0, {
      spending: new Spending(1),
      now: clock(),
      limits: LIMITS,
    });
    finished = true;
    await timer;
    expect(firedDuringTheGame).toBe(true);
  });

  test('a setup whose calls all fail plays as the offline AI, and the failures are counted', async () => {
    const spending = new Spending(1);
    const options = { spending, now: clock(), limits: LIMITS };
    const down = await playGame(DOWN, matchup(), 1, options);
    const offline = await playGame(OFFLINE, matchup(), 1, { ...options, now: clock() });
    expect(down.outcome).toBe(offline.outcome);
    expect(down.turns).toBe(offline.turns);
    expect(down.failures.unavailable).toBeGreaterThan(0);
    expect(down.wentOffline).toBeGreaterThan(0);
    expect(down.costUsd).toBe(0);
    expect(down.capped).toBe(false);
  });

  test('the calls of a game are counted and paid by the model that answered', async () => {
    const spending = new Spending(100);
    const tokens = {
      model: 'claude-sonnet-5-5',
      input: 1000,
      output: 100,
      cacheRead: 10_000,
      cacheWrite: 0,
    };
    const game = await playGame(fake('pass', tokens), matchup(), 1, {
      spending,
      now: clock(),
      limits: LIMITS,
    });
    const plans = (game.calls.plan ?? 0) + (game.calls.replan ?? 0);
    expect(plans).toBeGreaterThan(0);
    const use = game.models['claude-sonnet-5-5'];
    expect(use?.calls).toBe(plans);
    expect(use?.cacheRead).toBe(10_000 * plans);
    // Sonnet: 1000 in at $2, 100 out at $10, 10 000 read from the cache at $0.1, a million.
    expect(game.costUsd).toBeCloseTo(0.004 * plans, 9);
    expect(spending.spent).toBeCloseTo(game.costUsd, 9);
    expect(game.waitMs).toBeGreaterThan(0);
  });
});

describe('the spending cap', () => {
  // Opus: a million input tokens are $4 a call.
  const dear = {
    model: 'claude-opus-5-5',
    input: 1_000_000,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
  };

  test('once reached no call goes out, the game is marked, and no further pair starts', async () => {
    const [first] = schedule(entries(), 1, 7);
    const [second] = schedule(entries(), 1, 8);
    if (first === undefined || second === undefined) throw new Error('no matchup');
    const seen: number[] = [];
    const result = await runGames([fake('dear', dear, 1)], [first, { ...second, index: 1 }], {
      parallel: 1,
      capUsd: 6,
      now: clock(),
      limits: LIMITS,
      onPair: (_pair, all, spent) => seen.push(all.length, spent),
    });
    // Two calls of $4 pass a cap of $6; the third is refused.
    expect(result.spentUsd).toBe(8);
    expect(result.pairs).toHaveLength(1);
    expect(result.notStarted).toBe(1);
    expect(result.pairs[0]?.games.some((g) => g.capped)).toBe(true);
    expect(result.pairs[0]?.games[1].models).toEqual({});
    expect(seen).toEqual([1, 8]);
    const text = gamesText(result.pairs, {
      setups: ['dear'],
      spentUsd: result.spentUsd,
      capUsd: 6,
      notStarted: result.notStarted,
    });
    expect(text).toContain('1 pairs were not started and 1 were cut and are left out');
    expect(text).toContain('| dear | 0 | 0 | 0 | 0 | 0 |');
  });

  test('a pair that would probably pass the cap is not started; the offline setup always plays', async () => {
    const result = await runGames([fake('dear', dear, 4), OFFLINE], [matchup()], {
      parallel: 2,
      capUsd: 6,
      now: clock(),
      limits: LIMITS,
    });
    expect(result.pairs.map((p) => p.setup)).toEqual(['offline']);
    expect(result.notStarted).toBe(1);
    expect(result.spentUsd).toBe(0);
  });
});

describe('the report', () => {
  const game = (outcome: GameRecord['outcome'], seat: 0 | 1, costUsd = 0): GameRecord => ({
    seat,
    outcome,
    end: 'result',
    turns: 12,
    calls: costUsd === 0 ? {} : { plan: 8, check: 2 },
    failures: costUsd === 0 ? {} : { timeout: 1 },
    wentOffline: costUsd === 0 ? 0 : 1,
    models:
      costUsd === 0
        ? {}
        : {
            'claude-sonnet-5-5': {
              calls: 9,
              input: 1000,
              output: 500,
              cacheRead: 3000,
              cacheWrite: 0,
              costUsd,
            },
          },
    costUsd,
    waitMs: costUsd === 0 ? 0 : 40_000,
    longestWaitMs: costUsd === 0 ? 0 : 9000,
    agreed: costUsd === 0 ? 0 : 30,
    disagreed: costUsd === 0 ? 0 : 10,
    capped: false,
  });
  const pair = (
    setup: string,
    index: number,
    a: GameRecord['outcome'],
    b: GameRecord['outcome'],
    costUsd = 0,
  ): PairResult => ({
    setup,
    index,
    seed: 1 + index,
    decks: ['A', 'B'],
    games: [game(a, 0, costUsd), game(b, 1, costUsd)],
  });

  test('each setup against the offline AI, a game on average, and the setups against the first', () => {
    const all = [
      ...Array.from({ length: 12 }, (_, i) =>
        pair('tiers', i, 'win', i % 3 === 1 ? 'loss' : 'win', 0.1),
      ),
      ...Array.from({ length: 12 }, (_, i) => pair('offline', i, 'win', 'loss')),
    ];
    const text = gamesText(all, {
      setups: ['tiers', 'offline'],
      spentUsd: 2.4,
      capUsd: 5,
      notStarted: 0,
    });
    expect(text).toContain('Spent $2.40 of a cap of $5.00.');
    expect(text).toMatch(
      /\| tiers \| 12 \| 20 \| 4 \| 0 \| 0 \| 83\.3% \| 69\.\d% to 97\.\d% \| better \|/,
    );
    expect(text).toContain(
      '| offline | 12 | 12 | 12 | 0 | 0 | 50.0% | 50.0% to 50.0% | no difference found |',
    );
    // A game: $0.10, 10 calls of which 8 plans and 2 checks, 1 failed, 4 s a call, a quarter of the decisions differ.
    expect(text).toContain(
      '| tiers | $0.1000 | 10.0 | 8.0 | 2.0 | 1.0 | 1.0 | 4.0 s | 9.0 s | 25.0% |',
    );
    expect(text).toContain(
      '| tiers | claude-sonnet-5-5 | 216 | 24000 | 72000 | 0 | 12000 | 75.0% | $2.40 |',
    );
    expect(text).toContain('- tiers: 24 timeout');
    expect(text).toMatch(/- offline: -33\.3 \(-47\.\d to -19\.\d\) over 12 pairs: offline worse/);
    expect(text).not.toContain('stopped the run early');
  });

  test('a handful of pairs gets no verdict', () => {
    const all = [0, 1, 2].flatMap((i) => [
      pair('tiers', i, 'win', 'win', 0.1),
      pair('offline', i, 'win', 'loss'),
    ]);
    const text = gamesText(all, {
      setups: ['tiers', 'offline'],
      spentUsd: 0.6,
      capUsd: 5,
      notStarted: 0,
    });
    expect(text).toContain(
      '| tiers | 3 | 6 | 0 | 0 | 0 | 100.0% | 100.0% to 100.0% | fewer than 10 pairs: no verdict |',
    );
    expect(text).toContain('over 3 pairs: fewer than 10 pairs: no verdict');
  });

  test('the gap between two setups is paired by seed, and needs two pairs in common', () => {
    const better = [0, 1, 2, 3].map((i) => pair('a', i, 'win', 'win'));
    const reference = [0, 1, 2, 3].map((i) => pair('b', i, 'win', 'loss'));
    expect(pairedGap(better, reference)).toEqual({ pairs: 4, mean: 0.5, half: 0 });
    expect(pairedGap(better.slice(0, 1), reference)).toBeNull();
    expect(pairedGap(better, reference.slice(3))).toBeNull();
  });
});

describe('the Claude setups', () => {
  test('the setups are the app’s modes; one plays a game through the web client, and its calls are paid', async () => {
    expect(SETUP_NAMES).toEqual(['tiers', 'haiku', 'sonnet', 'opus', 'offline']);
    expect(setupOf('offline', '')).toBe(OFFLINE);
    expect(() => setupOf('gpt', '')).toThrow(/unknown model "gpt".*; or offline/);
    expect(() => setupOf('haiku@max', '')).toThrow(/unknown effort "max"/);
    // An effort and the profiles are part of the setup's name; a higher effort is guessed to cost more.
    const strong = setupOf('sonnet@high+profile', '');
    expect(strong.name).toBe('sonnet@high+profile');
    expect(strong.guessUsd).toBeGreaterThan(setupOf('sonnet', '').guessUsd);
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
          content: [{ type: 'text', text: JSON.stringify(PASS) }],
          stop_reason: 'end_turn',
          stop_details: null,
          stop_sequence: null,
          usage: {
            input_tokens: 1000,
            output_tokens: 100,
            cache_read_input_tokens: 0,
            cache_creation_input_tokens: 0,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_1' } },
      );
    }) as typeof globalThis.fetch;
    const spending = new Spending(1);
    const game = await playGame(
      setupOf('haiku', 'sk-ant-SYNTHETIC-test-key-000000', fetch),
      matchup(),
      1,
      { spending, now: clock(), limits: { maxTurns: 3, maxActions: 3000 } },
    );
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((body) => body.model === 'claude-haiku-5-5')).toBe(true);
    const use = game.models['claude-haiku-5-5'];
    expect(use?.calls).toBe(sent.length);
    // Haiku: 1000 in at $0.1 and 100 out at $0.5, a million, a call.
    expect(game.costUsd).toBeCloseTo(0.00015 * sent.length, 9);
    expect(JSON.stringify(game)).not.toContain('SYNTHETIC');
  });
});
