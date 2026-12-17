// A spell that costs less for some targets, paid for only with the discount (CR 601.2c, 601.2h): the agents choose targets by value, and the engine refuses a choice that cannot be
// paid for. Their answer has to hold a target that gives the discount, and keep the best of the others. The card is SYNTHETIC.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { affordableAnswer } from '../src/affordable-targets';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const HUNT: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Bear Hunt',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Bear Hunt',
      manaCost: ['2', 'G'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        'This spell costs {2} less to cast if it targets a Bear. Destroy up to two target creatures your opponents control.',
      abilities: [
        {
          kind: 'static',
          static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
          condition: {
            kind: 'spellTargets',
            filter: { zone: 'battlefield', types: ['creature'], subtypes: ['Bear'] },
          },
        },
      ],
      spell: {
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
            },
            min: 0,
            max: 2,
          },
        ],
        effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
      },
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

const table = (forests: number) => {
  const g = scenario()
    .define(HUNT)
    .seat(0)
    .hand(HUNT.name)
    .battlefield(...Array.from({ length: forests }, () => 'Forest'))
    .library('Forest', { count: 4 })
    .seat(1)
    .battlefield('Grizzly Bears', 'Serra Angel', 'Giant Spider')
    .library('Forest', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(HUNT.name);
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
  return { g, d };
};

const AGENTS = [
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
  ['RandomLegalAgent', () => new RandomLegalAgent({ seed: 1 })],
] as const;

describe.each(AGENTS)('%s', (_name, make) => {
  test('with the mana for the discounted cost only, its targets can be paid for', async () => {
    const { g, d } = table(1);
    const action = await make().decide(g.view(0), d, CTX);
    const aimed = applyAction(g.state, 0, action);
    if (!aimed.ok) throw new Error(aimed.error);
    expect(action.kind).toBe('chooseTargets');
    expect(applyAction(aimed.state, 0, { kind: 'payAuto' }).ok).toBe(true);
  });
});

describe('the answer is changed as little as it takes', () => {
  const picks = (g: ReturnType<typeof table>['g'], ...names: string[]) => ({
    kind: 'chooseTargets' as const,
    targets: names.map((name) => ({ kind: 'object' as const, id: g.id(name), specId: 't1' })),
  });

  test('one of the two targets makes room for the Bear', () => {
    const { g, d } = table(1);
    const answer = affordableAnswer(d, picks(g, 'Serra Angel', 'Giant Spider'));
    if (answer.kind !== 'chooseTargets') throw new Error(answer.kind);
    const ids = answer.targets.map((t) => (t.kind === 'object' ? t.id : ''));
    expect(ids).toHaveLength(2);
    expect(ids).toContain(g.id('Grizzly Bears'));
  });

  test('an answer that can be paid for is left alone', () => {
    const { g, d } = table(1);
    const bears = picks(g, 'Grizzly Bears');
    expect(affordableAnswer(d, bears)).toBe(bears);
    const rich = table(3);
    const others = picks(rich.g, 'Serra Angel', 'Giant Spider');
    expect(affordableAnswer(rich.d, others)).toBe(others);
  });
});

describe.each(AGENTS)(
  '%s, with a spell that can be cast now only with a commander among its targets',
  (_name, make) => {
    test('one of its targets is the commander', async () => {
      const AMBUSH: CardDefinition = {
        ...HUNT,
        name: 'SYNTHETIC Bear Ambush',
        faces: HUNT.faces.map((face) => ({
          ...face,
          name: 'SYNTHETIC Bear Ambush',
          abilities: [
            {
              kind: 'static',
              static: { kind: 'castAsThoughFlash', spells: { kind: 'this' } },
              condition: { kind: 'spellTargets', filter: { commander: true } },
            },
          ],
        })),
      };
      const g = scenario()
        .define(AMBUSH)
        .seat(0)
        .hand(AMBUSH.name)
        .battlefield('Forest', 'Forest', 'Forest')
        .library('Forest', { count: 4 })
        .seat(1)
        .battlefield('Isamaru, Hound of Konda', { commander: true })
        .battlefield('Serra Angel', 'Giant Spider')
        .library('Forest', { count: 4 })
        .at('precombatMain', { active: 1, priority: 0 })
        .build();
      g.act(0).cast(AMBUSH.name);
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
      const action = await make().decide(g.view(0), d, CTX);
      if (action.kind !== 'chooseTargets') throw new Error(action.kind);
      const ids = action.targets.map((t) => (t.kind === 'object' ? t.id : ''));
      expect(ids).toContain(g.id('Isamaru, Hound of Konda'));
      expect(applyAction(g.state, 0, action).ok).toBe(true);
    });
  },
);
