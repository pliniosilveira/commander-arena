// The agents and an exchange of text boxes as a permanent enters (Deadpool, Trading Card, CR 612.5): every answer is one the engine accepts, and the Casual agent exchanges with an
// opponent's creature, never its own. The cards are SYNTHETIC.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { ctxFor } from './heuristic-helpers';

const NAME = 'SYNTHETIC Trader';
const TRADER: CardDefinition = {
  oracleId: null,
  name: NAME,
  layout: 'normal',
  colorIdentity: ['B'],
  support: 'supported',
  faces: [
    {
      name: NAME,
      manaCost: ['1', 'B'],
      supertypes: [],
      types: ['creature'],
      subtypes: [],
      colors: ['B'],
      power: 5,
      toughness: 3,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      spell: null,
      abilities: [
        {
          kind: 'replacement',
          replacement: {
            kind: 'entersAsCopy',
            what: { types: ['creature'], other: true },
            optional: true,
            duration: 'permanent',
            exchangeTextBox: true,
          },
        },
      ],
    },
  ],
};

const board = () => {
  const g = scenario({ seats: 3 })
    .define(TRADER)
    .seat(0)
    .hand(NAME)
    .battlefield('Swamp', { count: 2 })
    .battlefield('Grizzly Bears')
    .library('Swamp', 'Swamp')
    .seat(1)
    .battlefield('Serra Angel')
    .library('Swamp', 'Swamp')
    .seat(2)
    .library('Swamp', 'Swamp')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(NAME, { pay: true });
  for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1)
    g.act(g.state.pending.seat).pass();
  return g;
};

describe('the creature to exchange text boxes with', () => {
  test.each([
    ['random', new RandomLegalAgent({ seed: 3 })],
    ['casual', new CasualAgent({ seed: 3 })],
    ['heuristic', new HeuristicAgent({ seed: 3 })],
  ] as const)('the %s agent answers legally', async (name, agent) => {
    const g = board();
    expect(g.state.pending?.kind).toBe('choosePermanent');
    const view = g.view(0);
    if (view.pending === null) throw new Error('nothing asked');
    const action = await agent.decide(view, view.pending, ctxFor(g));
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    if (name === 'casual') {
      expect(action).toEqual({ kind: 'choosePermanents', objects: [g.id('Serra Angel')] });
    }
  });
});
