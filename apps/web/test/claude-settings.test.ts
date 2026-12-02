/**
 * The Claude opponent's settings (issue 624): the key kept in browser storage and forgotten on request, the model
 * mode, blocked storage, the session's counters and cost estimate, and the status badge. The key is SYNTHETIC.
 */
import { describe, expect, test } from 'vitest';
import { ClaudeSession, estimatedCost, gameCostEstimate } from '../src/game/claude/session';
import {
  forgetKey,
  keyProblem,
  maskedKey,
  modelFor,
  readKey,
  readMode,
  readOpponent,
  type SettingsStorage,
  storeKey,
  storeMode,
  storeOpponent,
} from '../src/game/claude/settings';
import { claudeBadge } from '../src/ui/board/claude-badge';

function memory(): SettingsStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const blocked: SettingsStorage = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

describe('the Claude settings', () => {
  test('the key is stored trimmed, masked for display, and forgotten with the Claude choice', () => {
    const s = memory();
    expect(readKey(s)).toBeNull();
    storeKey('  sk-ant-SYNTHETIC-123456789  ', s);
    expect(readKey(s)).toBe('sk-ant-SYNTHETIC-123456789');
    expect(maskedKey('sk-ant-SYNTHETIC-123456789')).toBe('sk-ant-…6789');
    storeOpponent(true, s);
    expect(readOpponent(s)).toBe(true);
    forgetKey(s);
    expect(readKey(s)).toBeNull();
    expect(readOpponent(s)).toBe(false);
    expect([...s.map.keys()]).toEqual([]);
  });

  test('Claude cannot be the opponent without a key', () => {
    const s = memory();
    storeOpponent(true, s);
    expect(readOpponent(s)).toBe(false);
  });

  test('the tiers are the default, and one model can be chosen for every call', () => {
    const s = memory();
    expect(readMode(s)).toEqual({ kind: 'tiers' });
    expect(
      ['checker', 'planner', 'escalation'].map((r) => modelFor(readMode(s), r as never)),
    ).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5']);
    storeMode({ kind: 'single', model: 'claude-opus-5-5' }, s);
    expect(modelFor(readMode(s), 'checker')).toBe('claude-opus-5-5');
    s.map.set('commander-arena.claude.mode', 'gpt-nonsense');
    expect(readMode(s)).toEqual({ kind: 'tiers' });
  });

  test('blocked storage reads as no key and never throws', () => {
    expect(() => storeKey('sk-ant-SYNTHETIC', blocked)).not.toThrow();
    expect(readKey(blocked)).toBeNull();
    expect(readMode(blocked)).toEqual({ kind: 'tiers' });
    expect(() => forgetKey(blocked)).not.toThrow();
  });
});

describe('the Claude session', () => {
  test('counts calls in flight and the tokens by model, and estimates the cost', async () => {
    const session = new ClaudeSession({
      readKey: () => 'sk-ant-SYNTHETIC',
      makeAdvisor: (_key, _mode, onUsage) => ({
        plan: async () => {
          onUsage({
            role: 'planner',
            model: 'claude-sonnet-5-5',
            input: 1_000_000,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
          });
          return { ok: true, plan: {}, model: 'claude-sonnet-5-5' };
        },
        check: async () => {
          onUsage({
            role: 'checker',
            model: 'claude-haiku-5-5',
            input: 0,
            output: 1_000_000,
            cacheRead: 0,
            cacheWrite: 0,
          });
          return { ok: true, holds: true, reason: '', model: 'claude-haiku-5-5' };
        },
      }),
    });
    const advisor = session.advisorForGame();
    if (advisor === null) throw new Error('expected an advisor');
    const flights: number[] = [];
    session.subscribe(() => flights.push(session.getState().inFlight));
    await advisor.plan({} as never);
    await advisor.check({} as never);
    expect(flights).toContain(1);
    expect(session.getState().inFlight).toBe(0);
    expect(Object.keys(session.getState().usage)).toEqual([
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ]);
    // Sonnet: $2 per million input tokens; Haiku: $0.50 per million output tokens.
    expect(estimatedCost(session.getState().usage)).toBeCloseTo(2.5);
    // A new game starts its counters again.
    session.advisorForGame();
    expect(session.getState().usage).toEqual({});
  });

  test('without a key there is no advisor', () => {
    expect(new ClaudeSession({ readKey: () => null }).advisorForGame()).toBeNull();
  });
});

describe('the status badge', () => {
  test('Claude with the model, planning while a call is in flight, offline with the reason', () => {
    const claude = { mode: 'claude', role: 'planner', model: 'claude-sonnet-5-5' } as const;
    expect(claudeBadge(claude, false)).toMatchObject({
      state: 'claude',
      label: 'Claude · Sonnet 5.5',
    });
    expect(claudeBadge(claude, true)).toMatchObject({
      state: 'planning',
      label: 'Claude planning…',
    });
    const offline = claudeBadge(
      { mode: 'offline', failure: 'timeout', detail: 'no answer in 20 s' },
      false,
    );
    expect(offline).toMatchObject({ state: 'offline', label: 'Offline AI · timeout' });
    expect(offline.detail).toContain('no answer in 20 s');
    // A reached cap is not a failure: the badge says so.
    expect(
      claudeBadge({ mode: 'limit', kind: 'check', model: 'claude-sonnet-5-5' }, false),
    ).toMatchObject({
      state: 'limit',
      label: 'Claude (call limit this turn)',
    });
  });
});

describe('the key check and the cost estimate of the Claude page', () => {
  test('a key must start with sk-ant- and hold no spaces', () => {
    expect(keyProblem('  sk-ant-SYNTHETIC-123  ')).toBeNull();
    expect(keyProblem('')).toBe('Paste your API key.');
    expect(keyProblem('sk-SYNTHETIC')).toBe('An Anthropic API key starts with sk-ant-.');
    expect(keyProblem('sk-ant-SYN THETIC')).toContain('no spaces');
  });

  test('the estimate of a game follows the prices: Haiku alone is cheapest, Opus alone dearest', () => {
    const tiers = gameCostEstimate({ kind: 'tiers' });
    const haiku = gameCostEstimate({ kind: 'single', model: 'claude-haiku-5-5' });
    const sonnet = gameCostEstimate({ kind: 'single', model: 'claude-sonnet-5-5' });
    const opus = gameCostEstimate({ kind: 'single', model: 'claude-opus-5-5' });
    expect(haiku).toBeLessThan(tiers);
    expect(tiers).toBeLessThan(sonnet);
    expect(sonnet).toBeLessThan(opus);
    // 20 Sonnet plans of 5,000 new, 2,000 cached and 1,500 output tokens: 20 x $0.0252.
    expect(sonnet).toBeGreaterThan(0.5);
  });
});
