// The computer players choosing a secret number (CR 608.2d): 0 with a hand worth keeping, 1 with few cards, and the random player keeps to small numbers.
// SYNTHETIC: the spell is written as the engine's AST.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const SPELL: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Numbers',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Numbers',
      manaCost: ['1'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC spell.',
      abilities: [],
      spell: {
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'secretNumbers' },
            {
              kind: 'dealDamage',
              amount: { kind: 'highestSecretNumber' },
              to: { kind: 'eachPlayerByNumber', number: 'highest' },
            },
          ],
        },
      },
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

const asked = (hand: number) => {
  const g = scenario({ seats: 3 })
    .define(SPELL)
    .seat(0)
    .hand(SPELL.name, ...Array.from({ length: hand }, () => 'Plains'))
    .battlefield('Plains')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(SPELL.name, { pay: true });
  g.passAll();
  return g;
};

const agents: readonly (readonly [string, () => Agent])[] = [
  ['casual', () => new CasualAgent({ seed: 1 })],
  ['heuristic', () => new HeuristicAgent({ seed: 1 })],
  ['random', () => new RandomLegalAgent({ seed: 1 })],
];

describe('a secret number', () => {
  test.each(agents)('%s gives a legal answer', async (name, make) => {
    for (const hand of [1, 6]) {
      const g = asked(hand);
      const view = g.view(0);
      if (view.pending === null) throw new Error('the seat does not see its decision');
      const action = await make().decide(view, view.pending, CTX);
      expect(applyAction(g.state, 0, action).ok, JSON.stringify(action)).toBe(true);
      if (action.kind !== 'chooseX') throw new Error(action.kind);
      if (name === 'random') expect(action.value).toBeLessThanOrEqual(10);
      else expect(action.value).toBe(hand >= 4 ? 0 : 1);
    }
  });
});
