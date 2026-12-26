// The agents and "Harness ~" (CR 701.64a): the Casual agent harnesses when its graveyard holds a better creature than the one it gives up, and gives up the cheap one; nobody harnesses a
// harnessed permanent again for nothing; every agent's action is one the engine accepts. The Stone is SYNTHETIC; the creatures are real fixtures.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { doesNothing } from '../src/heuristic-activations';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { ctxFor } from './heuristic-helpers';

const STONE = 'SYNTHETIC Harness Stone';
const stone: CardDefinition = {
  oracleId: null,
  name: STONE,
  layout: 'normal',
  colorIdentity: [],
  support: 'supported',
  faces: [
    {
      name: STONE,
      manaCost: ['1'],
      types: ['artifact'],
      supertypes: [],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: '',
      spell: null,
      abilities: [
        {
          kind: 'activated',
          cost: [
            { kind: 'tap' },
            { kind: 'exilePermanent', filter: { types: ['creature'], controller: 'you' } },
          ],
          effect: { kind: 'harness' },
        },
      ],
    },
  ],
};

function game(graveyard: readonly string[]) {
  let s = scenario({ seats: 3 })
    .define(stone)
    .seat(0)
    .battlefield(STONE, 'Serra Angel', 'Grizzly Bears')
    .library('Island', { count: 4 });
  for (const name of graveyard) s = s.graveyard(name);
  return s
    .seat(1)
    .library('Island', { count: 4 })
    .seat(2)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
}

describe('harness', () => {
  test('casual harnesses with its cheapest creature when a better one is in the graveyard', async () => {
    const g = game(['Serra Angel']);
    const agent = new CasualAgent({ seed: 1 });
    for (let i = 0; i < 6 && g.state.pending !== null; i += 1) {
      const d = g.state.pending;
      const action = await agent.decide(g.view(d.seat), d, ctxFor(g));
      const applied = applyAction(g.state, d.seat, action);
      expect(applied.ok).toBe(true);
      g.choose(d.seat, action);
      if (g.find({ name: STONE })[0]?.harnessed === true) break;
    }
    expect(g.find({ name: STONE })[0]?.harnessed).toBe(true);
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
  });

  test('casual leaves it alone with nothing worth getting back', async () => {
    const g = game([]);
    const d = g.state.pending;
    if (d === null) throw new Error('no decision');
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), d, ctxFor(g));
    expect(action.kind).not.toBe('activate');
  });

  test.each([
    ['heuristic', () => new HeuristicAgent({ seed: 1 })],
    ['random', () => new RandomLegalAgent({ seed: 1 })],
  ] as const)('%s answers a legal action', async (_name, make) => {
    const g = game(['Serra Angel']);
    const d = g.state.pending;
    if (d === null) throw new Error('no decision');
    const action = await make().decide(g.view(0), d, ctxFor(g));
    expect(applyAction(g.state, 0, action).ok).toBe(true);
  });

  test('a harnessed permanent has nothing left to harness', () => {
    const g = game(['Serra Angel']);
    g.act(0).activate(STONE);
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'priority'; i += 1) {
      const d = g.state.pending;
      if (d === null) break;
      g.act(d.seat).choose({ kind: 'choosePermanents', objects: [g.id('Grizzly Bears')] });
    }
    g.passAll();
    const view = g.view(0);
    const action = { kind: 'activate' as const, object: g.id(STONE), abilityIndex: 0 };
    expect(doesNothing(view, action)).toBe(true);
  });
});
