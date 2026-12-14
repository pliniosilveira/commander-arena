// The AI and a Saga that gives itself abilities for good (Urza's Saga shape, CR 611.2a, 613.1f): after chapter I the Saga has a mana ability and after chapter II an activated ability that
// makes a token, both listed by the engine like a printed ability; chapter III's "artifact card with mana cost {0} or {1}" is a `chooseCards` decision of purpose `search`. The Saga is
// SYNTHETIC (written as the engine's AST, like the real card the cards package imports); the cards searched for are real engine fixtures (Sol Ring, mana cost {1}). The engine's own
// validation judges every answer.
import { applyAction, type CardDefinition, getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  type Agent,
  CasualAgent,
  GreedyAgent,
  HeuristicAgent,
  RandomLegalAgent,
} from '../src/index';
import { CTX } from './helpers';

const SAGA = 'SYNTHETIC AI Forge Saga';
const THIS = { kind: 'this' } as const;
const ARTIFACTS = { types: ['artifact'], controller: 'you' } as const;

const forgeSaga: CardDefinition = {
  oracleId: null,
  name: SAGA,
  layout: 'saga',
  faces: [
    {
      name: SAGA,
      manaCost: null,
      supertypes: [],
      types: ['enchantment', 'land'],
      subtypes: ['Saga'],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'I — gains a mana ability. II — gains an activated ability. III — search.',
      finalChapter: 3,
      spell: null,
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'chapter', from: 1, to: 1 },
          effect: {
            kind: 'grantAbility',
            objects: THIS,
            duration: 'permanent',
            abilities: [
              { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } },
            ],
          },
        },
        {
          kind: 'triggered',
          trigger: { kind: 'chapter', from: 2, to: 2 },
          effect: {
            kind: 'grantAbility',
            objects: THIS,
            duration: 'permanent',
            abilities: [
              {
                kind: 'activated',
                cost: [{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }],
                effect: {
                  kind: 'createToken',
                  count: 1,
                  token: {
                    kind: 'custom',
                    definition: {
                      name: 'Construct',
                      manaCost: null,
                      supertypes: [],
                      types: ['artifact', 'creature'],
                      subtypes: ['Construct'],
                      colors: [],
                      power: 0,
                      toughness: 0,
                      loyalty: null,
                      defense: null,
                      oracleText: 'This creature gets +1/+1 for each artifact you control.',
                      abilities: [
                        {
                          kind: 'static',
                          static: {
                            kind: 'modifyPt',
                            subject: THIS,
                            power: { kind: 'countOf', filter: ARTIFACTS },
                            toughness: { kind: 'countOf', filter: ARTIFACTS },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            ],
          },
        },
        {
          kind: 'triggered',
          trigger: { kind: 'chapter', from: 3, to: 3 },
          effect: {
            kind: 'search',
            player: { kind: 'you' },
            filter: { types: ['artifact'], manaCostOneOf: [['0'], ['1']] },
            max: 1,
            destinations: [{ zone: 'battlefield', count: 1 }],
            reveal: false,
            shuffle: true,
          },
        },
      ],
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

const agents: readonly (readonly [string, () => Agent])[] = [
  ['casual', () => new CasualAgent({ seed: 1 })],
  ['greedy', () => new GreedyAgent({ seed: 1 })],
  ['heuristic', () => new HeuristicAgent({ seed: 1 })],
  ['random', () => new RandomLegalAgent({ seed: 1 })],
];

async function answerOf(g: ScenarioGame, make: () => Agent, seat = 0) {
  const view = g.view(seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  const action = await make().decide(view, view.pending, CTX);
  expect(applyAction(g.state, seat, action).ok, JSON.stringify(action)).toBe(true);
  return action;
}

const resolveTop = (g: ScenarioGame) => {
  g.pass();
  g.pass();
};

describe('chapter III: the search for an artifact card with mana cost {0} or {1}', () => {
  const searching = () => {
    const g = scenario()
      .define(forgeSaga)
      .seat(0)
      .battlefield(SAGA, { counters: { lore: 2 } })
      // Sol Ring ({1}) matches; Grizzly Bears (a creature) and Plains do not.
      .library('Plains', 'Grizzly Bears', 'Sol Ring', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .build();
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    g.expect.pending('chooseCards', 0);
    return g;
  };

  test.each(agents)('the %s agent answers with a card the engine accepts', async (_name, make) => {
    const g = searching();
    const action = await answerOf(g, make);
    expect(action).toMatchObject({ kind: 'chooseCards' });
    g.act(0).choose(action);
    g.expect.invariants();
  });

  test.each(agents.filter(([name]) => name !== 'random'))(
    'the %s agent finds the one artifact that matches (a search may find nothing, CR 701.23b)',
    async (_name, make) => {
      const g = searching();
      g.act(0).choose(await answerOf(g, make));
      g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    },
  );
});

describe('the abilities the Saga gave itself are offered and answered like printed ones', () => {
  /** Chapters I and II have resolved, with two Plains to pay chapter II's activated ability. */
  const grown = () => {
    const g = scenario()
      .define(forgeSaga)
      .seat(0)
      .hand(SAGA)
      .battlefield('Plains', 'Plains')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain')
      .build();
    g.act(0).playLand(SAGA);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    return g;
  };

  test.each(agents)('the %s agent answers with a legal action', async (_name, make) => {
    const g = grown();
    const id = g.id(SAGA);
    const mine = getLegalActions(g.state, 0).filter(
      (a) =>
        (a.kind === 'activateAbility' && a.source === id) ||
        (a.kind === 'activate' && a.object === id),
    );
    // The mana ability (`activateAbility`) and the activated ability (`activate`) are both listed for the Saga.
    expect(mine.map((a) => a.kind).sort()).toEqual(['activate', 'activateAbility']);
    const action = await answerOf(g, make);
    expect(action).toBeDefined();
    g.expect.invariants();
  });
});
