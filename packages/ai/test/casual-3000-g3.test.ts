// The computer players with "you may put it into your graveyard" (CR 608.2d): the card is SYNTHETIC; every answer must be one the engine accepts.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const PEEK: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Peek',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Peek',
      manaCost: ['B'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['B'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        "Look at the top card of your library. If it's a creature card, you may reveal it and put it into your hand. If you don't put the card into your hand, you may put it into your graveyard.",
      abilities: [],
      spell: {
        effect: {
          kind: 'lookAtTop',
          count: 1,
          take: { filter: { types: ['creature'] }, max: 1 },
          rest: 'mayGraveyard',
        },
      },
    },
  ],
  colorIdentity: ['B'],
  support: 'supported',
};

const game = (top: string) => {
  const g = scenario()
    .define(PEEK)
    .seat(0)
    .hand(PEEK.name)
    .battlefield('Swamp')
    .library(top, 'Swamp', 'Swamp')
    .seat(1)
    .library('Island')
    .build();
  g.act(0).cast(PEEK.name, { pay: true });
  g.passAll();
  return g;
};

async function answer(
  g: ScenarioGame,
  agent: CasualAgent | RandomLegalAgent | HeuristicAgent,
): Promise<void> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('no decision');
  const action = await agent.decide(view, view.pending, CTX);
  expect(applyAction(g.state, 0, action).ok).toBe(true);
  g.choose(0, action);
}

describe('the offer of the card looked at to the graveyard', () => {
  for (const [name, make] of [
    ['CasualAgent', () => new CasualAgent({ seed: 1 })],
    ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
    ['RandomLegalAgent', () => new RandomLegalAgent({ seed: 7 })],
  ] as const) {
    test(`${name} answers legally`, async () => {
      const g = game('Grizzly Bears');
      for (let i = 0; i < 2 && g.state.pending?.kind === 'chooseCards'; i += 1) {
        await answer(g, make());
      }
      expect(g.state.pending?.kind).toBe('priority');
      g.expect.invariants();
    });
  }
});

const GLANCE: CardDefinition = {
  ...PEEK,
  name: 'SYNTHETIC AI Glance',
  faces: [
    {
      ...(PEEK.faces[0] as CardDefinition['faces'][number]),
      name: 'SYNTHETIC AI Glance',
      oracleText: "Look at a card at random in target player's hand.",
      spell: {
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
        effect: { kind: 'handCards', player: { kind: 'target', id: 't1' }, atRandom: true },
      },
    },
  ],
};

describe('a card looked at at random in a hand', () => {
  for (const [name, make] of [
    ['CasualAgent', () => new CasualAgent({ seed: 1 })],
    ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
    ['RandomLegalAgent', () => new RandomLegalAgent({ seed: 7 })],
  ] as const) {
    test(`${name} answers the question with no choice`, async () => {
      const g = scenario()
        .define(GLANCE)
        .seat(0)
        .hand(GLANCE.name)
        .battlefield('Swamp')
        .library('Swamp', 'Swamp')
        .seat(1)
        .hand('Island', 'Mountain')
        .library('Island')
        .build();
      g.act(0).cast(GLANCE.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      expect(g.state.pending?.kind).toBe('chooseCards');
      await answer(g, make());
      expect(g.state.pending?.kind).toBe('priority');
      g.expect.invariants();
    });
  }
});
