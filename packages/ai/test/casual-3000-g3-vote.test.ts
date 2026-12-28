// The permanent to gain control of after a vote (Expropriate's shape): SYNTHETIC cards; every answer must be one the engine accepts.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const face = (name: string, rest: object) => ({
  name,
  manaCost: ['B'],
  supertypes: [],
  subtypes: [],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
  spell: null,
  ...rest,
});

const card = (name: string, rest: object): CardDefinition =>
  ({
    oracleId: null,
    name,
    layout: 'normal',
    faces: [face(name, rest)],
    colorIdentity: [],
    support: 'supported',
  }) as unknown as CardDefinition;

const VOTE = card('SYNTHETIC AI Vote', {
  types: ['sorcery'],
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'vote', options: ['time', 'money'], startingWith: 'you' },
        {
          kind: 'chooseObjects',
          id: 'taken',
          filter: { zone: 'battlefield' },
          count: 1,
          exactly: true,
          perVote: 'money',
          ownedByVoter: true,
        },
        { kind: 'gainControl', objects: { kind: 'chosen', id: 'taken' }, duration: 'permanent' },
      ],
    },
  },
});
const beast = (name: string, n: number) =>
  card(name, { types: ['creature'], power: n, toughness: n });
const SMALL = beast('SYNTHETIC AI Small', 1);
const BIG = beast('SYNTHETIC AI Big', 6);

async function play(make: () => CasualAgent | HeuristicAgent | RandomLegalAgent) {
  const g: ScenarioGame = scenario()
    .define(VOTE)
    .define(SMALL)
    .define(BIG)
    .seat(0)
    .hand(VOTE.name)
    .battlefield('Swamp')
    .library('Swamp', 'Swamp')
    .seat(1)
    .battlefield(SMALL.name, BIG.name)
    .library('Island')
    .build();
  g.act(0).cast(VOTE.name, { pay: true });
  g.passAll();
  g.act(0).chooseOption('money');
  g.act(1).chooseOption('money');
  // Seat 0's own money vote is asked first (its own permanent), then seat 1's.
  for (let i = 0; i < 2; i += 1) {
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'choosePermanent', seat: 0, gainsControl: true });
    const view = g.view(0);
    if (view.pending === null) throw new Error('no decision');
    const action = await make().decide(view, view.pending, CTX);
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    g.choose(0, action);
  }
  return g;
}

describe('a permanent to gain control of after a vote', () => {
  for (const [name, make] of [
    ['CasualAgent', () => new CasualAgent({ seed: 1 })],
    ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
  ] as const) {
    test(`${name} takes the most valuable`, async () => {
      const g = await play(make);
      const big = g.view(0).battlefield.find((o) => o.name === BIG.name);
      expect(big?.controller).toBe(0);
      g.expect.invariants();
    });
  }
  test('RandomLegalAgent answers legally', async () => {
    const g = await play(() => new RandomLegalAgent({ seed: 7 }));
    g.expect.invariants();
  });
});
