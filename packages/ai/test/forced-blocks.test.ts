// The blocks of another player's creatures (CR 509.1a; Berserker's Frenzy, `controlBlocks`): the agent asked is the one who chose the spell, and it chooses the blocks against the
// defender. Run against a real engine state (the turn log says seat 0 declares the blockers), with SYNTHETIC cards from the engine fixtures.
import { type Action, applyAction, type GameState, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const BIG = 'SYNTHETIC Vanilla 5/5';
const BEARS = 'Grizzly Bears';

/** Seat 0 attacks seat 1 with a 5/5 and has chosen the blocks of seat 1's creatures: the declare blockers decision is asked of seat 0. */
function frenzied(): GameState {
  const g = scenario()
    .seat(0)
    .battlefield(BIG)
    .library('Island', { count: 4 })
    .seat(1)
    .battlefield(BEARS, BEARS)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  const state: GameState = { ...g.state, turnLog: { ...g.state.turnLog, blocksChosenBy: 0 } };
  const attack: Action = {
    kind: 'declareAttackers',
    attacks: [{ attacker: g.id(BIG), target: { kind: 'player', seat: 1 } }],
  };
  const declared = applyAction(state, 0, attack);
  if (!declared.ok) throw new Error(declared.error);
  let next = declared.state;
  // Pass priority until the declare blockers decision comes.
  for (let i = 0; i < 8 && next.pending?.kind !== 'declareBlockers'; i += 1) {
    const seat = next.pending?.seat ?? 0;
    const passed = applyAction(next, seat, { kind: 'pass' });
    if (!passed.ok) throw new Error(passed.error);
    next = passed.state;
  }
  return next;
}

describe('the agent that chose the blocks of the defender uses them against it', () => {
  const state = frenzied();
  const decision = state.pending;
  if (decision?.kind !== 'declareBlockers') throw new Error('no declare blockers decision');

  test('the decision is the chooser’s, about the defender’s creatures', () => {
    expect([decision.seat, decision.defender]).toEqual([0, 1]);
    expect(decision.candidates).toHaveLength(2);
  });

  for (const [name, make] of [
    ['CasualAgent', () => new CasualAgent({ seed: 1 })],
    ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
    ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
  ] as const) {
    test(`${name} puts a defender's creature in front of the 5/5, and the engine accepts it`, async () => {
      const view = getView(state, 0);
      const action = await make().decide(view, decision, CTX);
      if (action.kind !== 'declareBlockers') throw new Error(`answered ${action.kind}`);
      expect(action.blocks.length).toBeGreaterThan(0);
      expect(applyAction(state, 0, action).ok).toBe(true);
    });
  }

  test('RandomLegalAgent answers with a legal declaration', async () => {
    const view = getView(state, 0);
    const action = await new RandomLegalAgent({ seed: 3 }).decide(view, decision, CTX);
    expect(applyAction(state, 0, action).ok).toBe(true);
  });
});
