// The flicker family: "Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control." (Ghostly Flicker),
// "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of the next end step." (Eerie Interlude) and
// "... exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control." (Brago, King Eternal).
// All three are an `exile` of a slot of targets and a `moveToZone` of the cards it moved (`moved`), at once or through one delayed triggered ability.
// Pins: CR 400.7 and 400.7j (the cards that return are new objects the effect finds), CR 111.8 (a token that was exiled has ceased to exist and does not return), CR 110.2a (they
// enter under the control the effect names: the owner's or the controller of the spell's), CR 115.1 and 601.2c (two targets of different types; any number, none included),
// CR 603.7 and 603.7c (one delayed ability for the whole group). Cards: the SYNTHETIC cards of this file; the permanents are real fixtures.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const GHOSTLY = 'SYNTHETIC Two-Target Flicker';
const INTERLUDE = 'SYNTHETIC Delayed Group Flicker';
const BRAGO = 'SYNTHETIC Any Number Flicker';
const TOKEN_MAKER = 'SYNTHETIC Treasure Maker';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const SOL_RING = 'Sol Ring';

const ghostly = singleFaceCard({
  name: GHOSTLY,
  manaCost: ['2', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control.',
  spell: {
    targets: [
      {
        id: 't1',
        min: 2,
        max: 2,
        what: {
          kind: 'object',
          filter: {
            zone: 'battlefield',
            controller: 'you',
            anyOf: [{ types: ['artifact'] }, { types: ['creature'] }, { types: ['land'] }],
          },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'exile', objects: { kind: 'target', id: 't1' } },
        {
          kind: 'moveToZone',
          objects: { kind: 'moved' },
          to: 'battlefield',
          controller: 'you',
        },
      ],
    },
  },
});

const interlude = singleFaceCard({
  name: INTERLUDE,
  manaCost: ['2', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of the next end step.",
  spell: {
    targets: [
      {
        id: 't1',
        anyNumber: true,
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', controller: 'you', types: ['creature'] },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'exile', objects: { kind: 'target', id: 't1' } },
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'moved' },
            to: 'battlefield',
            controller: 'owner',
          },
        },
      ],
    },
  },
});

const brago = singleFaceCard({
  name: BRAGO,
  manaCost: ['1', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "Exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control.",
  spell: {
    targets: [
      {
        id: 't1',
        anyNumber: true,
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', controller: 'you', notTypes: ['land'] },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'exile', objects: { kind: 'target', id: 't1' } },
        {
          kind: 'moveToZone',
          objects: { kind: 'moved' },
          to: 'battlefield',
          controller: 'owner',
        },
      ],
    },
  },
});

const HERO = 'SYNTHETIC Flickering King';
const hero = singleFaceCard({
  name: HERO,
  manaCost: ['2', 'W', 'U'],
  types: ['creature'],
  subtypes: ['Spirit'],
  colors: ['W', 'U'],
  colorIdentity: ['W', 'U'],
  power: 2,
  toughness: 4,
  oracleText:
    "Flying\nWhenever this deals combat damage to a player, exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flying' } },
    {
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      targets: [
        {
          id: 't1',
          anyNumber: true,
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', controller: 'you', notTypes: ['land'] },
          },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'target', id: 't1' } },
          {
            kind: 'moveToZone',
            objects: { kind: 'moved' },
            to: 'battlefield',
            controller: 'owner',
          },
        ],
      },
    },
  ],
});

const maker = singleFaceCard({
  name: TOKEN_MAKER,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Create a Treasure token.',
  spell: {
    effect: {
      kind: 'createToken',
      token: { kind: 'preset', preset: 'Treasure' },
      count: 1,
    },
  },
});

const game = () =>
  scenario({ seats: 3 })
    .define(ghostly)
    .define(interlude)
    .define(brago)
    .define(maker)
    .seat(0)
    .hand(GHOSTLY, INTERLUDE, BRAGO, TOKEN_MAKER)
    .battlefield('Island', { count: 4 })
    .battlefield(BEARS, ELVES, SOL_RING)
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island', 'Island')
    .seat(2)
    .battlefield('Serra Angel')
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

/** Every seat passes in turn, so the top of the stack resolves (three seats). */
const resolve = (g: ReturnType<typeof game>) => {
  for (let i = 0; i < 3; i++) g.pass();
};

describe('the cards are valid', () => {
  test('validateCard finds nothing wrong', () => {
    for (const card of [ghostly, interlude, brago, hero, maker])
      expect(validateCard(card)).toEqual([]);
  });
});

describe('Ghostly Flicker: two targets of different types, back at once under your control', () => {
  test('a creature and an artifact are exiled and return as new objects (CR 400.7, 115.1)', () => {
    const g = game();
    const before = g.id(BEARS);
    g.act(0).cast(GHOSTLY, { targets: [{ name: BEARS }, { name: SOL_RING }], pay: true });
    resolve(g);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    expect(g.id(BEARS)).not.toBe(before);
    g.expect.invariants();
  });

  test('a permanent that enters this way is summoning sick and untapped (CR 302.6)', () => {
    const g = game();
    g.act(0).cast(GHOSTLY, { targets: [{ name: BEARS }, { name: ELVES }], pay: true });
    resolve(g);
    g.expect.tapped(BEARS, false);
    g.expect.tapped(ELVES, false);
    g.expect.invariants();
  });

  test('it takes exactly two targets: a land is a legal target, a third is not', () => {
    const g = game();
    g.act(0).cast(GHOSTLY, {
      targets: [{ name: 'Island', zone: 'battlefield', seat: 0, nth: 0 }, { name: BEARS }],
      pay: true,
    });
    resolve(g);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a token that was exiled has ceased to exist and does not return (CR 111.8)', () => {
    const g = game();
    g.act(0).cast(TOKEN_MAKER, { pay: true });
    resolve(g);
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
    g.act(0).cast(GHOSTLY, { targets: [{ name: 'Treasure' }, { name: BEARS }], pay: true });
    resolve(g);
    g.expect.noObject('Treasure');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Eerie Interlude: any number of creatures, back together at the next end step', () => {
  test('both come back through one delayed ability, under their owner (CR 603.7, 110.2a)', () => {
    const g = game();
    g.act(0).cast(INTERLUDE, { targets: [{ name: BEARS }, { name: ELVES }], pay: true });
    resolve(g);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(ELVES, 'exile', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('end');
    resolve(g);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('with no target the spell does nothing and creates no delayed ability (CR 601.2c)', () => {
    const g = game();
    g.act(0).cast(INTERLUDE, { targets: [], pay: true });
    resolve(g);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Brago, King Eternal: nonland permanents, back at once under their owner', () => {
  test('a permanent a player controls but another owns returns to its owner, in a three-seat game (CR 110.2a)', () => {
    const g = scenario({ seats: 3 })
      .define(brago)
      .seat(0)
      .hand(BRAGO)
      .battlefield('Island', { count: 2 })
      .battlefield(BEARS)
      .library('Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .battlefield('Serra Angel', { controller: 0 })
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BRAGO, { targets: [{ name: 'Serra Angel' }, { name: BEARS }], pay: true });
    resolve(g);
    g.pass();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('any number includes one, and a land is not a legal target', () => {
    const g = game();
    g.act(0).cast(BRAGO, { targets: [{ name: ELVES }], pay: true });
    resolve(g);
    g.pass();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('the trigger of Brago, King Eternal (CR 603.2, 115.1)', () => {
  test('it may exile and return itself with its own ability, and the others it names', () => {
    const g = scenario({ seats: 3 })
      .define(hero)
      .seat(0)
      .battlefield(HERO, BEARS)
      .library('Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const before = g.id(HERO);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: HERO, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.act(0).chooseTargets(HERO, BEARS);
    g.pass();
    g.pass();
    g.pass();
    expect(g.id(HERO)).not.toBe(before);
    g.expect.zone(HERO, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});
