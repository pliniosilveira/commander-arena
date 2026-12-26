// The computer players and two new things of the top 1,500, group 6 (Valgavoth): a ward paid by sacrificing three permanents, and a spell of a linked exile cast by paying life. The
// cards are SYNTHETIC. Every answer is one the engine accepts.
import {
  applyAction,
  type CardDefinition,
  FIXTURE_CARDS,
  SYNTHETIC_CARDS,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';

const found = [...Object.values(SYNTHETIC_CARDS), ...Object.values(FIXTURE_CARDS)].find(
  (c) => c.name === 'SYNTHETIC Warded Guard',
);
if (found === undefined) throw new Error('no fixture');
const face = found.faces[0];
if (face === undefined) throw new Error('no face');
const name = 'SYNTHETIC Eater';
const eater: CardDefinition = {
  ...found,
  name,
  oracleId: 'synthetic-eater',
  faces: [
    {
      ...face,
      name,
      abilities: [
        {
          kind: 'keyword',
          keyword: {
            kind: 'ward',
            cost: [{ kind: 'sacrifice', what: { types: ['creature'] }, count: 3 }],
          },
        },
        { kind: 'replacement', replacement: { kind: 'exileLinkedInsteadOfOpponentGraveyard' } },
        {
          kind: 'static',
          static: { kind: 'playFromLinkedExile', lifeForMana: true },
          condition: { kind: 'yourTurn' },
        },
      ],
    },
  ],
};

const agents = (seed: number) => [
  new RandomLegalAgent({ seed }),
  new CasualAgent({ seed }),
  new HeuristicAgent({ seed }),
];

describe('a ward of three sacrifices', () => {
  function asked() {
    const g = scenario({ seats: 3 })
      .define(eater)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain', ...Array.from({ length: 4 }, () => 'SYNTHETIC Warded Guard'))
      .seat(1)
      .battlefield(name)
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [name], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    return g;
  }

  test('every agent answers the question and the choice legally', async () => {
    for (const agent of agents(3)) {
      const g = asked();
      const first = await answer(g, agent);
      expectLegal(g, first);
      g.act(0).accept();
      g.expect.pending('choosePermanent', 0);
      const choice = await answer(g, agent);
      expect(choice.kind).toBe('choosePermanents');
      const applied = applyAction(g.state, 0, choice);
      expect(applied.ok).toBe(true);
    }
  });
});

describe('a spell of the linked exile paid with life', () => {
  test('every agent answers the priority with the cast offered legally', async () => {
    const g = scenario({ seats: 3 })
      .define(eater)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield(name, 'Mountain')
      .library('Mountain', 'Mountain')
      .seat(1)
      .battlefield('Isamaru, Hound of Konda')
      .build();
    g.act(0).cast('Lightning Bolt', { targets: ['Isamaru, Hound of Konda'], pay: true });
    g.passAll();
    const offered = g
      .legalActions(0)
      .filter((a) => a.kind === 'castSpell' && a.alternative === 'lifeForMana');
    expect(offered).toHaveLength(1);
    for (const agent of agents(5)) expectLegal(g, await answer(g, agent));
  });
});
