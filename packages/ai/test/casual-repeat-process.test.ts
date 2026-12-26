// The computer players' answer to "You may repeat this process" asked of the controller of their own spell (CR 608.2c, 608.2d): another card for life while it is safe.
// SYNTHETIC: the spell is written as the engine's AST.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const SPELL: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Card For Life',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Card For Life',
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
          kind: 'repeatable',
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'loseLife', player: { kind: 'you' }, amount: 1 },
              { kind: 'playersMay', players: { kind: 'you' }, effect: { kind: 'repeatProcess' } },
            ],
          },
        },
      },
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

const asked = (life: number) => {
  const g = scenario({ seats: 3 })
    .define(SPELL)
    .seat(0)
    .hand(SPELL.name)
    .life(life)
    .battlefield('Plains')
    .library('Plains', 'Plains')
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

async function answerOf(life: number, make: () => Agent) {
  const g = asked(life);
  const view = g.view(0);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  expect(view.pending.kind).toBe('confirmOptional');
  const action = await make().decide(view, view.pending, CTX);
  // Whatever the agent answers, the engine accepts it.
  expect(applyAction(g.state, 0, action).ok, JSON.stringify(action)).toBe(true);
  return action.kind;
}

describe('repeating the process of one’s own spell', () => {
  test.each(agents.slice(0, 2))(
    '%s takes another while life is safe, else stops',
    async (_n, a) => {
      expect(await answerOf(40, a)).toBe('acceptOptional');
      expect(await answerOf(12, a)).toBe('declineOptional');
    },
  );

  test('the random player gives a legal answer', async () => {
    expect(['acceptOptional', 'declineOptional']).toContain(
      await answerOf(40, agents[2]?.[1] ?? (() => new CasualAgent({ seed: 1 }))),
    );
  });
});
