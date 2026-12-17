// "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it." (Sudden Substitution, CR 701.12b, 115.7d): the
// player who gained the spell is asked for its new targets (`forCopy`, the seat of the decision is the controller of the spell, not of the resolving spell). Every agent's answer is
// accepted by the engine, whether that player is the casual agent or another one. The cards are SYNTHETIC.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { ctxFor } from './heuristic-helpers';

const SPELL = { kind: 'target', id: 's' } as const;
const CREATURE = { kind: 'target', id: 'c' } as const;
const SUB: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Substitution',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Substitution',
      manaCost: ['U', 'U'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['U'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [],
      spell: {
        targets: [
          {
            id: 's',
            what: { kind: 'object', filter: { stackKind: 'spell', notTypes: ['creature'] } },
          },
          {
            id: 'c',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exchangeControl', first: SPELL, second: CREATURE },
            { kind: 'chooseNewTargets', spell: SPELL, chooser: 'spellController' },
          ],
        },
      },
    },
  ],
  colorIdentity: ['U'],
  support: 'supported',
};

function game() {
  const g = scenario({ seats: 3 })
    .define(SUB)
    .seat(0)
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .library('Island', { count: 6 })
    .seat(1)
    .hand(SUB.name)
    .battlefield('Island', 'Island')
    .library('Island', { count: 6 })
    .seat(2)
    .battlefield('Grizzly Bears')
    .library('Island', { count: 6 })
    .at('precombatMain')
    .build();
  g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
  g.act(0).pass();
  g.act(1).cast(SUB.name, { targets: ['Lightning Bolt', 'Grizzly Bears'], pay: true });
  g.passAll();
  return g;
}

describe('the player who gained a spell answers the question of its new targets', () => {
  test('the question is for the new controller, and every agent answers it legally', async () => {
    const agents = [
      new RandomLegalAgent({ seed: 5 }),
      new CasualAgent({ seed: 5 }),
      new GreedyAgent({ seed: 5 }),
      new HeuristicAgent({ seed: 5 }),
    ];
    for (const agent of agents) {
      const g = game();
      expect(g.deciding, agent.name).toBe(2);
      const view = g.view(2);
      if (view.pending === null) throw new Error('no decision');
      expect(view.pending.kind).toBe('targets');
      const action = await agent.decide(view, view.pending, ctxFor(g));
      expect(applyAction(g.state, 2, action).ok, agent.name).toBe(true);
      expect(agent.fallbacks ?? [], agent.name).toEqual([]);
    }
  });
});
