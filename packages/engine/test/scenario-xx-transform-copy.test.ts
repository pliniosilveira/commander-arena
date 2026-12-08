// "As this creature transforms into Olag, it becomes a copy of a creature card exiled with it, except its name is Olag, it's 4/4, and it's a legendary blue and black Zombie in addition to
// its other colors and types. Put a number of +1/+1 counters on Olag equal to the number of creature cards exiled with it." (Ludevic, Necrogenius; CR 701.27, 712.18, 707.2, 707.9, 613.2a, 607.2a,
// 613.7). The CR text was not at hand when this was written, so the numbers are unchecked. Cards are SYNTHETIC, defined here: the front face exiles X creature cards from the graveyard as the cost
// of its transform ability (`exileFromGraveyard` with `linked`), the back face has the `asTransforms` replacement.
import { describe, expect, test } from 'vitest';
import {
  type Ability,
  type CardDefinition,
  type CardFace,
  checkInvariants,
  validateCard,
} from '../src/index';
import { scenario } from '../src/testing/index';
import { viewOf } from './layout-helpers';

const THIS = { kind: 'this' } as const;

const face = (input: Partial<CardFace> & Pick<CardFace, 'name' | 'types'>): CardFace => ({
  manaCost: null,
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
  ...input,
});

const solo = (name: string, f: CardFace): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [f],
  colorIdentity: f.colors,
  support: 'supported',
});

const AS_TRANSFORMS: Ability = {
  kind: 'replacement',
  replacement: {
    kind: 'asTransforms',
    cardTypes: ['creature'],
    copy: {
      addSupertypes: ['legendary'],
      addSubtypes: ['Zombie'],
      addColors: ['U', 'B'],
      setPt: { power: 4, toughness: 4 },
    },
    counters: { counter: '+1/+1', perLinkedExile: ['creature'] },
  },
};

const TRANSFORM_COST: Ability = {
  kind: 'activated',
  cost: [
    { kind: 'mana', symbols: ['X'] },
    {
      kind: 'exileFromGraveyard',
      filter: { types: ['creature'] },
      count: 1,
      countX: true,
      linked: true,
    },
  ],
  effect: { kind: 'transform', objects: THIS },
};

// 2/3 front; the back is a 4/4 legendary Zombie that has "As this transforms ...".
const NECRO: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Necro Sage // SYNTHETIC Necro Hubris',
  layout: 'transform',
  colorIdentity: ['U', 'B'],
  support: 'supported',
  faces: [
    face({
      name: 'SYNTHETIC Necro Sage',
      manaCost: ['U', 'B'],
      supertypes: ['legendary'],
      types: ['creature'],
      subtypes: ['Human', 'Wizard'],
      colors: ['U', 'B'],
      power: 2,
      toughness: 3,
      abilities: [TRANSFORM_COST],
    }),
    face({
      name: 'SYNTHETIC Necro Hubris',
      supertypes: ['legendary'],
      types: ['creature'],
      subtypes: ['Zombie'],
      colors: ['U', 'B'],
      power: 4,
      toughness: 4,
      abilities: [AS_TRANSFORMS],
    }),
  ],
};

const BEAR = solo(
  'SYNTHETIC Dire Bear',
  face({
    name: 'SYNTHETIC Dire Bear',
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    power: 2,
    toughness: 2,
    abilities: [{ kind: 'keyword', keyword: { kind: 'trample' } }],
  }),
);
const WYRM = solo(
  'SYNTHETIC Ember Wyrm',
  face({
    name: 'SYNTHETIC Ember Wyrm',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Dragon'],
    colors: ['R'],
    power: 3,
    toughness: 3,
    abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
  }),
);
const RELIC = solo(
  'SYNTHETIC Odd Relic',
  face({ name: 'SYNTHETIC Odd Relic', manaCost: ['1'], types: ['artifact'] }),
);
// "Target creature becomes a copy of another target creature." (a second, later copy effect, CR 613.7)
const MIMIC = solo(
  'SYNTHETIC Mimic Spell',
  face({
    name: 'SYNTHETIC Mimic Spell',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
        {
          id: 't2',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'becomeCopy',
        objects: { kind: 'target', id: 't1' },
        of: { kind: 'target', id: 't2' },
        duration: 'permanent',
      },
    },
  }),
);
// "Copy target creature." (any creature a later effect will copy)
const GIANT = solo(
  'SYNTHETIC Plain Giant',
  face({
    name: 'SYNTHETIC Plain Giant',
    manaCost: ['4', 'W'],
    types: ['creature'],
    subtypes: ['Giant'],
    colors: ['W'],
    power: 5,
    toughness: 5,
  }),
);

const ALL = [NECRO, BEAR, WYRM, RELIC, MIMIC, GIANT];

const board = (graveyard: readonly string[], seats: 2 | 3 = 2) => {
  const b = scenario({ seats });
  for (const def of ALL) b.define(def);
  b.seat(0)
    .battlefield(NECRO.name, { label: 'necro' })
    .battlefield(...Array.from({ length: 6 }, () => 'Island'))
    .graveyard(...graveyard)
    .library(...Array.from({ length: 6 }, () => 'Island'))
    .seat(1)
    .library(...Array.from({ length: 6 }, () => 'Island'));
  if (seats === 3) b.seat(2).library(...Array.from({ length: 6 }, () => 'Island'));
  return b.at('precombatMain', { active: 0 }).build();
};

const faceOf = (i: number): CardFace => {
  const f = NECRO.faces[i];
  if (!f) throw new Error(`no face ${i}`);
  return f;
};

describe('the cards are valid', () => {
  test('the back face may have the replacement, the front face may not', () => {
    expect(validateCard(NECRO)).toEqual([]);
    const front = faceOf(0);
    const back = faceOf(1);
    const swapped: CardDefinition = {
      ...NECRO,
      faces: [{ ...front, abilities: [...front.abilities, AS_TRANSFORMS] }, back],
    };
    expect(validateCard(swapped).length).toBeGreaterThan(0);
    expect(validateCard({ ...NECRO, layout: 'normal', faces: [back] }).length).toBeGreaterThan(0);
  });

  test('the exceptions and the counters are checked', () => {
    const bad = (replacement: Record<string, unknown>): CardDefinition => ({
      ...NECRO,
      faces: [
        faceOf(0),
        {
          ...faceOf(1),
          abilities: [
            { kind: 'replacement', replacement: { ...AS_TRANSFORMS.replacement, ...replacement } },
          ] as never,
        },
      ],
    });
    expect(validateCard(bad({ cardTypes: [] })).length).toBeGreaterThan(0);
    expect(validateCard(bad({ copy: { addColors: ['purple'] } })).length).toBeGreaterThan(0);
    expect(
      validateCard(bad({ copy: { setPt: { power: -1, toughness: 1 } } })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(bad({ counters: { counter: '', perLinkedExile: ['creature'] } })).length,
    ).toBeGreaterThan(0);
  });
});

describe('a permanent that transforms into a face with "as it transforms, it becomes a copy"', () => {
  test('copies the card it exiled, with every exception, and gets a counter for each card', () => {
    const g = board([BEAR.name]);
    g.act(0).activate('necro', { x: 1, pay: true });
    g.passAll();
    const v = viewOf(g, 'necro');
    // The name stays the one of the new face (CR 707.9a), the types and abilities are the bear's, plus the exceptions.
    expect(v.name).toBe('SYNTHETIC Necro Hubris');
    expect(v.types).toEqual(['creature']);
    expect(v.supertypes).toEqual(['legendary']);
    expect([...v.subtypes].sort()).toEqual(['Bear', 'Zombie']);
    expect([...v.colors].sort()).toEqual(['B', 'G', 'U']);
    expect(v.keywords).toContain('trample');
    // 4/4 from the exception, plus one +1/+1 counter for the one creature card exiled with it.
    g.expect.pt('necro', 5, 5);
    g.expect.counters('necro', { '+1/+1': 1 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('with several cards exiled its controller chooses which to copy; every card counts', () => {
    const g = board([BEAR.name, WYRM.name]);
    g.act(0).activate('necro', { x: 2, pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: WYRM.name, zone: 'exile' });
    const v = viewOf(g, 'necro');
    expect(v.name).toBe('SYNTHETIC Necro Hubris');
    expect([...v.subtypes].sort()).toEqual(['Dragon', 'Zombie']);
    expect(v.keywords).toContain('flying');
    expect(v.keywords).not.toContain('trample');
    // 4/4 (not the Wyrm's 3/3) and two counters.
    g.expect.pt('necro', 6, 6);
    g.expect.counters('necro', { '+1/+1': 2 });
  });

  test('with no card exiled with it nothing is copied and no counter is put', () => {
    const g = board([]);
    g.act(0).activate('necro', { x: 0, pay: true });
    g.passAll();
    const v = viewOf(g, 'necro');
    expect(v.name).toBe('SYNTHETIC Necro Hubris');
    expect([...v.subtypes]).toEqual(['Zombie']);
    g.expect.pt('necro', 4, 4);
    g.expect.counters('necro', {});
  });

  test('only the cards exiled with it count: a card another effect exiled does not', () => {
    const g = scenario();
    for (const def of ALL) g.define(def);
    const game = g
      .seat(0)
      .battlefield(NECRO.name, { label: 'necro' })
      .battlefield(...Array.from({ length: 6 }, () => 'Island'))
      .graveyard(BEAR.name)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .seat(1)
      .exile(WYRM.name)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .at('precombatMain', { active: 0 })
      .build();
    game.act(0).activate('necro', { x: 1, pay: true });
    game.passAll();
    expect([...viewOf(game, 'necro').subtypes].sort()).toEqual(['Bear', 'Zombie']);
    game.expect.counters('necro', { '+1/+1': 1 });
  });

  test('a copy effect that comes later is applied on top of it (CR 613.7)', () => {
    const g2 = scenario();
    for (const def of ALL) g2.define(def);
    const game = g2
      .seat(0)
      .battlefield(NECRO.name, { label: 'necro' })
      .battlefield(GIANT.name, { label: 'giant' })
      .battlefield(...Array.from({ length: 8 }, () => 'Island'))
      .graveyard(BEAR.name)
      .hand(MIMIC.name)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .seat(1)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .at('precombatMain', { active: 0 })
      .build();
    game.act(0).activate('necro', { x: 1, pay: true });
    game.passAll();
    expect(viewOf(game, 'necro').keywords).toContain('trample');
    // The later copy effect (the Giant is copied by the transformed permanent) wins.
    game.act(0).cast(MIMIC.name, { targets: ['necro', 'giant'], pay: true });
    game.passAll();
    const v = viewOf(game, 'necro');
    // The later copy effect replaces the earlier one entirely (name included); the counter stays (CR 707.2).
    expect(v.name).toBe(GIANT.name);
    expect([...v.subtypes]).toEqual(['Giant']);
    expect(v.keywords).not.toContain('trample');
    game.expect.counters('necro', { '+1/+1': 1 });
    game.expect.pt('necro', 6, 6);
    expect(checkInvariants(game.state)).toEqual([]);
  });

  test('a copy of the transformed permanent has the copiable values it has now, the exceptions included', () => {
    const g = scenario();
    for (const def of ALL) g.define(def);
    const game = g
      .seat(0)
      .battlefield(NECRO.name, { label: 'necro' })
      .battlefield(GIANT.name, { label: 'giant' })
      .battlefield(...Array.from({ length: 8 }, () => 'Island'))
      .graveyard(BEAR.name)
      .hand(MIMIC.name)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .seat(1)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .at('precombatMain', { active: 0 })
      .build();
    game.act(0).activate('necro', { x: 1, pay: true });
    game.passAll();
    // The Giant becomes a copy of the transformed permanent: its name, 4/4 size, supertype, colors and the bear's abilities, but none of its counters (CR 707.2).
    game.act(0).cast(MIMIC.name, { targets: ['giant', 'necro'], pay: true });
    game.passAll();
    const v = viewOf(game, 'giant');
    expect(v.name).toBe('SYNTHETIC Necro Hubris');
    expect(v.supertypes).toEqual(['legendary']);
    expect([...v.subtypes].sort()).toEqual(['Bear', 'Zombie']);
    expect([...v.colors].sort()).toEqual(['B', 'G', 'U']);
    expect(v.keywords).toContain('trample');
    game.expect.pt('giant', 4, 4);
    game.expect.counters('giant', {});
  });

  test('in a game of three seats the other seats are not asked and the card of any owner is not read', () => {
    const g = board([BEAR.name], 3);
    g.act(0).activate('necro', { x: 1, pay: true });
    g.passAll();
    expect(viewOf(g, 'necro').name).toBe('SYNTHETIC Necro Hubris');
    g.expect.pt('necro', 5, 5);
    g.expect.counters('necro', { '+1/+1': 1 });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
