// CasualAgent on the choices of the last cards of the top 2,000 (group 3): library search, graveyard, exile and bounce. SYNTHETIC cards; every answer is one the engine accepts.
import { type Action, applyAction, type CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const face = {
  supertypes: [],
  colors: ['B' as const],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  spell: null,
};

function sorcery(name: string, oracleText: string, effect: unknown): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: ['B'],
    support: 'supported',
    faces: [
      {
        ...face,
        name,
        manaCost: ['B'],
        types: ['sorcery'],
        subtypes: [],
        oracleText,
        abilities: [],
        spell: { effect: effect as never },
      },
    ],
  };
}

const creature = (name: string, subtype: string): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  colorIdentity: ['B'],
  support: 'supported',
  faces: [
    {
      ...face,
      colors: ['B'],
      power: 1,
      toughness: 1,
      name,
      manaCost: ['B'],
      types: ['creature'],
      subtypes: [subtype],
      oracleText: '',
      abilities: [],
    },
  ],
});

async function answer(g: ScenarioGame, seat: number): Promise<Action> {
  const view = g.view(seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  const action = await new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
  expect(applyAction(g.state, seat, action).ok).toBe(true);
  return action;
}

describe("a type to return from the graveyard (Patriarch's Bidding)", () => {
  const BIDDING = sorcery(
    'SYNTHETIC Bidding',
    'Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield.',
    { kind: 'chooseCreatureType', players: { kind: 'eachPlayer' } },
  );
  const elf = creature('SYNTHETIC Elf', 'Elf');
  const goblin = creature('SYNTHETIC Goblin', 'Goblin');

  test('CasualAgent names the type its own graveyard holds most of', async () => {
    const g = scenario()
      .define(BIDDING)
      .define(elf)
      .define(goblin)
      .seat(0)
      .graveyard(goblin.name, goblin.name, elf.name)
      .battlefield('Swamp', elf.name, elf.name)
      .hand(BIDDING.name, elf.name)
      .seat(1)
      .build();
    g.act(0).cast(BIDDING.name, { pay: true });
    g.passAll();
    expect(await answer(g, 0)).toEqual({ kind: 'chooseOption', option: 'Goblin' });
  });
});

describe('a tutor that two players get (Scheming Symmetry) or one does (Varragoth)', () => {
  const SYMMETRY = sorcery(
    'SYNTHETIC Symmetry',
    'Choose two target players. Each of them searches their library for a card, then shuffles and puts that card on top.',
    {
      kind: 'search',
      player: { kind: 'target', id: 't1' },
      filter: {},
      max: 1,
      destinations: [{ zone: 'library', count: 1 }],
      reveal: false,
      shuffle: true,
    },
  );
  const symmetry: CardDefinition = {
    ...SYMMETRY,
    faces: SYMMETRY.faces.map((f) => ({
      ...f,
      spell: {
        ...f.spell,
        effect: f.spell?.effect as never,
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' }, min: 2, max: 2 }],
      },
    })),
  };

  test('CasualAgent targets itself and one opponent', async () => {
    const g = scenario({ seats: 3 })
      .define(symmetry)
      .seat(0)
      .battlefield('Swamp')
      .library('Swamp', { count: 3 })
      .hand(symmetry.name)
      .seat(1)
      .seat(2)
      .build();
    g.act(0).cast(symmetry.name);
    const action = await answer(g, 0);
    expect(action.kind).toBe('chooseTargets');
    const seats =
      action.kind === 'chooseTargets'
        ? action.targets.map((t) => t.kind === 'player' && t.seat)
        : [];
    expect(seats).toEqual([0, 1]);
  });
});

describe("a search for each creature exiled (Winds of Abandon) and a face-down search of an opponent (Praetor's Grasp)", () => {
  const winds = sorcery(
    'SYNTHETIC Winds',
    'Exile all creatures you do not control. For each creature exiled this way, its controller searches their library for a basic land card.',
    {
      kind: 'sequence',
      effects: [
        {
          kind: 'exile',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
        },
        {
          kind: 'search',
          player: { kind: 'eachPlayer' },
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 1,
          perExiledCreature: true,
          destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
          reveal: false,
          shuffle: true,
        },
      ],
    },
  );
  const grasp = sorcery(
    'SYNTHETIC Grasp',
    'Search each card: exile one face down and you may play it.',
    {
      kind: 'sequence',
      effects: [
        {
          kind: 'search',
          player: { kind: 'eachOpponent' },
          filter: {},
          max: 1,
          byController: true,
          destinations: [{ zone: 'exile', unrevealed: true, count: 1 }],
          reveal: false,
          shuffle: true,
        },
        { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'whileExiled', lookAt: true },
      ],
    },
  );
  const elf = creature('SYNTHETIC Elf', 'Elf');

  test.each([1, 2, 3, 4, 5])(
    'random and casual answers are all accepted (seed %i)',
    async (seed) => {
      for (const card of [winds, grasp]) {
        const g = scenario({ seats: 3 })
          .define(card)
          .define(elf)
          .seat(0)
          .battlefield('Swamp')
          .hand(card.name)
          .seat(1)
          .battlefield(elf.name, elf.name)
          .library('Swamp', 'Forest', 'Island')
          .seat(2)
          .battlefield(elf.name)
          .library('Mountain', 'Forest')
          .build();
        g.act(0).cast(card.name, { pay: true });
        const random = new RandomLegalAgent({ seed });
        for (let i = 0; i < 20 && g.state.pending !== null; i++) {
          const seat = g.state.pending.seat;
          if (g.state.pending.kind !== 'priority') {
            const view = g.view(seat);
            if (view.pending === null) throw new Error('the seat does not see its decision');
            const action = await random.decide(view, view.pending, CTX);
            expect(applyAction(g.state, seat, action).ok).toBe(true);
            await answer(g, seat);
            g.act(seat).choose(action);
          } else if (g.state.stack.length > 0) g.act(seat).pass();
          else break;
        }
        expect(g.state.stack).toEqual([]);
        g.expect.invariants();
      }
    },
  );
});
