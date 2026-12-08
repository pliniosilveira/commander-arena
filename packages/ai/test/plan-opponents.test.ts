// The opponents' deck profiles an outside planner gets (issue 846): read from the decklists only, the same on the real game and on
// any copy the seat may hold, and handed to the planner by the PlannedAgent once a copy is available.
import {
  createGame,
  createRng,
  determinize,
  type GameConfig,
  getView,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { ARENA_DECKS } from '../src/arena-decks';
import { HeuristicAgent } from '../src/heuristic-agent';
import { MAX_THREATS, opponentsOf } from '../src/plan-opponents';
import { summarize } from '../src/plan-summary';
import type { PlanAdvisor, PlanRequest } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { runGame } from '../src/runner';
import { plan } from './planned-helpers';

function config(): GameConfig {
  const [a, , c] = ARENA_DECKS;
  if (a === undefined || c === undefined) throw new Error('need the arena decks');
  return { seed: 3, decks: [a, c] };
}

describe('the opponents of a planner', () => {
  test('one profile for each other seat, read from its decklist, the same on any copy of the game', () => {
    const state = createGame(config()).state;
    const opponents = opponentsOf(state, 0);
    expect(opponents.map((o) => o.seat)).toEqual([1]);
    const [o] = opponents;
    if (o === undefined) throw new Error('no profile');
    expect(['aggro', 'midrange', 'control', 'combo']).toContain(o.archetype);
    expect(['commander', 'combat', 'spells']).toContain(o.route);
    expect(o.cards).toBe(ARENA_DECKS[2]?.cards.length);
    expect(o.spells).toBeLessThan(o.cards);
    expect(o.threats.length).toBeGreaterThan(0);
    expect(o.threats.length).toBeLessThanOrEqual(MAX_THREATS);
    // The deck's commander is always a threat, and marked.
    expect(o.threats.some((t) => t.endsWith(' (commander)'))).toBe(true);
    // A copy of the game as seat 0 may see it gives the same profile: nothing hidden is read.
    for (const seed of [1, 2, 3]) {
      expect(opponentsOf(determinize(state, 0, createRng(seed)), 0)).toEqual(opponents);
    }
    // The other seat sees seat 0's deck.
    expect(opponentsOf(state, 1).map((x) => x.seat)).toEqual([0]);
  });

  test('the summary carries them when given, and leaves the field out when not', () => {
    const state = createGame(config()).state;
    const opponents = opponentsOf(state, 0);
    const seen = getView(state, 0);
    expect(summarize(seen, seen.pending, [], opponents).opponents).toEqual(opponents);
    expect('opponents' in summarize(seen, seen.pending, [])).toBe(false);
  });

  test('the PlannedAgent sends them with its plan requests, read once from a copy of the game', async () => {
    const requests: PlanRequest[] = [];
    const advisor: PlanAdvisor = {
      async plan(request) {
        requests.push(request);
        return { ok: true, plan: plan(), model: 'fake' };
      },
      async check() {
        return { ok: true, holds: true, reason: 'fine', model: 'fake' };
      },
    };
    const agent = new PlannedAgent({ executor: new HeuristicAgent({ seed: 5 }), advisor });
    await runGame(config(), [agent, new HeuristicAgent({ seed: 6 })], {
      maxTurns: 4,
      maxActions: 600,
    });
    expect(requests.length).toBeGreaterThan(0);
    const expected = opponentsOf(createGame(config()).state, 0);
    for (const r of requests) expect(r.summary.opponents).toEqual(expected);
  }, 120_000);
});
