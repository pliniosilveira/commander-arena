// The agents and Gilded Drake's exchange ("up to one target creature an opponent controls", sacrificed when none is exchanged): every answer is one the engine accepts, and the
// Casual and Heuristic agents take the opponent's creature, not nothing. The card is SYNTHETIC.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { ctxFor } from './heuristic-helpers';

const DRAKE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Drake',
  layout: 'normal',
  colorIdentity: ['U'],
  support: 'supported',
  faces: [
    {
      name: 'SYNTHETIC Drake',
      manaCost: ['1', 'U'],
      supertypes: [],
      types: ['creature'],
      subtypes: [],
      colors: ['U'],
      power: 3,
      toughness: 3,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      spell: null,
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
          targets: [
            {
              id: 't',
              what: {
                kind: 'object',
                filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
              },
              min: 0,
              max: 1,
            },
          ],
          effect: {
            kind: 'sequence',
            effects: [
              {
                kind: 'exchangeControl',
                first: { kind: 'this' },
                second: { kind: 'target', id: 't' },
                resolvesWithIllegalTarget: true,
              },
              {
                kind: 'conditional',
                condition: { kind: 'not', term: { kind: 'didPrevious' } },
                effect: { kind: 'sacrifice', objects: { kind: 'this' } },
              },
            ],
          },
        },
      ],
    },
  ],
};

const board = () => {
  const g = scenario({ seats: 3 })
    .define(DRAKE)
    .seat(0)
    .hand(DRAKE.name)
    .battlefield('Island', { count: 2 })
    .library('Island', 'Island')
    .seat(1)
    .battlefield('Serra Angel')
    .library('Island', 'Island')
    .seat(2)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(DRAKE.name, { pay: true });
  for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1)
    g.act(g.state.pending.seat).pass();
  return g;
};

describe('the target of the exchange', () => {
  test.each([
    ['random', new RandomLegalAgent({ seed: 3 })],
    ['casual', new CasualAgent({ seed: 3 })],
    ['heuristic', new HeuristicAgent({ seed: 3 })],
  ] as const)('the %s agent answers legally', async (name, agent) => {
    const g = board();
    expect(g.state.pending?.kind).toBe('targets');
    const view = g.view(0);
    if (view.pending === null) throw new Error('nothing asked');
    const action = await agent.decide(view, view.pending, ctxFor(g));
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    if (name !== 'random')
      expect(action).toMatchObject({ kind: 'chooseTargets', targets: [{ kind: 'object' }] });
  });
});
