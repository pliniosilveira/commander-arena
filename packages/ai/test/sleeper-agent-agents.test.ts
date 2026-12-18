// CasualAgent and HeuristicAgent at a table with a permanent that any player may activate, that must attack each combat and that can't attack its owner or planeswalkers its owner controls
// (SYNTHETIC Sleeper Agent, the shape of Xantcha, Sleeper Agent; CR 602.2, 508.1a, 508.1d): the engine now lists its ability for every player, and the agents play on without a rejected action,
// an error or a stall, as its controller and as the others. (The agents use none of its ability: it is one they have no rule to judge.)
import type { Ability, CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const AGENT = 'SYNTHETIC Sleeper Agent';

const abilities: readonly Ability[] = [
  {
    kind: 'static',
    static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'attacksEachCombat' },
  },
  {
    kind: 'static',
    static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'cantAttackOwner' },
  },
  {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['3'] }],
    activator: 'anyPlayer',
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'loseLife', player: { kind: 'controllerOf', of: { kind: 'this' } }, amount: 2 },
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
      ],
    },
  },
];

const sleeper: CardDefinition = {
  oracleId: null,
  name: AGENT,
  layout: 'normal',
  faces: [
    {
      name: AGENT,
      manaCost: ['3'],
      supertypes: [],
      types: ['artifact', 'creature'],
      subtypes: [],
      colors: [],
      power: 3,
      toughness: 3,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities,
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

const AGENTS = [
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
] as const;

/** Seat 0 owns the Sleeper Agent, seat 1 controls it; every seat has lands and cards. */
function table(): ScenarioGame {
  let b = scenario({ seats: 3 }).define(sleeper);
  for (let s = 0; s < 3; s += 1) {
    b = b.seat(s).library('Plains', { count: 30 }).battlefield('Plains', { count: 4 });
  }
  b = b.seat(0).battlefield(AGENT, { controller: 1 });
  return b.at('precombatMain', { active: 0, turn: 4 }).build();
}

describe.each(AGENTS)('%s with a permanent any player may activate', (_name, make) => {
  test('three seats of the agent play two turns around it with no rejected action', async () => {
    const g = table();
    const agents = [make(), make(), make()];
    const start = g.state.turn.number;
    let steps = 0;
    while (g.state.turn.number < start + 6 && steps < 2500) {
      const d = g.state.pending;
      if (d === null) break;
      const view = g.view(d.seat);
      if (view.pending === null) break;
      const action = await agents[d.seat]?.decide(view, view.pending, CTX);
      if (action === undefined) throw new Error('no agent for the seat');
      const done = g.act(d.seat).try.action(action);
      expect(done.ok, JSON.stringify(action)).toBe(true);
      steps += 1;
    }
    expect(g.state.turn.number).toBeGreaterThanOrEqual(start + 6);
    g.expect.invariants();
  }, 60_000);
});
