// "Can't be blocked unless all creatures defending player controls block it" (Tromokratis, CR 509.1b): every agent's declaration is accepted by the engine, whether the defender
// has two untapped creatures (block with both or not at all) or one is tapped (no block). The cards are SYNTHETIC.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { creature, ctxFor } from './heuristic-helpers';

const base = creature('SYNTHETIC All Must Block', 5, 5);
const ALL: CardDefinition = {
  ...base,
  faces: base.faces.map((f) => ({
    ...f,
    abilities: [
      {
        kind: 'static' as const,
        static: {
          kind: 'restriction' as const,
          subject: { kind: 'this' as const },
          restriction: 'cantBeBlockedUnlessAllDefenderCreaturesBlock' as const,
        },
      },
    ],
  })),
};
const X = creature('SYNTHETIC Blocker X', 2, 2);
const Y = creature('SYNTHETIC Blocker Y', 2, 2);

function game(tappedY: boolean) {
  const g = scenario()
    .define(ALL)
    .define(X)
    .define(Y)
    .seat(0)
    .battlefield(X.name)
    .battlefield(Y.name, tappedY ? { tapped: true } : {})
    .library('Island', { count: 4 })
    .seat(1)
    .battlefield(ALL.name)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(1).attack([ALL.name]);
  g.advanceTo('declareBlockers', { block: false });
  return g;
}

describe('agents declare legal blocks against an attacker that needs every blocker', () => {
  for (const tapped of [false, true]) {
    test(tapped ? 'one creature tapped' : 'both untapped', async () => {
      const agents = [
        new RandomLegalAgent({ seed: 3 }),
        new CasualAgent({ seed: 3 }),
        new GreedyAgent({ seed: 3 }),
        new HeuristicAgent({ seed: 3 }),
      ];
      for (const agent of agents) {
        const g = game(tapped);
        const view = g.view(g.deciding);
        if (view.pending === null) throw new Error('no decision');
        const action = await agent.decide(view, view.pending, ctxFor(g));
        expect(applyAction(g.state, g.deciding, action).ok, agent.name).toBe(true);
        if (action.kind === 'declareBlockers') {
          expect(action.blocks.length === 0 || action.blocks.length === 2, agent.name).toBe(true);
        }
      }
    });
  }
});
