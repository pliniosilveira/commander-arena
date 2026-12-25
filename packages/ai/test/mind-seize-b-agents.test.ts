// The agents' answer to "each player chooses a permanent and puts a counter on it" (CR 101.4, 122.1; Eye of Doom): a harmful counter goes on an opponent's best permanent. SYNTHETIC card.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const EYE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Doom Eye',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Doom Eye',
      manaCost: ['1'],
      supertypes: [],
      types: ['artifact'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
          effect: {
            kind: 'eachPlayerChoosesCounter',
            filter: { zone: 'battlefield', notTypes: ['land'] },
            counter: 'doom',
          },
        },
      ],
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

describe('the permanent that gets a doom counter', () => {
  test.each([
    ['casual', () => new CasualAgent({ seed: 1 })],
    ['greedy', () => new GreedyAgent({ seed: 1 })],
    ['heuristic', () => new HeuristicAgent({ seed: 1 })],
  ])('%s picks the best permanent of the opponent', async (_name, make) => {
    const g = scenario()
      .define(EYE)
      .seat(0)
      .hand(EYE.name)
      .battlefield('Island', 'Grizzly Bears')
      .seat(1)
      .battlefield('Grizzly Bears', 'Serra Angel')
      .build();
    g.act(0).cast(EYE.name, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    const view = g.view(0);
    if (view.pending === null) throw new Error('the seat does not see its decision');
    const action = await make().decide(view, view.pending, CTX);
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    expect(action).toEqual({ kind: 'choosePermanents', objects: [g.id('Serra Angel')] });
  });
});
