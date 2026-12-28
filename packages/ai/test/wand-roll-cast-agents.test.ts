// The computer players and an activated ability that rolls a d20, exiles from each opponent's library until an instant or sorcery card and offers to cast up to as many of those as the
// row of the result says, without paying (CR 706.3a, 608.2g), on real engine states built with the scenario DSL at three and four seats. Cards are SYNTHETIC.
import {
  applyAction,
  type CardDefinition,
  type Effect,
  type ObjectFilter,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';

const SPELLS: ObjectFilter = { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] };
const offer = (max?: number): Effect => ({
  kind: 'castFree',
  objects: { kind: 'moved' },
  filter: SPELLS,
  ...(max === undefined ? {} : { max }),
});
const ROD: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Rod',
  layout: 'normal',
  colorIdentity: [],
  support: 'supported',
  faces: [
    {
      name: 'SYNTHETIC Rod',
      manaCost: ['3'],
      supertypes: [],
      types: ['artifact'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'test',
      spell: null,
      abilities: [
        {
          kind: 'activated',
          cost: [{ kind: 'mana', symbols: ['4'] }, { kind: 'tap' }],
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'rollDie', sides: 20 },
              {
                kind: 'exileUntilFound',
                players: { kind: 'eachOpponent' },
                filter: SPELLS,
                shuffleRest: true,
              },
              {
                kind: 'conditional',
                condition: { kind: 'dieResult', compare: { cmp: 'atMost', value: 9 } },
                effect: offer(),
              },
              {
                kind: 'conditional',
                condition: { kind: 'dieResult', compare: { cmp: 'atLeast', value: 10 } },
                effect: offer(3),
              },
            ],
          },
        },
      ],
    },
  ],
};

const AGENTS = [
  ['random', (seed: number) => new RandomLegalAgent({ seed })],
  ['casual', (seed: number) => new CasualAgent({ seed })],
  ['heuristic', (seed: number) => new HeuristicAgent({ seed })],
] as const;
const CTX = { budgetMs: 1000, now: () => 0 };

const table = (seats: 3 | 4, seed: number): ScenarioGame => {
  let b = scenario({ seats })
    .seed(seed)
    .define(ROD)
    .seat(0)
    .library('Forest', 'Forest')
    .battlefield(ROD.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  for (const seat of seats === 3 ? [1, 2] : [1, 2, 3]) {
    b = b
      .seat(seat as 1)
      .library('Forest', 'Divination', 'Forest')
      .battlefield('Grizzly Bears');
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe.each(AGENTS)('the %s agent', (_name, make) => {
  test.each([3, 4] as const)('%i seats: every answer it gives is accepted', async (seats) => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const g = table(seats, seed);
      g.act(0).activate(ROD.name, { pay: true });
      g.passAll();
      const agent = make(seed);
      for (let i = 0; i < 40; i += 1) {
        const pending = g.state.pending;
        if (pending === null || (pending.kind === 'priority' && g.state.stack.length === 0)) break;
        if (pending.kind === 'priority') {
          g.passAll();
          continue;
        }
        const view = g.view(pending.seat);
        const action = await agent.decide(view, view.pending as never, CTX);
        expect(applyAction(g.state, pending.seat, action).ok, JSON.stringify(action)).toBe(true);
        g.choose(pending.seat, action);
      }
      expect(g.state.resolution).toBeNull();
    }
  });
});

test('the casual and heuristic agents cast a card drawer they were offered', async () => {
  for (const agent of [new CasualAgent({ seed: 1 }), new HeuristicAgent({ seed: 1 })]) {
    const g = table(3, 1);
    g.act(0).activate(ROD.name, { pay: true });
    g.passAll();
    const view = g.view(0);
    const action = await agent.decide(view, view.pending as never, CTX);
    expect(action).toMatchObject({ kind: 'chooseCards' });
    expect((action as { objects?: readonly unknown[] }).objects).toHaveLength(1);
  }
});
