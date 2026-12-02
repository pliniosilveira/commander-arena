// Whole games of the PlannedAgent (issue 624) with a fake advisor: the games are deterministic, the shadow
// decisions do not change them, and the action log replays without any advisor.
import { type GameConfig, stateHash } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { ARENA_DECKS } from '../src/arena-decks';
import { HeuristicAgent } from '../src/heuristic-agent';
import type { PlanAdvisor, PlanRequest } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { replayGame, runGame } from '../src/runner';
import { plan, step } from './planned-helpers';

const TIMEOUT_MS = 180_000;

/** Plays the first land the summary lists, then holds; blocks nothing; always says the plan holds; decides the mulligan. */
function landAdvisor(): PlanAdvisor {
  return {
    async plan(request: PlanRequest) {
      const land = request.summary.legalNow
        .map((line) => /^playLand (o\d+)/.exec(line)?.[1])
        .find((id) => id !== undefined);
      const steps = land === undefined ? [] : [step({ action: 'playLand', object: land })];
      return { ok: true, plan: plan({ steps }), model: 'fake' };
    },
    async check() {
      return { ok: true, holds: true, reason: 'fine', model: 'fake' };
    },
    // Mulligans once with a seven-card hand of no land, else keeps with the first cards to the bottom.
    async mulligan(request) {
      const lands = request.hand.filter((c) => c.types.includes('land')).length;
      const decision = lands === 0 && request.canMulligan ? 'mulligan' : 'keep';
      const bottom =
        decision === 'keep' ? request.hand.slice(0, request.bottomIfKeep).map((c) => c.id) : [];
      return { ok: true, answer: { decision, bottom, reason: 'fake' }, model: 'fake' };
    },
  };
}

async function play(shadow: boolean) {
  const deck = ARENA_DECKS[0];
  if (deck === undefined) throw new Error('need an arena deck');
  const config: GameConfig = { seed: 7, decks: [deck, deck] };
  const agent = new PlannedAgent({
    executor: new HeuristicAgent({ seed: 11 }),
    advisor: landAdvisor(),
    ...(shadow ? { shadow: new HeuristicAgent({ seed: 11 }) } : {}),
  });
  const run = await runGame(config, [agent, new HeuristicAgent({ seed: 12 })], {
    maxTurns: 8,
    maxActions: 2000,
  });
  return { config, run, agent };
}

describe('games against a fake advisor', () => {
  test(
    'are deterministic, unchanged by the shadow decisions, and replay without the advisor',
    async () => {
      const a = await play(false);
      const b = await play(false);
      const c = await play(true);
      expect(a.run.log.length).toBeGreaterThan(20);
      expect(b.run.log).toEqual(a.run.log);
      expect(c.run.log).toEqual(a.run.log);
      expect(stateHash(replayGame(a.config, a.run.log))).toBe(stateHash(a.run.state));
      // The shadow saw the decisions the plan answered (the land plays at least).
      const counts = c.agent.shadowCounts;
      expect(counts.agreements + c.agent.drainShadow().length + counts.skipped).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );
});
