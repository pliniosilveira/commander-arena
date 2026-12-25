// Four wordings of the Seize Control deck (issue 229), on SYNTHETIC cards: a reduction for each of two chosen colors (CR 105.2, 601.2f, 607.2d, 614.12a), a cast trigger above the
// experience counters and a reduction by them (CR 122.1, 202.3, 601.2f), a copy with an ability that sets base power and toughness X/X (CR 613.4b, 707.9a) and three searches
// before one shuffle (CR 701.23, 701.24). Pins: CR 118.7a (only generic mana), CR 202.3e (the X of a spell counts on the stack).
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const spell = (name: string, manaCost: readonly string[], colors: readonly ('U' | 'R' | 'G')[]) =>
  singleFace({
    name,
    manaCost,
    types: ['instant'],
    colors: [...colors],
    colorIdentity: [...colors],
    oracleText: '',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
  });

const IZZET = spell('SYNTHETIC Izzet Bolt', ['3', 'U', 'R'], ['U', 'R']);
const BLUE = spell('SYNTHETIC Blue Bolt', ['2', 'U'], ['U']);
const GREEN = spell('SYNTHETIC Green Bolt', ['2', 'G'], ['G']);
const BIG_X = spell('SYNTHETIC X Bolt', ['X', 'R'], ['R']);

const PUMP = singleFace({
  name: 'SYNTHETIC Pump',
  manaCost: ['G'],
  types: ['instant'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: '',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'modifyPt',
      objects: { kind: 'target', id: 't1' },
      power: 3,
      toughness: 3,
      duration: 'untilEndOfTurn',
    },
  },
});

const SEAL = singleFace({
  name: 'SYNTHETIC Two Color Seal',
  manaCost: ['5'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: as it enters choose two colors; spells cost less for each.',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'twoColors' } },
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { controller: 'you' },
        amount: 1,
        perChosenColor: true,
      },
    },
  ],
});

const INSTANT_OR_SORCERY: ObjectFilter = {
  anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
};

const MIZZIX = singleFace({
  name: 'SYNTHETIC Experience Wizard',
  manaCost: ['4'],
  types: ['creature'],
  subtypes: ['Goblin', 'Wizard'],
  colors: [],
  colorIdentity: [],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC: experience counters.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        by: 'you',
        filter: {
          stackKind: 'spell',
          ...INSTANT_OR_SORCERY,
          manaValueAbove: { kind: 'experienceCounters' },
        },
      },
      effect: { kind: 'gainExperience', player: { kind: 'you' }, amount: 1 },
    },
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { controller: 'you', ...INSTANT_OR_SORCERY },
        amount: { kind: 'experienceCounters' },
      },
    },
  ],
});

const SET_X: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['X'] }],
  effect: {
    kind: 'setPt',
    objects: { kind: 'this' },
    power: { kind: 'x' },
    toughness: { kind: 'x' },
    duration: 'permanent',
  },
};

const PLASM = singleFace({
  name: 'SYNTHETIC Plasm',
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Shapeshifter'],
  colors: [],
  colorIdentity: [],
  power: 0,
  toughness: 0,
  oracleText: 'SYNTHETIC: a copy with an ability.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'] },
        optional: true,
        duration: 'permanent',
        addActivated: [SET_X],
      },
    },
  ],
});

const search = (value: number) =>
  ({
    kind: 'search',
    player: { kind: 'you' },
    filter: { types: ['instant'], manaValue: { cmp: 'equal', value } },
    max: 1,
    destinations: [{ zone: 'hand', count: 1 }],
    reveal: true,
    shuffle: false,
  }) as const;

describe('a reduction for each chosen color (CR 105.2, 601.2f)', () => {
  const seal = () =>
    scenario({ seats: 3 })
      .define(SEAL)
      .define(IZZET)
      .define(BLUE)
      .define(GREEN)
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY);

  test('the card is valid; a reduction by color needs the two colors to be chosen', () => {
    expect(validateCard(SEAL)).toEqual([]);
    const face = SEAL.faces[0];
    if (face === undefined) throw new Error('no face');
    const noChoice = { ...SEAL, faces: [{ ...face, abilities: face.abilities.slice(1) }] };
    expect(validateCard(noChoice as never).length).toBeGreaterThan(0);
  });

  test('the ten pairs of different colors are offered', () => {
    const g = seal()
      .seat(0)
      .hand(SEAL.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SEAL.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d.options).toHaveLength(10);
    expect(d.options).toContain('U+R');
    expect(g.act(0).try.action({ kind: 'chooseOption', option: 'U+U' }).ok).toBe(false);
    g.act(0).chooseOption('U+R');
    g.expect.zone(SEAL.name, 'battlefield', { seat: 0 });
  });

  test('a spell of both colors costs {2} less: {3}{U}{R} for three lands', () => {
    const g = seal()
      .seat(0)
      .hand(IZZET.name)
      .battlefield(SEAL.name, { chosen: { colors: ['U', 'R'] } })
      .battlefield('Island', 'Mountain', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(IZZET.name, { pay: true });
    g.passAll();
    g.expect.zone(IZZET.name, 'graveyard', { seat: 0 });
  });

  test('one chosen color takes {1}; a spell of neither pays in full', () => {
    const g = seal()
      .seat(0)
      .hand(BLUE.name, GREEN.name)
      .battlefield(SEAL.name, { chosen: { colors: ['U', 'R'] } })
      .battlefield('Island', 'Island', 'Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BLUE.name, { pay: true });
    g.passAll();
    g.expect.zone(BLUE.name, 'graveyard', { seat: 0 });
    // Two untapped lands left and {2}{G} is not reduced.
    expect(() => g.act(0).cast(GREEN.name, { pay: true })).toThrow();
  });
});

describe('experience counters and mana value (CR 122.1, 202.3)', () => {
  const wizard = (experience: number) =>
    scenario({ seats: 3 })
      .define(MIZZIX)
      .define(BLUE)
      .define(IZZET)
      .define(BIG_X)
      .seat(0)
      .experience(experience)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .experience(9)
      .library(...LIBRARY);
  const experienceOf = (g: ReturnType<ReturnType<typeof wizard>['build']>) =>
    g.state.seats[0]?.experience ?? 0;

  test('the card is valid', () => {
    expect(validateCard(MIZZIX)).toEqual([]);
  });

  test('a spell with a greater mana value gives a counter; an equal one does not', () => {
    const g = wizard(3)
      .seat(0)
      .hand(BLUE.name, IZZET.name)
      .battlefield(MIZZIX.name, 'Island', 'Island', 'Island', 'Mountain', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    // Mana value 3 is not greater than 3.
    g.act(0).cast(BLUE.name, { pay: true });
    g.passAll();
    expect(experienceOf(g)).toBe(3);
    g.act(0).cast(IZZET.name, { pay: true });
    g.passAll();
    expect(experienceOf(g)).toBe(4);
  });

  test("the X of a spell counts, and the reduction is the controller's counters on the generic mana", () => {
    const g = wizard(2)
      .seat(0)
      .hand(BIG_X.name)
      .battlefield(MIZZIX.name, 'Mountain', 'Mountain')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BIG_X.name, { x: 3, pay: true });
    g.passAll();
    // {3}{R} less {2} is paid by two Mountains; mana value 4 is greater than 2.
    g.expect.zone(BIG_X.name, 'graveyard', { seat: 0 });
    expect(experienceOf(g)).toBe(3);
  });
});

describe('a copy with a base power and toughness ability (CR 613.4b, 707.9a)', () => {
  const plasm = () =>
    scenario({ seats: 3 })
      .define(PLASM)
      .define(PUMP)
      .seat(0)
      .library(...LIBRARY)
      .hand(PLASM.name, PUMP.name)
      .battlefield('Island', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 });

  test('the card is valid', () => {
    expect(validateCard(PLASM)).toEqual([]);
  });

  test('it copies, then {X} sets base power and toughness, a later activation overwrites it and +N/+N still applies', () => {
    const g = plasm().build();
    g.act(0).cast(PLASM.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: 'Grizzly Bears', seat: 1 });
    const copy = { name: 'Grizzly Bears', seat: 0 } as const;
    g.expect.pt(copy, 2, 2);
    g.act(0).activate(copy, { x: 4, pay: true });
    g.passAll();
    g.expect.pt(copy, 4, 4);
    g.act(0).activate(copy, { x: 1, pay: true });
    g.passAll();
    g.expect.pt(copy, 1, 1);
    g.act(0).cast(PUMP.name, { targets: [copy], pay: true });
    g.passAll();
    g.expect.pt(copy, 4, 4);
  });
});

describe('three searches, then one shuffle (CR 701.23, 701.24)', () => {
  const FORESIGHT = singleFace({
    name: 'SYNTHETIC Three Searches',
    manaCost: ['1'],
    types: ['instant'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [search(3), search(2), search(1), { kind: 'shuffle', player: { kind: 'you' } }],
      },
    },
  });

  test('each search finds only its mana value, a failed search goes on to the next', () => {
    const THREE_MV = spell('SYNTHETIC Three Value', ['2', 'U'], ['U']);
    const ONE_MV = spell('SYNTHETIC One Value', ['R'], ['R']);
    const g = scenario({ seats: 3 })
      .define(FORESIGHT)
      .define(THREE_MV)
      .define(ONE_MV)
      .seat(0)
      .hand(FORESIGHT.name)
      .library(THREE_MV.name, ONE_MV.name, ...LIBRARY)
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(FORESIGHT.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(THREE_MV.name);
    // No instant of mana value 2 is in the library: the search finds nothing.
    if (g.state.pending?.kind === 'chooseCards') {
      const next = g.state.pending;
      if (next.legal.length === 0) g.act(0).chooseCards();
    }
    g.act(0).chooseCards(ONE_MV.name);
    g.passAll();
    g.expect.zone(THREE_MV.name, 'hand', { seat: 0 });
    g.expect.zone(ONE_MV.name, 'hand', { seat: 0 });
  });
});
