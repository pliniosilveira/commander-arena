// CasualAgent, HeuristicAgent and RandomLegalAgent play a game of three seats with the permission of the player whose turn it is to play one land or cast one spell from among the cards a
// permanent exiled (`playFromLinkedExile` with `turnPlayer`, Share the Spoils; the SYNTHETIC card of the engine fixtures `synthetic-share-spoils.ts`), on real engine states built with the scenario
// DSL. Every action an agent picks is one the engine lists and accepts (nothing is rejected, no agent falls back), the state keeps its invariants, and the cards exiled with the enchantment are
// played from exile by the players whose turn it is, never by another one.
import type { Action } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const KEEPER = 'SYNTHETIC Spoils Keeper';
const TOP = ['Mountain', 'Grizzly Bears', 'Lightning Bolt', 'Giant Spider', 'Serra Angel'];
const REST = Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? 'Forest' : 'Mountain'));

/** Seat 0 has cast the enchantment, which exiled the top card of each library. */
function start(): ScenarioGame {
  const b = scenario({ seats: 3 })
    .seat(0)
    .hand(KEEPER)
    .battlefield('Mountain', 'Mountain', 'Forest', 'Forest')
    .library(...TOP, ...REST)
    .seat(1)
    .battlefield('Mountain', 'Forest')
    .library(...TOP, ...REST)
    .seat(2)
    .battlefield('Mountain', 'Forest')
    .library(...TOP, ...REST);
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(KEEPER, { pay: true });
  g.passAll();
  return g;
}

const AGENTS = [
  ['casual', (seed: number) => new CasualAgent({ seed })],
  ['heuristic', (seed: number) => new HeuristicAgent({ seed })],
  ['random', (seed: number) => new RandomLegalAgent({ seed })],
] as const;

test.each(AGENTS)(
  'the %s agent plays whole turns of three seats with the permission, and the engine accepts every action',
  async (_name, make) => {
    const g = start();
    const agents = [make(1), make(2), make(3)];
    let viaPermission = 0;
    for (let i = 0; i < 1500 && g.state.result === null; i++) {
      if (g.state.turn.number > 12) break;
      const seat = g.deciding;
      const view = g.view(seat);
      if (view.pending === null) throw new Error('the deciding seat does not see its decision');
      const agent = agents[seat];
      if (agent === undefined) throw new Error('no agent for the seat');
      const action: Action = await agent.decide(view, view.pending, CTX);
      const before = g.events.length;
      g.choose(seat, action);
      for (const e of g.events.slice(before)) {
        if ((e.kind === 'spellCast' || e.kind === 'landPlayed') && e.viaLinkedExile !== undefined) {
          // Only the player whose turn it is uses the permission (CR 601.2a, 305.1).
          expect(e.seat).toBe(g.state.turn.activeSeat);
          viaPermission += 1;
        }
      }
    }
    g.expect.invariants();
    // The turn passed through all three seats at least once.
    expect(g.state.turn.number).toBeGreaterThan(3);
    // The agents did use the permission (the number depends on the agent: each seat plays at most one card a turn).
    expect(viaPermission).toBeGreaterThan(0);
    expect(viaPermission).toBeLessThanOrEqual(g.state.turn.number);
    for (const a of agents) expect(a.fallbacks?.length ?? 0).toBe(0);
  },
  120_000,
);
