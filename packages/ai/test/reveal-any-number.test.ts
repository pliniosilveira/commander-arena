// "You may reveal X black cards in your hand" (`handCards.anyNumber`, CR 701.20a, 608.2d): every agent answers the question of which cards to show with a legal action, and the casual agent
// shows every card it can, since showing a card costs nothing and each one makes the -X/-X larger. The card is SYNTHETIC (engine fixture `synthetic-reveal-any.ts`).
import { type Action, syntheticCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  type Agent,
  CasualAgent,
  GreedyAgent,
  HeuristicAgent,
  RandomLegalAgent,
} from '../src/index';
import { CTX } from './helpers';

const ASSASSIN = 'SYNTHETIC Reveal Assassin';

/** Seat 0 has cast the Assassin with two black cards and a red card in hand; the trigger has its target (the Bears) and is about to ask which cards to show. */
function board(): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(syntheticCard(ASSASSIN))
    .seat(0)
    .hand(ASSASSIN, 'Typhoid Rats', 'Yargle, Glutton of Urborg', 'Lightning Bolt')
    .battlefield('Swamp', { count: 4 })
    .library('Forest', 'Forest', 'Forest')
    .seat(1)
    .battlefield('Grizzly Bears')
    .library('Forest', 'Forest', 'Forest')
    .seat(2)
    .library('Forest', 'Forest', 'Forest')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(ASSASSIN, { pay: true });
  g.passAll();
  g.act(0).chooseTargets('Grizzly Bears');
  g.passAll();
  return g;
}

async function answer(agent: Agent, g: ScenarioGame): Promise<Action> {
  const decision = g.state.pending;
  if (decision?.kind !== 'chooseCards') throw new Error('the cards are not asked for');
  const view = g.view(decision.seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  const action = await agent.decide(view, view.pending, CTX);
  expect(JSON.stringify(g.legalActions(decision.seat))).toContain(JSON.stringify(action));
  return action;
}

describe('which cards to reveal', () => {
  test('the casual agent shows both black cards and the Bears die', async () => {
    const g = board();
    const action = await answer(new CasualAgent({ seed: 1 }), g);
    expect(action).toMatchObject({ kind: 'chooseCards' });
    expect(action.kind === 'chooseCards' ? action.objects : []).toHaveLength(2);
    g.choose(0, action);
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test.each([
    ['random', () => new RandomLegalAgent({ seed: 3 })],
    ['greedy', () => new GreedyAgent({ seed: 3 })],
    ['heuristic', () => new HeuristicAgent({ seed: 3 })],
  ] as const)(
    'the %s agent answers with a legal action and the game goes on',
    async (_name, make) => {
      const g = board();
      g.choose(0, await answer(make(), g));
      expect(g.state.pending?.kind).not.toBe('chooseCards');
      g.expect.invariants();
    },
  );
});
