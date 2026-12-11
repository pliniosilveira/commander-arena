// The AI's answers to "exile up to one card of each card type from your graveyard" (Grime Gorger, CR 205.2a, 608.2d): the decision carries the card types of each card offered, and the
// engine's own validation is the judge of every answer. The spell is SYNTHETIC; the other cards are real fixtures.
import {
  applyAction,
  type CardDefinition,
  type ChooseCardsDecision,
  type ObjectId,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const SPELL: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Gorge',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Gorge',
      manaCost: ['1'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'Exile up to one card of each card type from your graveyard.',
      abilities: [],
      spell: {
        effect: {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'graveyard', controller: 'you' },
            anyNumber: true,
            optional: true,
            onePerCardType: true,
          },
          to: 'exile',
        },
      },
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

function resolving(yard: readonly string[]): ScenarioGame {
  let b = scenario().define(SPELL).seat(0).hand(SPELL.name).battlefield('Swamp');
  for (const name of yard) b = b.graveyard(name);
  const g = b
    .library('Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .library('Swamp')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
  g.act(0).cast(SPELL.name, { pay: true });
  g.passAll();
  return g;
}

function decisionOf(g: ScenarioGame): ChooseCardsDecision {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
  return d;
}

const YARD = ['Grizzly Bears', 'Llanowar Elves', 'Island', 'Island', 'Lightning Bolt'];

describe('RandomLegalAgent', () => {
  test('60 seeds: every answer is accepted by the engine', async () => {
    const g = resolving(YARD);
    const d = decisionOf(g);
    const view = g.view(0);
    for (let seed = 1; seed <= 60; seed += 1) {
      const agent = new RandomLegalAgent({ seed });
      const action = await agent.decide(view, d, CTX);
      expect(action.kind, `seed ${seed}`).toBe('chooseCards');
      expect(applyAction(g.state, 0, action).ok, `seed ${seed}`).toBe(true);
      expect(agent.fallbacks, `seed ${seed}`).toHaveLength(0);
    }
  });
});

describe.each([
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
])('%s', (_name, make) => {
  test('returns at most one card of each card type, and legal', async () => {
    const g = resolving(YARD);
    const agent = make();
    const d = decisionOf(g);
    const action = await agent.decide(g.view(0), d, CTX);
    expect(action.kind).toBe('chooseCards');
    if (action.kind !== 'chooseCards') return;
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    const types = action.objects.flatMap((id: ObjectId) => d.onePerCardType?.[id] ?? []);
    expect(new Set(types).size).toBe(types.length);
    // Not nothing: a creature, a land and an instant card are there to exile.
    expect(action.objects.length).toBeGreaterThanOrEqual(3);
    expect(agent.fallbacks).toHaveLength(0);
  });
});
