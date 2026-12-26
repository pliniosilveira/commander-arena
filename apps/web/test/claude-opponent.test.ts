/**
 * The Claude opponent in the host (issue 624), with fake advisors and no network: the plan's rationale and the
 * switches in the game log, the badge's status in the snapshot, the Claude section of the finished game, and the
 * rule that the API key never reaches a game, a replay, a report or the game history.
 */
import {
  type Agent,
  HeuristicAgent,
  type PlanAdvisor,
  type PlanNote,
  PlannedAgent,
  type PlanRequest,
  RandomLegalAgent,
} from '@commander-arena/ai';
import { type GameRecord, historyGameText, parseHistoryGame } from '@commander-arena/cards';
import { describe, expect, test } from 'vitest';
import { createAgent } from '../src/game/agents';
import { dumbMoveIssue } from '../src/game/ai-report';
import { ClaudeSession, fakeAdvisor, withClaudeAdvisor } from '../src/game/claude/session';
import { guardedAdvisor, noteLine } from '../src/game/claude-host';
import { historyGameOf } from '../src/game/game-history';
import { GameHost, type HostOptions } from '../src/game/host';
import type { AiKind, GameClient, LogEntry, Snapshot } from '../src/game/protocol';

const KEY = 'sk-ant-api03-TEST-ONLY-not-a-real-key-0123456789';
const clock = () => 0;
const options = {
  seed: 11,
  humanDeck: 'white-knights',
  aiDeck: 'swamp-forest',
  ai: 'claude' as AiKind,
};
const version = { commit: 'abc1234', date: '2026-12-01', engine: 5, parser: 6 };

interface Played {
  client: GameClient;
  snaps: Snapshot[];
  log: LogEntry[];
  requests: PlanRequest[];
}

/** A game against Claude through the page's wrapper: `advisor` stands for the API, the human answers at random. */
async function play(
  advisor: PlanAdvisor | null,
  answers: number,
  hostOptions: Partial<HostOptions> = {},
): Promise<Played> {
  const requests: PlanRequest[] = [];
  const session = new ClaudeSession({
    readKey: () => (advisor === null ? null : KEY),
    makeAdvisor: () => {
      if (advisor === null) throw new Error('no advisor');
      return {
        plan: (r) => {
          requests.push(r);
          return advisor.plan(r);
        },
        check: (r) => advisor.check(r),
        ...(advisor.mulligan === undefined ? {} : { mulligan: advisor.mulligan }),
      };
    },
  });
  const client = withClaudeAdvisor(new GameHost({ clock, ...hostOptions }), session);
  let snap = (await client.newGame(options)).snapshot;
  const snaps = [snap];
  const log = [...snap.log];
  const human = new RandomLegalAgent({ seed: 3 });
  for (let i = 0; i < answers && snap.view.result === null; i++) {
    const decision = snap.view.pending;
    if (decision === null) break;
    snap = await client.act(
      await human.decide(snap.view, decision, { budgetMs: 1000, now: clock }),
    );
    snaps.push(snap);
    log.push(...snap.log);
  }
  return { client, snaps, log, requests };
}

async function recordOf(client: GameClient): Promise<GameRecord> {
  const record = await client.gameRecord();
  if (record === null) throw new Error('expected a record');
  return record;
}

describe('a game against the Claude opponent', () => {
  test("keeps Claude's reasoning out of the game log, in the record, and shows Claude in the status", async () => {
    const { client, snaps, requests } = await play(fakeAdvisor('ok', 0), 30);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0]?.summary.yourHand).toBeDefined();
    // The summary is the AI seat's view: the human's hand is a count only.
    expect(requests.every((r) => r.summary.yourHand.every((o) => o.controller === r.seat))).toBe(
      true,
    );
    // During the game, no line carries a plan's rationale, a check's reason or a mulligan's reason (issue 747).
    const texts = JSON.stringify(snaps.map((x) => x.log));
    for (const words of [
      'Fake plan',
      'Fake mulligan',
      'fake check',
      "Claude's plan",
      'Claude keeps',
    ]) {
      expect(texts).not.toContain(words);
    }
    // The record keeps them, for after the game.
    const record = await recordOf(client);
    expect(record.claude?.calls).toContainEqual(
      expect.objectContaining({ kind: 'plan', rationale: 'Fake plan: play a land and see.' }),
    );
    expect(record.claude?.calls?.[0]).toMatchObject({
      kind: 'mulligan',
      answer: { decision: 'keep', reason: 'Fake mulligan: keep.' },
      atMs: 0,
    });
    // Each call's start, from the first call's: they tell whether a call came after the cache's five minutes.
    const starts = (record.claude?.calls ?? []).map((c) => c.atMs);
    expect(starts.every((at) => typeof at === 'number' && at >= 0)).toBe(true);
    expect(starts).toEqual([...starts].sort((a, b) => (a ?? 0) - (b ?? 0)));
    // The role of the last plan depends on the turn (a land drop alone goes to the checker's model, `mainTier`).
    expect(snaps.at(-1)?.claudeStatus?.[1]).toMatchObject({
      mode: 'claude',
      model: 'claude-sonnet-5-5',
    });
  }, 60_000);

  test("asks Claude for the AI seat's mulligan while the player still looks at the opening hand", async () => {
    const base = fakeAdvisor('ok', 0);
    let mulliganCalls = 0;
    const counting: PlanAdvisor = {
      plan: (r) => base.plan(r),
      check: (r) => base.check(r),
      mulligan: (r) => {
        mulliganCalls += 1;
        if (base.mulligan === undefined) throw new Error('the fake has a mulligan');
        return base.mulligan(r);
      },
    };
    // A game where the player is the starting seat: the AI seat has not been asked, and its call is already out.
    let checked = false;
    for (let seed = 1; seed <= 12 && !checked; seed++) {
      mulliganCalls = 0;
      const session = new ClaudeSession({ readKey: () => KEY, makeAdvisor: () => counting });
      const client = withClaudeAdvisor(new GameHost({ clock }), session);
      const first = (await client.newGame({ ...options, seed })).snapshot;
      if (first.steps.some((step) => step.seat !== 0 && step.action?.kind === 'keepHand')) continue;
      checked = true;
      expect(first.view.pending?.kind).toBe('mulligan');
      expect(mulliganCalls).toBe(1);
      // The player's answer does not ask Claude again for the same hand.
      await client.act({ kind: 'keepHand' });
      expect(mulliganCalls).toBe(1);
    }
    expect(checked).toBe(true);
  }, 60_000);

  test('a failing advisor switches to the offline AI, says so, and records the switch', async () => {
    const { client, snaps, log } = await play(fakeAdvisor('fail', 0), 20);
    expect(snaps.at(-1)?.claudeStatus?.[1]).toMatchObject({ mode: 'offline', failure: 'error' });
    expect(log.map((l) => l.text)).toContain(
      'Claude unavailable (API error); the offline AI is playing.',
    );
    // The offline AI still plays: the game goes on.
    expect(snaps.at(-1)?.actionCount).toBeGreaterThan(10);
    const record = await recordOf(client);
    expect(record.claude?.switches[0]).toMatchObject({ seat: 1, to: 'offline', failure: 'error' });
  }, 60_000);

  test('without a key the game plays with the offline AI and says why', async () => {
    const { snaps } = await play(null, 5);
    expect(snaps.at(-1)?.claudeStatus?.[1]).toMatchObject({
      mode: 'offline',
      failure: 'unavailable',
      detail: 'no Claude API key is set',
    });
  }, 60_000);

  test('keeps the shadow disagreements in the finished-game record, which the history reads back', async () => {
    // The shadow always passes, so every land the plan plays is a disagreement.
    const makeAgent: HostOptions['makeAgent'] = (seed, kind, extras) =>
      kind !== 'claude'
        ? createAgent(seed, kind, extras)
        : new PlannedAgent({
            executor: new HeuristicAgent({ seed }),
            shadow: { name: 'passer', decide: async () => ({ kind: 'pass' }) } satisfies Agent,
            ...(extras?.advisor === undefined ? {} : { advisor: extras.advisor }),
          });
    const { client } = await play(fakeAdvisor('ok', 0), 40, { makeAgent });
    const record = await recordOf(client);
    expect(record.ai).toBe('claude');
    const first = record.claude?.disagreements.find((x) => x.claude.kind === 'playLand');
    expect(first).toMatchObject({
      seat: 1,
      claude: { kind: 'playLand' },
      heuristic: { kind: 'pass' },
      rationale: 'Fake plan: play a land and see.',
    });
    // The index is the action Claude's plan chose, in the game's action log.
    expect(record.actions[first?.actionIndex ?? -1]).toEqual({ seat: 1, action: first?.claude });
    const game = historyGameOf(record, version, { kind: 'win', winner: 0 }, 5);
    expect(parseHistoryGame(JSON.parse(historyGameText(game))).claude).toEqual(record.claude);
  }, 60_000);

  test("records every move of Claude's plan, so any other move of the seat is the built-in AI's", async () => {
    // The built-in AI as its own shadow: it agrees with some of the plan's moves, which no disagreement lists.
    const { client } = await play(fakeAdvisor('ok', 0), 40);
    const record = await recordOf(client);
    const claude = record.claude;
    const followed = claude?.followed ?? [];
    const indexes = followed.map((f) => f.actionIndex);
    expect(claude?.agreements).toBeGreaterThan(0);
    expect(new Set(indexes).size).toBe(indexes.length);
    for (const f of followed) expect(record.actions[f.actionIndex]?.seat).toBe(f.seat);
    expect(followed).toContainEqual(
      expect.objectContaining({ seat: 1, rationale: 'Fake plan: play a land and see.' }),
    );
    // Agreements, disagreements and skipped comparisons together are the plan's moves.
    const disagreements = claude?.disagreements ?? [];
    expect(followed.length).toBe(
      (claude?.agreements ?? 0) + (claude?.skipped ?? 0) + disagreements.length,
    );
    expect(indexes).toEqual(expect.arrayContaining(disagreements.map((d) => d.actionIndex)));
    // The rest of the seat's moves are the built-in AI's.
    expect(record.actions.filter((a) => a.seat === 1).length).toBeGreaterThan(followed.length);
    const game = historyGameOf(record, version, { kind: 'win', winner: 0 }, 5);
    expect(parseHistoryGame(JSON.parse(historyGameText(game))).claude).toEqual(claude);
    // A game saved before the list existed still reads.
    const { followed: _, ...older } = claude ?? { followed: [] };
    expect(parseHistoryGame({ ...game, claude: older }).claude).toEqual(older);
  }, 60_000);

  test('the API key is in no game data: snapshots, log, requests, record, history, report', async () => {
    const { client, snaps, log, requests } = await play(fakeAdvisor('ok', 0), 30);
    const record = await recordOf(client);
    const history = historyGameText(historyGameOf(record, version, { kind: 'win', winner: 0 }, 5));
    const reported = record.actions.findIndex((a) => a.seat === 1);
    const issue = await dumbMoveIssue({
      record,
      reported,
      summary: 'played a land',
      turn: "Opponent's turn 2",
      comment: '',
      version,
    });
    const everything = JSON.stringify({ snaps, log, requests, record, history, issue });
    expect(record.claude).toBeDefined();
    // The call log (issue 747) is part of the record, and of the check.
    expect(record.claude?.calls?.length).toBeGreaterThan(0);
    expect(record.claude?.calls).toContainEqual(
      expect.objectContaining({
        kind: 'plan',
        reason: expect.stringMatching(/^scheduled /),
        outcome: 'ok',
      }),
    );
    // Claude's mulligan (its call and the log line) is part of the record and of the check too.
    expect(record.claude?.calls?.[0]).toMatchObject({
      kind: 'mulligan',
      reason: 'scheduled mulligan',
      outcome: 'ok',
    });
    expect(log.some((l) => l.text.includes('Fake mulligan'))).toBe(false);
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain('TEST-ONLY');
  }, 60_000);
});

describe('the guard around the advisor', () => {
  test('a call that never answers becomes a timeout, and a rejection an error', async () => {
    const never: PlanAdvisor = {
      plan: () => new Promise(() => undefined),
      check: () => Promise.reject(new Error('boom')),
    };
    const guarded = guardedAdvisor(() => never, 20);
    const request = {} as PlanRequest;
    expect(await guarded.plan(request)).toMatchObject({ ok: false, failure: 'timeout' });
    expect(await guarded.check({} as never)).toMatchObject({
      ok: false,
      failure: 'error',
      message: 'boom',
    });
    expect(await guardedAdvisor(() => null).plan(request)).toMatchObject({
      ok: false,
      failure: 'unavailable',
    });
  });
});

describe('the visible log of the notes', () => {
  test('a plan, a check, an adjust and a mulligan write no line; a switch writes a neutral one', () => {
    const notes: PlanNote[] = [
      {
        kind: 'plan',
        role: 'planner',
        model: 'claude-sonnet-5-5',
        reason: 'main',
        trigger: null,
        escalation: null,
        rationale: 'hold up Chaos Warp for their commander',
      },
      { kind: 'check', model: 'm', holds: false, reason: 'keep Chaos Warp', change: 'x' },
      { kind: 'adjust', model: 'm', reason: 'retarget Chaos Warp', applied: true, error: null },
      { kind: 'mulligan', model: 'm', decision: 'keep', bottom: [], reason: 'Chaos Warp in hand' },
    ];
    for (const note of notes) expect(noteLine(note)).toBeNull();
    const line = noteLine({
      kind: 'status',
      from: { mode: 'claude', role: 'planner', model: 'claude-sonnet-5-5' },
      to: { mode: 'offline', failure: 'timeout', detail: 'no answer in 20 s' },
    });
    expect(line?.text).toBe('Claude unavailable (timeout); the offline AI is playing.');
  });
});
