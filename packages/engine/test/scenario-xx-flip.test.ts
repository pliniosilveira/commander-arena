// Flip cards (CR 710) and the flipped status (CR 110.5): the top half of a flip card is the card (CR 710.1a); the bottom half's name, text box, type line, power and toughness apply only
// on the battlefield and only once the permanent is flipped (CR 710.1b, 710.2); the color and the mana cost stay the top half's and what other effects did still applies (CR 710.1c);
// flipping is one way, and a permanent that leaves the battlefield is a new object that is not flipped (CR 710.4, 400.7). Status is not a characteristic and is not copiable (CR 110.5a, 707.2):
// a copy is flipped or not by its own status and takes the half that status picks (CR 707.3), and a permanent keeps its status when it becomes a copy (CR 110.5c).
// Cards are SYNTHETIC, defined here: "Garden Monk // Weaver Prime" is shaped like the real flip card of the issue (two Human Monk halves, {T}: put a land from hand, with ten lands flip it; the
// bottom half is legendary and makes X/X tokens), without being it.
import { describe, expect, test } from 'vitest';
import {
  type Ability,
  type CardDefinition,
  type CardFace,
  checkInvariants,
  type GameObject,
  getLegalActions,
  manaValue,
  type ObjectId,
  validateCard,
} from '../src/index';
import { derive } from '../src/rules/derive';
import { printedFaceOf } from '../src/rules/layouts';
import { type ScenarioGame, scenario } from '../src/testing/index';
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

// "{T}: You may put a land card from your hand onto the battlefield. If you control ten or more lands, flip this creature."
const PUT_LAND_AND_FLIP: Ability = {
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { zone: 'hand', types: ['land'], controller: 'you' },
          optional: true,
        },
        to: 'battlefield',
      },
      {
        kind: 'conditional',
        condition: { kind: 'controlsAtLeast', filter: { types: ['land'] }, count: 10 },
        effect: { kind: 'flip', objects: THIS },
      },
    ],
  },
};

// "{4}{G}{G}, {T}: Create an X/X green Elemental creature token, where X is the number of lands you control."
const MAKE_ELEMENTAL: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['4', 'G', 'G'] }, { kind: 'tap' }],
  effect: {
    kind: 'createToken',
    token: {
      kind: 'custom',
      definition: {
        name: 'Elemental',
        manaCost: null,
        supertypes: [],
        types: ['creature'],
        subtypes: ['Elemental'],
        colors: ['G'],
        power: 0,
        toughness: 0,
        loyalty: null,
        defense: null,
        oracleText: '',
        abilities: [],
      },
      ptAmount: { kind: 'countOf', filter: { types: ['land'], controller: 'you' } },
    },
    count: 1,
  },
};

const TOP = face({
  name: 'SYNTHETIC Garden Monk',
  manaCost: ['1', 'G'],
  types: ['creature'],
  subtypes: ['Human', 'Monk'],
  colors: ['G'],
  power: 2,
  toughness: 1,
  oracleText:
    '{T}: You may put a land card from your hand onto the battlefield. If you control ten or more lands, flip this creature.',
  abilities: [PUT_LAND_AND_FLIP],
});
// The data of the bottom half has no color (the Scryfall data of a flip card gives none to a half); the permanent stays green (CR 710.1c).
const BOTTOM = face({
  name: 'SYNTHETIC Weaver Prime',
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Human', 'Monk'],
  power: 3,
  toughness: 3,
  oracleText:
    '{4}{G}{G}, {T}: Create an X/X green Elemental creature token, where X is the number of lands you control.',
  abilities: [MAKE_ELEMENTAL],
});
const MONK: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Garden Monk // SYNTHETIC Weaver Prime',
  layout: 'flip',
  colorIdentity: ['G'],
  support: 'supported',
  faces: [TOP, BOTTOM],
};

// A second SYNTHETIC flip card, "{R}: Flip this creature." on both halves (a flipped permanent is told to flip again, CR 710.4): a 1/1 Cat that is a 4/4 flying Dragon when flipped.
const FLIP_FOR_R: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['R'] }],
  effect: { kind: 'flip', objects: THIS },
};
const CUB: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Ember Cub // SYNTHETIC Ember Drake',
  layout: 'flip',
  colorIdentity: ['R'],
  support: 'supported',
  faces: [
    face({
      name: 'SYNTHETIC Ember Cub',
      manaCost: ['R'],
      types: ['creature'],
      subtypes: ['Cat'],
      colors: ['R'],
      power: 1,
      toughness: 1,
      abilities: [FLIP_FOR_R],
    }),
    face({
      name: 'SYNTHETIC Ember Drake',
      types: ['creature'],
      subtypes: ['Dragon'],
      power: 4,
      toughness: 4,
      abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }, FLIP_FOR_R],
    }),
  ],
};

const GROVE = solo(
  'SYNTHETIC Hallowed Grove',
  face({ name: 'SYNTHETIC Hallowed Grove', supertypes: ['legendary'], types: ['land'] }),
);

// "Target creature becomes blue." (a color effect that exists before the flip, CR 710.1c)
const BLUE_WASH = solo(
  'SYNTHETIC Blue Wash',
  face({
    name: 'SYNTHETIC Blue Wash',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'setColors',
        objects: { kind: 'target', id: 't1' },
        colors: ['U'],
        duration: 'permanent',
      },
    },
  }),
);

const twin = (name: string, except: object) =>
  solo(
    name,
    face({
      name,
      manaCost: ['1'],
      types: ['instant'],
      spell: {
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'createToken',
          token: { kind: 'copyOf', object: { kind: 'target', id: 't1' }, ...except },
          count: 1,
        },
      },
    }),
  );
// "Create a token that is a copy of target creature." and "..., except it's an artifact in addition to its other types."
const TWIN = twin('SYNTHETIC Twin Spell', {});
const TWIN_ART = twin('SYNTHETIC Twin Artifact', { addTypes: ['artifact'] });

// "You may have this creature enter as a copy of any creature on the battlefield."
const CLONE = solo(
  'SYNTHETIC Flip Clone',
  face({
    name: 'SYNTHETIC Flip Clone',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Shapeshifter'],
    colors: ['U'],
    power: 0,
    toughness: 0,
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersAsCopy',
          what: { types: ['creature'] },
          optional: true,
          duration: 'permanent',
        },
      },
    ],
  }),
);

// "You may have this creature enter as a copy of any creature on the battlefield, except it's legendary and has haste." (exceptions of an enters-as-copy, CR 707.9b)
const CLONE_HASTE = solo(
  'SYNTHETIC Flip Haste Clone',
  face({
    name: 'SYNTHETIC Flip Haste Clone',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Shapeshifter'],
    colors: ['U'],
    power: 0,
    toughness: 0,
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersAsCopy',
          what: { types: ['creature'] },
          optional: true,
          duration: 'permanent',
          gains: [{ kind: 'haste' }],
          addSupertypes: ['legendary'],
        },
      },
    ],
  }),
);

// "Create a token that's a copy of target creature, except it isn't legendary and it has flying." (`createCopies`, the exceptions of D-213)
const GROUP_COPY = solo(
  'SYNTHETIC Flying Mirror',
  face({
    name: 'SYNTHETIC Flying Mirror',
    manaCost: ['1'],
    types: ['instant'],
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'createCopies',
        objects: { kind: 'target', id: 't1' },
        removeSupertypes: ['legendary'],
        abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
      },
    },
  }),
);

// A 1/1 flyer: the component under a flip card in a merged permanent.
const FLYER = solo(
  'SYNTHETIC Merge Flyer',
  face({
    name: 'SYNTHETIC Merge Flyer',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Bird'],
    colors: ['U'],
    power: 1,
    toughness: 1,
    abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
  }),
);

// "Target creature phases out."
const FADE = solo(
  'SYNTHETIC Fade Out',
  face({
    name: 'SYNTHETIC Fade Out',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: { kind: 'phaseOut', objects: { kind: 'target', id: 't1' } },
    },
  }),
);

const ALL = [
  MONK,
  CUB,
  GROVE,
  BLUE_WASH,
  TWIN,
  TWIN_ART,
  CLONE,
  CLONE_HASTE,
  GROUP_COPY,
  FADE,
  FLYER,
];
const FOREST = 'Forest';
const FILLER = Array.from({ length: 8 }, () => 'Mountain');

type Builder = ReturnType<typeof scenario>;

/** A table: every card of this file defined, seat 0 active in its main phase with a library; `mine` and `theirs` set the two seats up. */
function table(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder) => Builder = (b) => b,
  seats: 2 | 3 = 2,
  active: 0 | 1 = 0,
): ScenarioGame {
  const b = scenario({ seats });
  for (const def of ALL) b.define(def);
  mine(b.seat(0)).library(...FILLER);
  theirs(b.seat(1)).library(...FILLER);
  if (seats === 3) b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active }).build();
}

const lands = (n: number, land = FOREST): string[] => Array.from({ length: n }, () => land);

/** The monk with `n` Forests, `hand` in hand and `extra` besides; `flipped` places it flipped. */
const monkTable = (
  n: number,
  options: {
    hand?: readonly string[];
    extra?: readonly string[];
    flipped?: true;
    seats?: 2 | 3;
  } = {},
): ScenarioGame =>
  table(
    (b) =>
      b
        .battlefield(MONK.name, {
          label: 'monk',
          ...(options.flipped === true ? { flipped: true as const } : {}),
        })
        .battlefield(...lands(n), ...(options.extra ?? []))
        .hand(...(options.hand ?? [])),
    (b) => b,
    options.seats ?? 2,
  );

/** The permanent on seat 0's battlefield that is a token. */
function tokenOf(g: ScenarioGame): GameObject {
  const found = g.state.battlefield
    .map((id) => g.state.objects[id])
    .filter((o): o is GameObject => o !== undefined && o.token !== null);
  expect(found).toHaveLength(1);
  const [token] = found;
  if (token === undefined) throw new Error('no token');
  return token;
}

const viewById = (g: ScenarioGame, id: ObjectId) => {
  const v = g.view(0).battlefield.find((o) => o.id === id);
  if (v === undefined) throw new Error(`${id} is not on the battlefield`);
  return v;
};

/** Taps the monk: puts `land` from the hand (or none) and, with ten lands, flips it. */
function tapMonk(g: ScenarioGame, land: string | null): void {
  g.act(0).activate('monk');
  g.passAll();
  if (land === null) g.act(0).chooseCards();
  else g.act(0).chooseCards(land);
  g.passAll();
}

const flips = (g: ScenarioGame) => g.events.filter((e) => e.kind === 'flipped');

describe('the cards are valid', () => {
  test('the flip cards and the other cards of this file', () => {
    for (const def of ALL) expect(validateCard(def), def.name).toEqual([]);
  });

  test('the bottom half has no mana cost and no spell, and both halves are permanents (CR 710.1)', () => {
    const withBottom = (patch: Partial<CardFace>): CardDefinition => ({
      ...MONK,
      faces: [TOP, { ...BOTTOM, ...patch }],
    });
    expect(validateCard(withBottom({}))).toEqual([]);
    expect(validateCard(withBottom({ manaCost: ['2'] }))).not.toEqual([]);
    expect(
      validateCard(
        withBottom({ spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } } }),
      ),
    ).not.toEqual([]);
    expect(validateCard(withBottom({ types: ['instant'] }))).not.toEqual([]);
    expect(
      validateCard(withBottom({ additionalCosts: [{ kind: 'payLife', amount: 2 }] })),
    ).not.toEqual([]);
    expect(validateCard({ ...MONK, faces: [{ ...TOP, types: ['instant'] }, BOTTOM] })).not.toEqual(
      [],
    );
  });

  test('a flip card has two faces', () => {
    expect(validateCard({ ...MONK, faces: [TOP] })).not.toEqual([]);
    expect(validateCard({ ...MONK, faces: [TOP, BOTTOM, BOTTOM] })).not.toEqual([]);
  });

  test('"flip" is run for "this" in an ability, and refused for anything else', () => {
    const withTop = (effect: object): CardDefinition => ({
      ...MONK,
      faces: [
        { ...TOP, abilities: [{ kind: 'activated', cost: [{ kind: 'tap' }], effect } as never] },
        BOTTOM,
      ],
    });
    expect(validateCard(withTop({ kind: 'flip', objects: THIS }))).toEqual([]);
    expect(
      validateCard(withTop({ kind: 'flip', objects: { kind: 'target', id: 't1' } })),
    ).not.toEqual([]);
    // A spell has no permanent of its own to flip.
    const spell = solo(
      'SYNTHETIC Flip Spell',
      face({
        name: 'SYNTHETIC Flip Spell',
        manaCost: ['1'],
        types: ['instant'],
        spell: { effect: { kind: 'flip', objects: THIS } },
      }),
    );
    expect(validateCard(spell)).not.toEqual([]);
  });
});

describe('a permanent enters unflipped (CR 110.5b) and flips when told to (CR 710)', () => {
  test('it is the top half; eight lands and the ninth from the hand is not ten: nothing flips', () => {
    const g = monkTable(8, { hand: [FOREST] });
    const v = viewOf(g, 'monk');
    expect(v.name).toBe('SYNTHETIC Garden Monk');
    expect(v.flipped).toBeUndefined();
    expect(v.face).toBe(0);
    expect(v.layout).toBe('flip');
    tapMonk(g, FOREST);
    expect(flips(g)).toEqual([]);
    expect(g.object('monk').flipped).toBeUndefined();
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Garden Monk');
    g.expect.invariants();
  });

  test('putting the tenth land flips it: the bottom half has the name, type line, P/T and text (CR 710.1b, 710.2)', () => {
    const g = monkTable(9, { hand: [FOREST] });
    tapMonk(g, FOREST);
    g.expect.eventLog([{ kind: 'flipped', object: g.id('monk') }]);
    expect(flips(g)).toHaveLength(1);
    const v = viewOf(g, 'monk');
    expect(v.flipped).toBe(true);
    expect(v.face).toBe(1);
    expect(v.name).toBe('SYNTHETIC Weaver Prime');
    expect(v.supertypes).toEqual(['legendary']);
    expect(v.types).toEqual(['creature']);
    expect(v.subtypes).toEqual(['Human', 'Monk']);
    expect(v.oracleText).toContain('Create an X/X green Elemental');
    g.expect.pt('monk', 3, 3);
    g.expect.derived('monk', { supertypes: ['legendary'], types: ['creature'] });
    g.expect.tapped('monk', true); // the same object, still tapped for the cost
    g.expect.invariants();
  });

  test("CR 710.1c: the mana cost and the color stay the top half's: mana value 2, green", () => {
    const g = monkTable(10, { flipped: true });
    const v = viewOf(g, 'monk');
    expect(v.manaCost).toEqual(['1', 'G']);
    expect(manaValue(v.manaCost ?? [])).toBe(2);
    expect(v.colors).toEqual(['G']);
    g.expect.derived('monk', { colors: ['G'] });
  });

  test("the abilities are the bottom half's: the Elemental ability works and the land ability is gone", () => {
    const g = monkTable(12, { flipped: true, hand: [FOREST] });
    // Only one ability is offered: {4}{G}{G},{T} (the {T}: put a land is the top half's).
    expect(g.object('monk').flipped).toBe(true);
    g.act(0).activate('monk', { pay: true });
    g.passAll();
    const elemental = tokenOf(g);
    const v = viewById(g, elemental.id);
    expect(v.name).toBe('Elemental');
    expect(v.colors).toEqual(['G']);
    // X is the number of lands you control as the ability resolves.
    expect([v.power, v.toughness]).toEqual([12, 12]);
    g.expect.zone(FOREST, 'hand', { seat: 0 }); // no land was put: the top ability is not there
  });

  test("the top half's ability is not on the flipped permanent", () => {
    const g = monkTable(10, { flipped: true, hand: [FOREST] });
    // The only activated ability on offer is the bottom half's, {4}{G}{G},{T}: there is no {T}-only ability to put a land.
    const offered = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'activate' && a.object === g.id('monk'),
    );
    expect(offered).toHaveLength(1);
    expect(derive(g.state, g.object('monk')).abilities.map((a) => a.kind)).toEqual(['activated']);
    g.act(0).activate('monk', { pay: true });
    g.passAll();
    g.expect.zone(FOREST, 'hand', { seat: 0 });
    expect(g.find({ name: 'Elemental', zone: 'battlefield' })).toHaveLength(1);
  });

  test('Ruling 2004-12-01: with ten lands already, declining the land still flips it', () => {
    const g = monkTable(10, { hand: [FOREST] });
    tapMonk(g, null);
    expect(flips(g)).toHaveLength(1);
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Weaver Prime');
    g.expect.zone(FOREST, 'hand', { seat: 0 });
  });

  test('with nine lands and no land to put, nothing flips', () => {
    const g = monkTable(9);
    g.act(0).activate('monk');
    g.passAll();
    expect(flips(g)).toEqual([]);
    expect(g.object('monk').flipped).toBeUndefined();
  });

  test('a flipped permanent is the same object: summoning sickness, damage and counters stay', () => {
    const g = table((b) =>
      b
        .battlefield(MONK.name, { label: 'monk', counters: { '+1/+1': 1 }, damage: 1 })
        .battlefield(...lands(9))
        .hand(FOREST),
    );
    const id = g.id('monk');
    tapMonk(g, FOREST);
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Weaver Prime');
    expect(g.id('monk')).toBe(id);
    g.expect.pt('monk', 4, 4);
    g.expect.damage('monk', 1);
    g.expect.counters('monk', { '+1/+1': 1 });
  });
});

describe('the legend rule applies to the new name (Ruling 2013-07-01, CR 704.5j)', () => {
  test('nine lands with a legendary land, a second copy is the tenth: it flips, then one land goes', () => {
    const g = monkTable(8, { extra: [GROVE.name], hand: [GROVE.name] });
    tapMonk(g, GROVE.name);
    expect(flips(g)).toHaveLength(1);
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(`${GROVE.name}[0]`);
    expect(g.find({ name: GROVE.name, zone: 'battlefield' })).toHaveLength(1);
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Weaver Prime');
    g.expect.invariants();
  });

  test('two flipped bottom halves of one name under one controller: the controller keeps one', () => {
    const g = scenario({ seats: 2 });
    for (const def of ALL) g.define(def);
    const two = g
      .seat(0)
      .battlefield(MONK.name, { label: 'a', flipped: true })
      .battlefield(MONK.name, { label: 'b', flipped: true })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build({ settle: true });
    two.expect.pending('choosePermanent', 0);
    two.act(0).choosePermanents('a');
    expect(two.find({ name: MONK.name, zone: 'battlefield' })).toHaveLength(1);
    expect(two.find({ name: MONK.name, zone: 'graveyard' })).toHaveLength(1);
  });

  test('two unflipped ones are not legendary: both stay', () => {
    const g = scenario({ seats: 2 });
    for (const def of ALL) g.define(def);
    const two = g
      .seat(0)
      .battlefield(MONK.name, { label: 'a' })
      .battlefield(MONK.name, { label: 'b' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build({ settle: true });
    expect(two.find({ name: MONK.name, zone: 'battlefield' })).toHaveLength(2);
  });
});

describe('flipping is one way, and a new object is not flipped (CR 710.4, 400.7)', () => {
  const cubTable = (flipped: boolean, mana = ['Mountain', 'Mountain']) =>
    table((b) =>
      b
        .battlefield(CUB.name, { label: 'cub', ...(flipped ? { flipped: true as const } : {}) })
        .battlefield(...mana),
    );

  test('the first flip works; a second one does nothing and makes no event', () => {
    const g = cubTable(false);
    g.act(0).activate('cub', { pay: true });
    g.passAll();
    expect(flips(g)).toHaveLength(1);
    expect(viewOf(g, 'cub').name).toBe('SYNTHETIC Ember Drake');
    // The bottom half has the same ability: flip it again.
    g.act(0).activate('cub', { pay: true });
    g.passAll();
    expect(flips(g)).toHaveLength(1);
    expect(viewOf(g, 'cub').name).toBe('SYNTHETIC Ember Drake');
    expect(viewOf(g, 'cub').flipped).toBe(true);
    g.expect.invariants();
  });

  test('a permanent placed flipped is not flipped again', () => {
    const g = cubTable(true);
    g.act(0).activate('cub', { pay: true });
    g.passAll();
    expect(flips(g)).toEqual([]);
    expect(viewOf(g, 'cub').name).toBe('SYNTHETIC Ember Drake');
  });

  test('bounced to the hand it is the card with only its top characteristics; cast again it is unflipped', () => {
    const g = table((b) =>
      b
        .battlefield(MONK.name, { label: 'monk', flipped: true })
        .battlefield('Island', 'Forest', 'Forest')
        .hand('Unsummon'),
    );
    g.act(0).cast('Unsummon', { targets: ['monk'], pay: true });
    g.passAll();
    g.expect.zone(MONK.name, 'hand', { seat: 0 });
    expect(g.object(MONK.name).flipped).toBeUndefined();
    const inHand = viewOf(g, MONK.name);
    expect(inHand.name).toBe('SYNTHETIC Garden Monk');
    expect(inHand.supertypes).toEqual([]);
    expect(inHand.power).toBe(2);
    expect(inHand.flipped).toBeUndefined();
    g.act(0).cast(MONK.name, { pay: true });
    g.passAll();
    const back = viewOf(g, MONK.name);
    expect(back.zone).toBe('battlefield');
    expect(back.name).toBe('SYNTHETIC Garden Monk');
    expect(back.flipped).toBeUndefined();
    expect(g.object(MONK.name).flipped).toBeUndefined();
    g.expect.invariants();
  });

  test('dead in the graveyard it has only the top characteristics: not legendary (CR 710.2)', () => {
    const g = table(
      (b) => b.battlefield(MONK.name, { label: 'monk', flipped: true }),
      (b) => b.hand('Lightning Bolt').battlefield('Mountain'),
      2,
      1,
    );
    g.act(1).cast('Lightning Bolt', { targets: ['monk'], pay: true });
    g.passAll();
    g.expect.zone(MONK.name, 'graveyard', { seat: 0 });
    const v = viewOf(g, MONK.name);
    expect(v.name).toBe('SYNTHETIC Garden Monk');
    expect(v.supertypes).toEqual([]);
    expect(v.power).toBe(2);
    expect(g.object(MONK.name).flipped).toBeUndefined();
    g.expect.invariants();
  });
});

describe('external effects still apply after the flip (CR 710.1c)', () => {
  test('an earlier "becomes blue" still applies to the bottom half; a counter stays', () => {
    const g = table(
      (b) =>
        b
          .battlefield(MONK.name, { label: 'monk', counters: { '+1/+1': 1 } })
          .battlefield(...lands(9))
          .hand(FOREST),
      (b) => b.hand(BLUE_WASH.name).battlefield('Island'),
    );
    g.act(0).pass();
    g.act(1).cast(BLUE_WASH.name, { targets: ['monk'], pay: true });
    g.passAll();
    g.expect.derived('monk', { colors: ['U'] });
    tapMonk(g, FOREST);
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Weaver Prime');
    g.expect.derived('monk', { colors: ['U'] });
    g.expect.pt('monk', 4, 4);
    expect(viewOf(g, 'monk').manaCost).toEqual(['1', 'G']);
  });
});

describe("copies take the half the copy's own status picks (CR 707.2, 707.3, 110.5)", () => {
  test('a token copy of a flipped permanent is the unflipped top half (with three seats)', () => {
    const g = table(
      (b) =>
        b
          .battlefield(MONK.name, { label: 'monk', flipped: true })
          .battlefield('Mountain')
          .hand(TWIN.name),
      (b) => b,
      3,
    );
    g.act(0).cast(TWIN.name, { targets: ['monk'], pay: true });
    g.passAll();
    const copy = tokenOf(g);
    expect(copy.flipped).toBeUndefined();
    const v = viewById(g, copy.id);
    expect(v.name).toBe('SYNTHETIC Garden Monk');
    expect(v.flipped).toBeUndefined();
    expect(v.supertypes).toEqual([]);
    expect(v.power).toBe(2);
    expect(v.colors).toEqual(['G']);
    // The original stays flipped.
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Weaver Prime');
    expect(g.object('monk').flipped).toBe(true);
    g.expect.invariants();
  });

  test('the token copy has both halves: its own flip makes it the bottom half; the original does not change', () => {
    const g = table((b) =>
      b
        .battlefield(CUB.name, { label: 'cub', flipped: true })
        .battlefield('Mountain', 'Mountain', 'Mountain')
        .hand(TWIN.name),
    );
    g.act(0).cast(TWIN.name, { targets: ['cub'], pay: true });
    g.passAll();
    const token = tokenOf(g);
    const before = viewById(g, token.id);
    expect(before.name).toBe('SYNTHETIC Ember Cub');
    expect([before.power, before.toughness]).toEqual([1, 1]);
    g.act(0).activate(token.id, { pay: true });
    g.passAll();
    const after = viewById(g, token.id);
    expect(after.flipped).toBe(true);
    expect(after.name).toBe('SYNTHETIC Ember Drake');
    expect(after.power).toBe(4);
    expect(viewOf(g, 'cub').name).toBe('SYNTHETIC Ember Drake');
    expect(flips(g)).toHaveLength(1);
  });

  test('a permanent that enters as a copy of a flipped permanent is the unflipped top half', () => {
    const g = table((b) =>
      b
        .battlefield(MONK.name, { label: 'monk', flipped: true })
        .battlefield('Island', 'Island')
        .hand(CLONE.name),
    );
    g.act(0).cast(CLONE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('monk');
    const clone = g.object(CLONE.name);
    expect(clone.flipped).toBeUndefined();
    const v = viewById(g, clone.id);
    expect(v.name).toBe('SYNTHETIC Garden Monk');
    expect(v.flipped).toBeUndefined();
    expect(v.power).toBe(2);
    expect(g.object('monk').flipped).toBe(true);
  });

  test('CR 707.3: a flipped permanent that becomes a copy of an unflipped flip card has the bottom half of that card', () => {
    const g = table((b) =>
      b
        .battlefield(CUB.name, { label: 'cub', flipped: true })
        .battlefield(MONK.name, { label: 'monk' })
        .battlefield('Island', 'Island')
        .hand('SYNTHETIC Doppel Shift'),
    );
    g.act(0).cast('SYNTHETIC Doppel Shift', { targets: ['cub', 'monk'], pay: true });
    g.passAll();
    expect(g.object('cub').flipped).toBe(true); // CR 110.5c
    const v = viewOf(g, 'cub');
    expect(v.name).toBe('SYNTHETIC Weaver Prime');
    expect(v.power).toBe(3);
    expect(v.supertypes).toEqual(['legendary']);
    // The original is still the unflipped top half.
    expect(viewOf(g, 'monk').name).toBe('SYNTHETIC Garden Monk');
    expect(viewOf(g, 'monk').flipped).toBeUndefined();
  });

  test('CR 110.5c: a flipped permanent that becomes a copy of a card that is not a flip card keeps the status', () => {
    const g = table((b) =>
      b
        .battlefield(CUB.name, { label: 'cub', flipped: true })
        .battlefield('Grizzly Bears', { label: 'bears' })
        .battlefield('Island', 'Island')
        .hand('SYNTHETIC Doppel Shift'),
    );
    g.act(0).cast('SYNTHETIC Doppel Shift', { targets: ['cub', 'bears'], pay: true });
    g.passAll();
    expect(g.object('cub').flipped).toBe(true);
    const v = viewOf(g, 'cub');
    expect(v.name).toBe('Grizzly Bears');
    expect([v.power, v.toughness]).toEqual([2, 2]);
    expect(v.flipped).toBe(true); // the status stays where it means nothing
  });

  test('an unflipped permanent that becomes a copy of an unflipped flip card has its top half, and flips into the bottom half it copied', () => {
    const g = table((b) =>
      b
        .battlefield('Grizzly Bears', { label: 'bears' })
        .battlefield(CUB.name, { label: 'cub' })
        .battlefield('Island', 'Island', 'Mountain')
        .hand('SYNTHETIC Doppel Shift'),
    );
    g.act(0).cast('SYNTHETIC Doppel Shift', { targets: ['bears', 'cub'], pay: true });
    g.passAll();
    expect(viewOf(g, 'bears').name).toBe('SYNTHETIC Ember Cub');
    g.act(0).activate('bears', { pay: true });
    g.passAll();
    expect(viewOf(g, 'bears').name).toBe('SYNTHETIC Ember Drake');
    expect(g.object('bears').flipped).toBe(true);
    expect(viewOf(g, 'cub').name).toBe('SYNTHETIC Ember Cub');
    expect(g.object('cub').flipped).toBeUndefined();
  });
});

describe('copy exceptions apply to both halves (CR 707.9, 110.5c)', () => {
  test('a copy of a flipped permanent "except it isn\'t legendary and has flying" has both in both halves', () => {
    const g = table((b) =>
      b
        .battlefield(MONK.name, { label: 'monk', flipped: true })
        .battlefield('Mountain')
        .hand(GROUP_COPY.name),
    );
    g.act(0).cast(GROUP_COPY.name, { targets: ['monk'], pay: true });
    g.passAll();
    const token = tokenOf(g).token;
    // The original's bottom half is legendary and without flying; the token's copiable values of both halves are changed.
    expect(token?.characteristics.supertypes).toEqual([]);
    expect(token?.abilities.some((a) => a.kind === 'keyword')).toBe(true);
    expect(token?.flip?.characteristics.name).toBe('SYNTHETIC Weaver Prime');
    expect(token?.flip?.characteristics.supertypes).toEqual([]);
    expect(token?.flip?.abilities.some((a) => a.kind === 'keyword')).toBe(true);
    expect(g.object('monk').flipped).toBe(true);
    expect(viewOf(g, 'monk').supertypes).toEqual(['legendary']);
  });

  test('an enters-as-copy with "legendary and haste" is legendary with haste in both halves', () => {
    const g = table((b) =>
      b
        .battlefield(CUB.name, { label: 'cub' })
        .battlefield('Island', 'Island', 'Mountain')
        .hand(CLONE_HASTE.name),
    );
    g.act(0).cast(CLONE_HASTE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('cub');
    const clone = g.object(CLONE_HASTE.name);
    expect(viewById(g, clone.id).name).toBe('SYNTHETIC Ember Cub');
    g.expect.derived(CLONE_HASTE.name, { supertypes: ['legendary'], keywords: ['haste'] });
    g.act(0).activate(clone.id, { pay: true });
    g.passAll();
    expect(viewById(g, clone.id).name).toBe('SYNTHETIC Ember Drake');
    g.expect.derived(CLONE_HASTE.name, {
      supertypes: ['legendary'],
      keywords: ['haste', 'flying'],
    });
  });

  test('a token copy that is an artifact in addition to its other types is one in both halves', () => {
    const g = table((b) =>
      b
        .battlefield(CUB.name, { label: 'cub' })
        .battlefield('Mountain', 'Mountain', 'Mountain')
        .hand(TWIN_ART.name),
    );
    g.act(0).cast(TWIN_ART.name, { targets: ['cub'], pay: true });
    g.passAll();
    const token = tokenOf(g);
    const top = viewById(g, token.id);
    expect(top.name).toBe('SYNTHETIC Ember Cub');
    expect(top.types).toEqual(['creature', 'artifact']);
    g.act(0).activate(token.id, { pay: true });
    g.passAll();
    const bottom = viewById(g, token.id);
    expect(bottom.name).toBe('SYNTHETIC Ember Drake');
    expect(bottom.types).toEqual(['creature', 'artifact']);
    expect(bottom.power).toBe(4);
  });

  test('a copy effect "becomes a copy ..., except it is an artifact" is one in both halves', () => {
    const exception: Ability = {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['U'] }],
      effect: {
        kind: 'becomeCopy',
        objects: THIS,
        of: { kind: 'target', id: 't1' },
        duration: 'permanent',
        addTypes: ['artifact'],
      },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], other: true },
          },
        },
      ],
    } as never;
    const shifter = solo(
      'SYNTHETIC Artifact Shifter',
      face({
        name: 'SYNTHETIC Artifact Shifter',
        manaCost: ['1'],
        types: ['creature'],
        power: 1,
        toughness: 1,
        abilities: [exception],
      }),
    );
    const g = scenario();
    for (const def of [...ALL, shifter]) g.define(def);
    const built = g
      .seat(0)
      .battlefield(shifter.name, { label: 'shifter' })
      .battlefield(CUB.name, { label: 'cub' })
      .battlefield('Island', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    built.act(0).activate('shifter', { pay: true, targets: ['cub'] });
    built.passAll();
    const top = viewOf(built, 'shifter');
    expect(top.name).toBe('SYNTHETIC Ember Cub');
    expect(top.types).toEqual(['creature', 'artifact']);
    // The copy has the "{R}: flip" of the top half; flipped, it is the bottom half that is an artifact too.
    built.act(0).activate('shifter', { pay: true });
    built.passAll();
    const bottom = viewOf(built, 'shifter');
    expect(bottom.name).toBe('SYNTHETIC Ember Drake');
    expect(bottom.types).toEqual(['creature', 'artifact']);
  });
});

describe("status is the permanent's own (CR 110.5c)", () => {
  test('a change of control keeps the status', () => {
    const g = table(
      (b) => b.battlefield(MONK.name, { label: 'monk', flipped: true }),
      (b) => b.hand('SYNTHETIC Snatch Creature').battlefield('Mountain', 'Mountain'),
      2,
      1,
    );
    g.act(1).cast('SYNTHETIC Snatch Creature', { targets: ['monk'], pay: true });
    g.passAll();
    expect(g.object('monk').flipped).toBe(true);
    const v = g.view(1).battlefield.find((o) => o.id === g.id('monk'));
    expect(v?.controller).toBe(1);
    expect(v?.name).toBe('SYNTHETIC Weaver Prime');
    expect(v?.flipped).toBe(true);
  });

  test('phasing out keeps the status', () => {
    const g = table((b) =>
      b
        .battlefield(MONK.name, { label: 'monk', flipped: true })
        .hand(FADE.name)
        .battlefield('Island'),
    );
    g.act(0).cast(FADE.name, { targets: ['monk'], pay: true });
    g.passAll();
    expect(g.object('monk').zone).toBe('phased');
    expect(g.object('monk').flipped).toBe(true);
    g.expect.invariants();
  });
});

describe('a merged permanent with a flip component (CR 730.2h)', () => {
  const merged = (flipped: boolean) =>
    table((b) =>
      b.battlefield(FLYER.name, { label: 'bear' }).battlefield(MONK.name, {
        label: 'top',
        merged: ['bear'],
        ...(flipped ? { flipped: true as const } : {}),
      }),
    );

  test('unflipped it has the top half of the flip card', () => {
    const g = merged(false);
    const v = viewOf(g, 'top');
    expect(v.name).toBe('SYNTHETIC Garden Monk');
    expect([v.power, v.toughness]).toEqual([2, 1]);
    expect(v.flipped).toBeUndefined();
    g.expect.derived('top', { keywords: ['flying'] });
  });

  test("flipped, the flip card component uses its alternative characteristics; the other component's abilities stay", () => {
    const g = merged(true);
    const v = viewOf(g, 'top');
    expect(v.name).toBe('SYNTHETIC Weaver Prime');
    expect([v.power, v.toughness]).toEqual([3, 3]);
    expect(v.supertypes).toEqual(['legendary']);
    expect(v.flipped).toBe(true);
    expect(v.colors).toEqual(['G']);
    // Mutate gives the merged permanent the abilities of every component (CR 702.140e): the flyer's flying stays, and the bottom half's ability replaces the top half's.
    g.expect.derived('top', { keywords: ['flying'] });
    expect(
      derive(g.state, g.object('top'))
        .abilities.map((a) => a.kind)
        .sort(),
    ).toEqual(['activated', 'keyword']);
  });
});

describe('the printed face and the invariant of the status', () => {
  test('the printed face of a flipped permanent of a flip card is its bottom half; anything else is the face that is up', () => {
    const g = monkTable(0, { flipped: true });
    const obj = g.object('monk');
    expect(printedFaceOf(MONK, obj)?.name).toBe('SYNTHETIC Weaver Prime');
    const { flipped: _status, ...unflipped } = obj;
    expect(printedFaceOf(MONK, unflipped)?.name).toBe('SYNTHETIC Garden Monk');
    // A flipped status on an object in a hand is no status (CR 110.5d, 400.7): the top half.
    expect(printedFaceOf(MONK, { ...obj, zone: 'hand' })?.name).toBe('SYNTHETIC Garden Monk');
  });

  test('a flipped object that is not a permanent is a broken state (CR 110.5d)', () => {
    const g = monkTable(0, { flipped: true });
    expect(checkInvariants(g.state)).toEqual([]);
    const obj = g.object('monk');
    const broken = {
      ...g.state,
      battlefield: g.state.battlefield.filter((id) => id !== obj.id),
      objects: { ...g.state.objects, [obj.id]: { ...obj, zone: 'exile' as const } },
      exile: [...g.state.exile, obj.id],
    };
    expect(checkInvariants(broken).join('\n')).toContain('flipped');
  });
});
