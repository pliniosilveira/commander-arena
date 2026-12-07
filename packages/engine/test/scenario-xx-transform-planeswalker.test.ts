// Transforming double-faced cards whose back face is a planeswalker (CR 712.2, 701.27, 306.5b).
// A permanent that transforms into a planeswalker from a non-planeswalker face gets loyalty counters equal to
// the printed loyalty of the new face, and the ones it has go away when it turns back into a non-planeswalker.
// A planeswalker that turns into another planeswalker is the same permanent, so it keeps the loyalty it has
// (CR 712.18). A card put onto the battlefield transformed (CR 712.14a) enters as the planeswalker with its
// printed loyalty (CR 306.5b). The loyalty abilities are those of the face that is up, and the once-a-turn limit
// follows the permanent (CR 606.3). Only the front face is cast or played (CR 712.11). The CR rule text was not
// available when this was written, so the numbers are unchecked. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import {
  type Ability,
  type CardDefinition,
  type CardFace,
  checkInvariants,
  getLegalActions,
} from '../src/index';
import { scenario } from '../src/testing/index';
import { viewOf } from './layout-helpers';

const YOU = { kind: 'you' } as const;
const THIS = { kind: 'this' } as const;

const gain = (amount: number) => ({ kind: 'gainLife', player: YOU, amount }) as const;
const pw = (change: number, amount: number): Ability => ({
  kind: 'activated',
  cost: [{ kind: 'loyalty', change }],
  effect: gain(amount),
});
const transformAbility = (change: number): Ability => ({
  kind: 'activated',
  cost: [{ kind: 'loyalty', change }],
  effect: { kind: 'transform', objects: THIS },
});

const face = (input: Partial<CardFace> & Pick<CardFace, 'name' | 'types'>): CardFace => ({
  manaCost: null,
  supertypes: [],
  subtypes: [],
  colors: ['G'],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
  spell: null,
  ...input,
});

const dfc = (name: string, faces: readonly [CardFace, CardFace]): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'transform',
  faces,
  colorIdentity: ['G'],
  support: 'supported',
});

// Creature front, planeswalker back (Jace, Vryn's Prodigy shape). {1}: transform; the walker has +1 gain 1, -2 gain 3.
const CUB = dfc('SYNTHETIC Walker Cub // Walker Moon', [
  face({
    name: 'Walker Cub',
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Wolf'],
    power: 2,
    toughness: 2,
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }],
        effect: { kind: 'transform', objects: THIS },
      },
    ],
  }),
  face({
    name: 'Walker Moon',
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: ['Dack'],
    loyalty: 4,
    abilities: [pw(1, 1), pw(-2, 3), transformAbility(-1)],
  }),
]);

// Planeswalker both sides (Garruk Relentless shape): front loyalty 3, back loyalty 5.
const TWIN = dfc('SYNTHETIC Twin Front // Twin Back', [
  face({
    name: 'Twin Front',
    manaCost: ['2', 'G'],
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: ['Dack'],
    loyalty: 3,
    abilities: [transformAbility(0), pw(1, 1)],
  }),
  face({
    name: 'Twin Back',
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: ['Dack'],
    loyalty: 5,
    abilities: [pw(1, 2), transformAbility(-1)],
  }),
]);

// Creature front: "{1}: Exile this creature, then return it to the battlefield transformed." Back: a walker with loyalty 3.
const FLIP = dfc('SYNTHETIC Flip Squire // Flip Walker', [
  face({
    name: 'Flip Squire',
    manaCost: ['G'],
    types: ['creature'],
    subtypes: ['Human'],
    power: 1,
    toughness: 1,
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: THIS },
            {
              kind: 'moveToZone',
              objects: { kind: 'thisCard' },
              to: 'battlefield',
              controller: 'you',
              transformed: true,
            },
          ],
        },
      },
    ],
  }),
  face({
    name: 'Flip Walker',
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: ['Dack'],
    loyalty: 3,
    abilities: [pw(1, 1), pw(-3, 6)],
  }),
]);

describe('a permanent that transforms into a planeswalker', () => {
  const board = () =>
    scenario()
      .define(CUB)
      .seat(0)
      .battlefield(CUB.name, { label: 'cub' })
      .battlefield('Forest', 'Forest')
      .seat(1)
      .build();

  test('gets loyalty counters equal to the printed loyalty of the new face', () => {
    const g = board();
    g.expect.counters('cub', {});
    g.act(0).activate('cub', { pay: true });
    g.passAll();
    expect(viewOf(g, 'cub').name).toBe('Walker Moon');
    expect(viewOf(g, 'cub').types).toContain('planeswalker');
    g.expect.counters('cub', { loyalty: 4 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('loses the loyalty counters when it turns back into a creature', () => {
    const g = board();
    g.act(0).activate('cub', { pay: true });
    g.passAll();
    g.act(0).activate('cub', { ability: 2 });
    g.passAll();
    expect(viewOf(g, 'cub').name).toBe('Walker Cub');
    g.expect.counters('cub', {});
    g.expect.pt('cub', 2, 2);
  });

  test('uses the loyalty abilities of the face that is up, once a turn for the permanent', () => {
    const g = board();
    g.act(0).activate('cub', { pay: true });
    g.passAll();
    g.act(0).activate('cub', { ability: 0 });
    g.passAll();
    g.expect.counters('cub', { loyalty: 5 });
    g.expect.life(0, 41);
    // CR 606.3: no other loyalty ability of it this turn.
    const second = g.act(0).try.activate('cub', { ability: 1 });
    expect(second.ok).toBe(false);
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'activate')).toBe(false);
  });

  test('a loyalty ability that transforms it still counts for the turn after it did, and the next turn is free', () => {
    const g = scenario()
      .define(TWIN)
      .seat(0)
      .library('Island', { count: 5 })
      .battlefield(TWIN.name, { label: 'twin' })
      .seat(1)
      .library('Island', { count: 5 })
      .build();
    g.expect.counters('twin', { loyalty: 3 });
    g.act(0).activate('twin', { ability: 0 });
    g.passAll();
    expect(viewOf(g, 'twin').name).toBe('Twin Back');
    // The same permanent: loyalty stays, it is not printed loyalty again (CR 712.18).
    g.expect.counters('twin', { loyalty: 3 });
    expect(g.act(0).try.activate('twin', { ability: 0 }).ok).toBe(false);
    g.advanceTo('precombatMain', { turn: 5 });
    g.act(0).activate('twin', { ability: 0 });
    g.passAll();
    g.expect.counters('twin', { loyalty: 4 });
    g.expect.life(0, 42);
  });
});

describe('state-based actions', () => {
  test('a transformed walker at 0 loyalty goes to the graveyard (CR 704.5i)', () => {
    const g = scenario()
      .define(CUB)
      .seat(0)
      .battlefield(CUB.name, { label: 'moon', face: 1, counters: { loyalty: 1 } })
      .seat(1)
      .build();
    g.act(0).activate('moon', { ability: 2 });
    // The cost removed the last counter: the walker dies before the ability resolves.
    g.expect.zone(CUB.name, 'graveyard', { seat: 0 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a card that went to the graveyard is the front face again (CR 712.8a)', () => {
    const g = scenario()
      .define(CUB)
      .seat(0)
      .battlefield(CUB.name, { label: 'moon', face: 1, counters: { loyalty: 1 } })
      .seat(1)
      .build();
    g.act(0).activate('moon', { ability: 2 });
    const card = g.view(0).seats[0]?.graveyard.find((o) => o.name.startsWith('Walker'));
    expect(card?.name).toBe('Walker Cub');
  });
});

describe('entering the battlefield transformed (CR 712.14a)', () => {
  const board = () =>
    scenario()
      .define(FLIP)
      .seat(0)
      .battlefield(FLIP.name, { label: 'flip' })
      .battlefield('Forest')
      .seat(1)
      .build();

  test('"exile it, then return it transformed" gives the walker its printed loyalty', () => {
    const g = board();
    g.act(0).activate('flip', { pay: true });
    g.passAll();
    const walker = g.view(0).battlefield.find((o) => o.name === 'Flip Walker');
    expect(walker).toBeDefined();
    expect(walker?.types).toContain('planeswalker');
    expect(walker?.counters).toMatchObject({ loyalty: 3 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('it is a new object, so it may use a loyalty ability this turn', () => {
    const g = board();
    g.act(0).activate('flip', { pay: true });
    g.passAll();
    const walker = g.view(0).battlefield.find((o) => o.name === 'Flip Walker');
    if (walker === undefined) throw new Error('no walker');
    const action = getLegalActions(g.state, 0).find(
      (a) => a.kind === 'activate' && a.object === walker.id && a.abilityIndex === 1,
    );
    expect(action).toBeDefined();
  });
});

describe('only the front face is cast or played (CR 712.11)', () => {
  test('a double-faced card in hand is cast as its front face', () => {
    const g = scenario()
      .define(CUB)
      .seat(0)
      .hand(CUB.name)
      .battlefield('Forest', 'Forest')
      .seat(1)
      .build();
    const casts = getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell');
    expect(casts.length).toBeGreaterThan(0);
    expect(casts.every((a) => a.kind === 'castSpell' && (a.face ?? 0) === 0)).toBe(true);
  });

  test('the back face (a walker) cannot be cast', () => {
    const g = scenario()
      .define(CUB)
      .seat(0)
      .hand(CUB.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .build();
    const attempt = g.act(0).try.cast(CUB.name, { face: 1 });
    expect(attempt.ok).toBe(false);
  });
});

describe('a copy of a transformed planeswalker', () => {
  test('a token copy of it is a walker with its printed loyalty', () => {
    const COPYMAKER: CardDefinition = {
      oracleId: null,
      name: 'SYNTHETIC Walker Copier',
      layout: 'normal',
      colorIdentity: [],
      support: 'supported',
      faces: [
        face({
          name: 'SYNTHETIC Walker Copier',
          colors: [],
          types: ['sorcery'],
          manaCost: ['1'],
          spell: {
            targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['planeswalker'] } } }],
            effect: {
              kind: 'createToken',
              token: { kind: 'copyOf', object: { kind: 'target', id: 't1' } },
              count: 1,
            },
          },
        }),
      ],
    };
    const g = scenario()
      .define(CUB)
      .define(COPYMAKER)
      .seat(0)
      .battlefield(CUB.name, { label: 'moon', face: 1 })
      .hand(COPYMAKER.name)
      .battlefield('Forest')
      .seat(1)
      .build();
    g.act(0).cast(COPYMAKER.name, { targets: ['moon'], pay: true });
    g.passAll();
    const tokens = g.view(0).battlefield.filter((o) => o.isToken);
    expect(tokens.map((t) => t.name)).toEqual(['Walker Moon']);
    expect(tokens[0]?.counters).toMatchObject({ loyalty: 4 });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('a game with three and four seats', () => {
  for (const seats of [3, 4] as const) {
    test(`${seats} seats: it transforms, gets its loyalty and activates once`, () => {
      const g = scenario({ seats })
        .define(CUB)
        .seat(0)
        .battlefield(CUB.name, { label: 'cub' })
        .battlefield('Forest', 'Forest')
        .seat(1)
        .seat(2)
        .build();
      g.act(0).activate('cub', { pay: true });
      g.passAll();
      g.expect.counters('cub', { loyalty: 4 });
      g.act(0).activate('cub', { ability: 0 });
      g.passAll();
      g.expect.counters('cub', { loyalty: 5 });
      expect(g.act(0).try.activate('cub', { ability: 0 }).ok).toBe(false);
      expect(checkInvariants(g.state)).toEqual([]);
    });
  }
});
