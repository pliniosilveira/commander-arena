// The cache timer of a game against Claude (`game/claude/cache-timer.ts`) and what the session keeps for it. No call
// goes out: the advisors are fakes and the key is SYNTHETIC.
import type { CheckRequest, PlanAdvisor, PlanRequest, TokenUsage } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import {
  CACHE_TIMER_AFTER_MS,
  CACHE_TTL_MS,
  cacheTimer,
  costWords,
  OVERDUE_LABEL,
  refreshCostUsd,
  timerClock,
  timerDetail,
} from '../src/game/claude/cache-timer';
import { ClaudeSession, FAKE_CACHED_TOKENS } from '../src/game/claude/session';

const SONNET = 'claude-sonnet-5-5';
const HAIKU = 'claude-haiku-5-5';
const MINUTE = 60_000;

describe('the cache timer', () => {
  test('is hidden for two minutes after the last call, counts down to the fifth minute, then stays overdue', () => {
    const caches = { [SONNET]: { at: 1000, tokens: 10_000 } };
    expect(CACHE_TIMER_AFTER_MS).toBe(2 * MINUTE);
    expect(CACHE_TTL_MS).toBe(5 * MINUTE);
    expect(cacheTimer(caches, 1000)).toBeNull();
    expect(cacheTimer(caches, 1000 + 2 * MINUTE - 1)).toBeNull();
    expect(cacheTimer(caches, 1000 + 2 * MINUTE)).toMatchObject({
      model: SONNET,
      remainingMs: 3 * MINUTE,
    });
    expect(cacheTimer(caches, 1000 + 5 * MINUTE - 1)).toMatchObject({
      remainingMs: 1,
      overdue: false,
    });
    const overdue = { model: SONNET, remainingMs: 0, overdue: true };
    expect(cacheTimer(caches, 1000 + 5 * MINUTE)).toMatchObject(overdue);
    expect(cacheTimer(caches, 1000 + 60 * MINUTE)).toMatchObject(overdue);
    expect(cacheTimer({}, 0)).toBeNull();
    expect(cacheTimer({ [SONNET]: { at: 0, tokens: 0 } }, 3 * MINUTE)).toBeNull();
  });

  test('the cost is what writing the cache again costs over reading it', () => {
    // Sonnet: written at $2.5 a million, read at $0.1.
    expect(refreshCostUsd(SONNET, 10_000)).toBeCloseTo(0.024, 9);
    // Haiku: written at $0.125, read at $0.01.
    expect(refreshCostUsd(HAIKU, 10_000)).toBeCloseTo(0.00115, 9);
    expect(refreshCostUsd('some-other-model', 10_000)).toBe(0);
  });

  test('with several caches it follows the one that costs the most to refresh', () => {
    const caches = {
      [HAIKU]: { at: 0, tokens: 20_000 },
      [SONNET]: { at: MINUTE, tokens: 10_000 },
    };
    // At 2:30 only Haiku's cache is old enough to show.
    expect(cacheTimer(caches, 2.5 * MINUTE)).toMatchObject({
      model: HAIKU,
      remainingMs: 2.5 * MINUTE,
    });
    // At 3:30 both are; Sonnet's costs more.
    expect(cacheTimer(caches, 3.5 * MINUTE)).toMatchObject({
      model: SONNET,
      remainingMs: 2.5 * MINUTE,
    });
    // At 5:30 Haiku's is gone and Sonnet's has half a minute.
    expect(cacheTimer(caches, 5.5 * MINUTE)).toMatchObject({
      model: SONNET,
      remainingMs: 0.5 * MINUTE,
    });
    // At 6:00 both are over: overdue, at the cost of both.
    const both = cacheTimer(caches, 6 * MINUTE);
    expect(both).toMatchObject({ model: SONNET, overdue: true });
    expect(both?.costUsd).toBeCloseTo(
      refreshCostUsd(SONNET, 10_000) + refreshCostUsd(HAIKU, 20_000),
      9,
    );
  });

  test('a cache already gone before Claude’s last call never makes the timer overdue', () => {
    // Opus planned one turn long ago; Sonnet's call is recent.
    const caches = {
      'claude-opus-5-5': { at: 0, tokens: 30_000 },
      [SONNET]: { at: 20 * MINUTE, tokens: 10_000 },
    };
    expect(cacheTimer(caches, 23 * MINUTE)).toMatchObject({ model: SONNET, overdue: false });
    // Once Sonnet's time is over too, only Sonnet's cache is what this wait let go.
    const over = cacheTimer(caches, 25 * MINUTE);
    expect(over).toMatchObject({ model: SONNET, overdue: true });
    expect(over?.costUsd).toBeCloseTo(refreshCostUsd(SONNET, 10_000), 9);
  });

  test('the label and the tooltip', () => {
    expect(timerClock(3 * MINUTE)).toBe('3:00');
    expect(timerClock(2 * MINUTE + 4001)).toBe('2:05');
    expect(timerClock(999)).toBe('0:01');
    expect(timerClock(0)).toBe('0:00');
    expect(costWords(0.024)).toBe('about 2 cents');
    expect(costWords(0.011)).toBe('about 1 cent');
    expect(costWords(0.00115)).toBe('less than a cent');
    const detail = timerDetail({
      model: SONNET,
      remainingMs: MINUTE,
      costUsd: 0.024,
      overdue: false,
    });
    expect(detail).toBe(
      "Anthropic keeps Claude's cache for 5 minutes from the start of Claude's last call. It may last longer, but nothing promises it. If it is gone, Claude's next call writes it again, which costs real money on your API key: about 2 cents. Nothing else happens when the timer runs out.",
    );
    // Overdue: the label names neither Claude nor the cache; the tooltip explains.
    expect(OVERDUE_LABEL).toBe('Taking too long');
    expect(OVERDUE_LABEL).not.toMatch(/claude|cache/i);
    expect(timerDetail({ model: SONNET, remainingMs: 0, costUsd: 0.024, overdue: true })).toBe(
      "You have taken more than 5 minutes since Claude's last call. Anthropic promises Claude's cache only for those 5 minutes, so it may be gone, and Claude's next call would write it again, which costs real money on your API key: about 2 cents. Nothing else happens in the game.",
    );
  });
});

describe('what the session keeps for the timer', () => {
  const usage = (cacheRead: number, cacheWrite: number, estimated = false): TokenUsage => ({
    input: 500,
    output: 100,
    cacheRead,
    cacheWrite,
    ...(estimated ? { estimated: true } : {}),
  });
  const planRequest = {} as PlanRequest;
  const checkRequest = {} as CheckRequest;

  function sessionWith(advisor: PlanAdvisor) {
    let now = 0;
    const session = new ClaudeSession({
      readKey: () => 'sk-ant-SYNTHETIC',
      makeAdvisor: () => advisor,
      now: () => now,
    });
    return {
      session,
      at: (ms: number) => {
        now = ms;
      },
    };
  }

  test('a call that wrote or read the cache restarts that model’s five minutes from its start', async () => {
    let cached = usage(0, 9000);
    let finish = () => {};
    const { session, at } = sessionWith({
      plan: () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, plan: {}, model: SONNET, usage: cached });
        }),
      check: async () => ({
        ok: true,
        holds: true,
        reason: '',
        model: HAIKU,
        usage: usage(4000, 0),
      }),
    });
    const advisor = session.advisorForGame();
    if (advisor === null) throw new Error('no advisor');
    expect(session.getState().caches).toEqual({});

    at(1000);
    const first = advisor.plan(planRequest);
    at(9000);
    finish();
    await first;
    // Counted from the start of the call, not from its answer.
    expect(session.getState().caches).toEqual({ [SONNET]: { at: 1000, tokens: 9000 } });

    at(20_000);
    await advisor.check(checkRequest);
    expect(session.getState().caches).toEqual({
      [SONNET]: { at: 1000, tokens: 9000 },
      [HAIKU]: { at: 20_000, tokens: 4000 },
    });

    // A later plan reads the cache and adds to it: the five minutes start again, with the new size.
    cached = usage(9000, 1500);
    at(100_000);
    const second = advisor.plan(planRequest);
    finish();
    await second;
    expect(session.getState().caches[SONNET]).toEqual({ at: 100_000, tokens: 10_500 });

    // A new game starts with no cache known.
    session.advisorForGame();
    expect(session.getState().caches).toEqual({});
  });

  test('a failed call and a prompt too short to cache leave the cache as it was', async () => {
    const replies: (() => ReturnType<PlanAdvisor['plan']>)[] = [
      async () => ({ ok: true, plan: {}, model: SONNET, usage: usage(0, 9000) }),
      async () => ({ ok: false, failure: 'unavailable', message: 'down', model: null }),
      async () => ({ ok: true, plan: {}, model: SONNET, usage: usage(0, 0) }),
    ];
    const { session, at } = sessionWith({
      plan: () => (replies.shift() ?? (() => Promise.reject(new Error('no reply'))))(),
      check: async () => ({ ok: true, holds: true, reason: '', model: HAIKU }),
    });
    const advisor = session.advisorForGame();
    if (advisor === null) throw new Error('no advisor');
    at(1000);
    await advisor.plan(planRequest);
    for (const later of [2000, 3000]) {
      at(later);
      await advisor.plan(planRequest);
    }
    // A check without tokens is no cache either.
    await advisor.check(checkRequest);
    expect(session.getState().caches).toEqual({ [SONNET]: { at: 1000, tokens: 9000 } });
    expect(session.getState().inFlight).toBe(0);
  });

  test('a call that timed out read the cache on Anthropic’s side: the five minutes restart from its start', async () => {
    const timedOut = async () => ({
      ok: false as const,
      failure: 'timeout' as const,
      message: 'late',
      model: SONNET,
      usage: usage(0, 0, true),
    });
    const replies: (() => ReturnType<PlanAdvisor['plan']>)[] = [
      timedOut,
      async () => ({ ok: true, plan: {}, model: SONNET, usage: usage(0, 9000) }),
      timedOut,
    ];
    const { session, at } = sessionWith({
      plan: () => (replies.shift() ?? (() => Promise.reject(new Error('no reply'))))(),
      check: async () => ({ ok: true, holds: true, reason: '', model: HAIKU }),
    });
    const advisor = session.advisorForGame();
    if (advisor === null) throw new Error('no advisor');
    // No cache known yet: a timeout says nothing of its size.
    at(500);
    await advisor.plan(planRequest);
    expect(session.getState().caches).toEqual({});
    at(1000);
    await advisor.plan(planRequest);
    // The timeout keeps the size last seen and moves the start.
    at(200_000);
    await advisor.plan(planRequest);
    expect(session.getState().caches).toEqual({ [SONNET]: { at: 200_000, tokens: 9000 } });
  });

  test('the fake advisor of ?fakeclaude=ok pretends to keep a cache, so the timer can be seen without a key', async () => {
    let now = 5000;
    const ok = new ClaudeSession({ fake: 'ok', fakeDelayMs: 1, now: () => now });
    await ok.advisorForGame()?.check(checkRequest);
    expect(ok.getState().caches).toEqual({ [HAIKU]: { at: 5000, tokens: FAKE_CACHED_TOKENS } });
    now = 6000;
    const fail = new ClaudeSession({ fake: 'fail', fakeDelayMs: 1, now: () => now });
    await fail.advisorForGame()?.check(checkRequest);
    expect(fail.getState().caches).toEqual({});
  });
});
