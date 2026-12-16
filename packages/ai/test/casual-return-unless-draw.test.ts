// CasualAgent (and HeuristicAgent, which delegates) answers "return that creature to its owner's hand unless its controller has you draw a card" (`purpose` 'returnUnlessDraw', CR 101.4,
// 608.2d): a creature that costs less than a card is worth to cast again goes back, a costly one stays and the opponent draws. Every answer is legal. The card is the SYNTHETIC
// Decoy Trick of the engine's fixtures (the AST of Decoy Gambit).
import { type Action, applyAction, getLegalActions, syntheticCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const GAMBIT = 'SYNTHETIC Decoy Trick';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

/** Seat 0 has cast the probe at `creature` of seat 1 (three seats: seat 2 has none); seat 1 is asked. */
function asked(creature: string): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(syntheticCard(GAMBIT))
    .seat(0)
    .library(...LIBRARY)
    .hand(GAMBIT)
    .battlefield('Island', 'Island', 'Island')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(creature)
    .seat(2)
    .library(...LIBRARY)
    .build();
  g.act(0).cast(GAMBIT).targets([creature]).pay();
  g.passAll();
  return g;
}

async function decide(
  g: ScenarioGame,
  agent: CasualAgent | HeuristicAgent | RandomLegalAgent,
): Promise<Action> {
  const view = g.view(1);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, CTX);
}

function expectLegal(g: ScenarioGame, action: Action) {
  expect(
    getLegalActions(g.state, 1).some((a) => JSON.stringify(a) === JSON.stringify(action)),
  ).toBe(true);
  expect(applyAction(g.state, 1, action).ok).toBe(true);
}

describe('return that creature unless its controller has you draw a card', () => {
  test.each([
    ['Llanowar Elves', 'return'],
    ['Grizzly Bears', 'return'],
    ['Giant Spider', 'draw'],
    ['Serra Angel', 'draw'],
  ])('the casual agent with %s answers %s', async (creature, option) => {
    const g = asked(creature);
    g.expect.pending('chooseOption', 1);
    const a = await decide(g, new CasualAgent({ seed: 1 }));
    expect(a).toEqual({ kind: 'chooseOption', option });
    expectLegal(g, a);
  });

  test('the heuristic agent gives the same answer as the casual one', async () => {
    const g = asked('Serra Angel');
    const a = await decide(g, new HeuristicAgent({ seed: 1 }));
    expect(a).toEqual({ kind: 'chooseOption', option: 'draw' });
    expectLegal(g, a);
  });

  test('the random agent answers with a legal option', async () => {
    const g = asked('Giant Spider');
    for (let seed = 1; seed <= 5; seed++) {
      expectLegal(g, await decide(g, new RandomLegalAgent({ seed })));
    }
  });
});
