// Odric, Master Tactician (`controlBlocks` for this combat, CR 509.1a): a full combat in which the attacker's controller is asked for the blocks of the defender's creatures.
// Every agent answers the decision, the engine accepts the answer and the combat resolves. SYNTHETIC card, defined here.
import {
  type Action,
  applyAction,
  type CardDefinition,
  type GameState,
  getView,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const ODRIC = 'SYNTHETIC Odric';
const BEAR = 'Grizzly Bears';

const odric = {
  oracleId: null,
  name: ODRIC,
  layout: 'normal',
  support: 'supported',
  colorIdentity: ['W'],
  faces: [
    {
      name: ODRIC,
      manaCost: ['2', 'W', 'W'],
      supertypes: [],
      types: ['creature'],
      subtypes: ['Human', 'Soldier'],
      colors: ['W'],
      power: 3,
      toughness: 4,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'attackBatch', who: 'you', atLeast: 4, includesSource: true },
          effect: { kind: 'controlBlocks', duration: 'combat' },
        },
      ],
      spell: null,
    },
  ],
} as CardDefinition;

/** Seat 0 attacks seat 1 with Odric and three Bears; the declare blockers decision (asked of seat 0) is pending. */
function odricAttack(): GameState {
  const g = scenario()
    .define(odric)
    .seat(0)
    .battlefield(ODRIC, BEAR, BEAR, BEAR)
    .library('Island', { count: 4 })
    .seat(1)
    .battlefield(BEAR, BEAR)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  const attack: Action = {
    kind: 'declareAttackers',
    attacks: [g.id(ODRIC), ...[0, 1, 2].map((n) => g.id({ name: BEAR, seat: 0, nth: n }))].map(
      (attacker) => ({ attacker, target: { kind: 'player' as const, seat: 1 } }),
    ),
  };
  const declared = applyAction(g.state, 0, attack);
  if (!declared.ok) throw new Error(declared.error);
  let next = declared.state;
  for (let i = 0; i < 10 && next.pending?.kind !== 'declareBlockers'; i += 1) {
    const passed = applyAction(next, next.pending?.seat ?? 0, { kind: 'pass' });
    if (!passed.ok) throw new Error(passed.error);
    next = passed.state;
  }
  return next;
}

describe('each agent declares the blocks of the defender when Odric triggers', () => {
  const state = odricAttack();
  const decision = state.pending;
  if (decision?.kind !== 'declareBlockers') throw new Error('no declare blockers decision');

  test('the decision is the controller’s, about the defender’s creatures', () => {
    expect([decision.seat, decision.defender]).toEqual([0, 1]);
    expect(decision.attackers).toHaveLength(4);
    expect(decision.candidates).toHaveLength(2);
    expect(state.combat?.blocksChosenBy).toBe(0);
  });

  for (const [name, make] of [
    ['CasualAgent', () => new CasualAgent({ seed: 1 })],
    ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
    ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
    ['RandomLegalAgent', () => new RandomLegalAgent({ seed: 3 })],
  ] as const) {
    test(`${name} answers, the engine accepts it and the combat goes on to damage`, async () => {
      const action = await make().decide(getView(state, 0), decision, CTX);
      if (action.kind !== 'declareBlockers') throw new Error(`answered ${action.kind}`);
      const next = applyAction(state, 0, action);
      expect(next.ok).toBe(true);
      if (!next.ok) return;
      // Pass priority until combat is over; the defender never gets to choose a block.
      let current = next.state;
      for (let i = 0; i < 40 && current.combat !== null; i += 1) {
        expect(current.pending?.kind).not.toBe('declareBlockers');
        const seat = current.pending?.seat ?? 0;
        const stepped = applyAction(current, seat, { kind: 'pass' });
        if (!stepped.ok) break;
        current = stepped.state;
      }
      expect(current.combat).toBeNull();
    });
  }
});
