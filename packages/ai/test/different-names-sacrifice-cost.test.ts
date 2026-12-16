// "Sacrifice three artifact tokens with different names" (Transmutation Font, CR 201.2, 701.21a, 118.3, 602.2b): the cost is a `choosePermanent` of purpose 'sacrifice' that carries each
// candidate's name (`distinctNames`). Every agent must answer with three tokens of three different names, so the engine never refuses the answer. SYNTHETIC cards, defined here.
import type { Action, CardDefinition } from '@commander-arena/engine';
import { applyAction } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const FONT = 'SYNTHETIC Name Font';
const FOOD_MAKER = 'SYNTHETIC Food Maker';
const CLUE_MAKER = 'SYNTHETIC Clue Maker';
const TREASURE_MAKER = 'SYNTHETIC Treasure Maker';

const artifact = (
  name: string,
  abilities: CardDefinition['faces'][number]['abilities'],
): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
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
      abilities,
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
});

const maker = (name: string, preset: 'Food' | 'Clue' | 'Treasure'): CardDefinition =>
  artifact(name, [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      effect: { kind: 'createToken', token: { kind: 'preset', preset }, count: 1 },
    },
  ]);

const DEFINITIONS = [
  artifact(FONT, [
    {
      kind: 'activated',
      cost: [
        {
          kind: 'sacrifice',
          what: { token: true, types: ['artifact'] },
          count: 3,
          differentNames: true,
        },
      ],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ]),
  maker(FOOD_MAKER, 'Food'),
  maker(CLUE_MAKER, 'Clue'),
  maker(TREASURE_MAKER, 'Treasure'),
];

/** A game where seat 0 has the Font and tokens: `foods` Food tokens, then one Clue and one Treasure. */
function game(foods: number): ScenarioGame {
  let b = scenario().seat(0).library('Plains', 'Plains', 'Plains');
  for (const definition of DEFINITIONS) b = b.define(definition);
  const g = b.battlefield(FONT, FOOD_MAKER, CLUE_MAKER, TREASURE_MAKER).seat(1).build();
  for (let i = 0; i < foods; i += 1) {
    g.act(0).activate(FOOD_MAKER, { pay: true });
    g.passAll();
  }
  g.act(0).activate(CLUE_MAKER, { pay: true });
  g.passAll();
  g.act(0).activate(TREASURE_MAKER, { pay: true });
  g.passAll();
  return g;
}

const AGENTS = [
  ['RandomLegalAgent', (seed: number) => new RandomLegalAgent({ seed })],
  ['CasualAgent', (seed: number) => new CasualAgent({ seed })],
  ['GreedyAgent', (seed: number) => new GreedyAgent({ seed })],
  ['HeuristicAgent', (seed: number) => new HeuristicAgent({ seed })],
] as const;

describe('a cost that sacrifices three artifact tokens with different names', () => {
  test.each(AGENTS)(
    '%s answers with three names, never the two Food tokens together',
    async (_name, make) => {
      for (let seed = 1; seed <= 12; seed += 1) {
        // Three Food tokens, a Clue and a Treasure: five tokens, three names.
        const g = game(3);
        g.act(0).activate(FONT);
        g.expect.pending('choosePermanent', 0);
        const view = g.view(0);
        if (view.pending === null) throw new Error('the seat does not see its decision');
        const d = view.pending;
        if (d.kind !== 'choosePermanent') throw new Error('expected choosePermanent');
        const agent = make(seed);
        const action: Action = await agent.decide(view, d, CTX);
        if (action.kind !== 'choosePermanents') throw new Error('expected choosePermanents');
        expect(action.objects).toHaveLength(3);
        expect(new Set(action.objects.map((id) => d.distinctNames?.[id])).size).toBe(3);
        const result = applyAction(g.state, 0, action);
        expect(result.ok, `${_name} #${seed}`).toBe(true);
        expect(agent.fallbacks, `${_name} #${seed}`).toHaveLength(0);
      }
    },
  );
});
