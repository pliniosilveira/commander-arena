// Crew given to permanents and Vehicles that copy or enchant something else (the Buckle Up deck, issue 176): "Vehicles you control have crew 2" (a static `grantKeyword` of `crew`),
// "Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types" (an Aura: `setTypes` and `grantKeyword` of `crew`) and "You may have ~ enter as a copy
// of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types" (`entersAsCopy` with `setTypes`, `addSubtypes` and `gains`).
// Pins: CR 702.122a (Crew), 613.1d and 205.1a (a type-changing effect of layer 4 replaces the card types, and the subtypes of a type that is lost go with it), 613.1f (a granted
// ability of layer 6), 301.7 (a Vehicle is no creature until it is crewed), 707.9b (an exception of a copy effect is a copiable value), 614.12 (enters as a copy).
// Cards are SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { choosePermanentDecision } from './pending-helpers';

const WAGON = 'SYNTHETIC Test Wagon';
const LORD = 'SYNTHETIC Crew Lord';
const AURA = 'SYNTHETIC Vehicle Aura';
const MECH = 'SYNTHETIC Copy Mech';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FOREST = 'Forest';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

const crew = (power: number): Ability => ({ kind: 'keyword', keyword: { kind: 'crew', power } });

/** An artifact Vehicle 4/4 with no crew ability of its own: only what another card gives it lets it be crewed. */
const wagon: CardDefinition = singleFace({
  name: WAGON,
  manaCost: ['3'],
  types: ['artifact'],
  subtypes: ['Vehicle'],
  colors: [],
  colorIdentity: [],
  power: 4,
  toughness: 4,
  oracleText: 'Test vehicle.',
});

/** "Vehicles you control have crew 2." */
const lord: CardDefinition = singleFace({
  name: LORD,
  manaCost: ['1', 'W', 'U'],
  types: ['creature'],
  subtypes: ['Moonfolk'],
  colors: ['W', 'U'],
  colorIdentity: ['W', 'U'],
  power: 2,
  toughness: 4,
  oracleText: 'Vehicles you control have crew 2.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'filter', filter: { subtypes: ['Vehicle'], controller: 'you' } },
        keyword: { kind: 'crew', power: 2 },
      },
    },
  ],
});

/** "Flash. Enchant creature or Vehicle. Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types." */
const aura: CardDefinition = singleFace({
  name: AURA,
  manaCost: ['W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Flash. Enchant creature or Vehicle. Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flash' } },
    {
      kind: 'keyword',
      keyword: {
        kind: 'enchant',
        filter: { anyOf: [{ types: ['creature'] }, { subtypes: ['Vehicle'] }] },
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'setTypes',
        subject: { kind: 'attached' },
        types: ['artifact'],
        subtypes: ['Vehicle'],
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached' },
        keyword: { kind: 'crew', power: 5 },
      },
    },
  ] as Ability[],
});

/** "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types." */
const mech: CardDefinition = singleFace({
  name: MECH,
  manaCost: ['1', 'U'],
  types: ['artifact'],
  subtypes: ['Vehicle'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 3,
  toughness: 1,
  oracleText:
    "You may have this Vehicle enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types. Crew 3",
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'], controller: 'opponent' },
        optional: true,
        duration: 'permanent',
        setTypes: ['artifact'],
        addSubtypes: ['Vehicle'],
        gains: [{ kind: 'crew', power: 3 }],
      },
    },
    crew(3),
  ],
});

const defs = () =>
  [wagon, lord, aura, mech].reduce((b, card) => b.define(card), scenario({ seats: 3 }));

describe('the cards are valid', () => {
  test.each([wagon, lord, aura, mech])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('a granted crew needs a positive power; a copy sets types or adds them, not both', () => {
    const bad = (keyword: unknown): CardDefinition => ({
      ...lord,
      faces: [
        {
          ...(lord.faces[0] as (typeof lord.faces)[0]),
          abilities: [
            {
              kind: 'static',
              static: {
                kind: 'grantKeyword',
                subject: { kind: 'filter', filter: { subtypes: ['Vehicle'] } },
                keyword,
              },
            },
          ] as never,
        },
      ],
    });
    expect(validateCard(bad({ kind: 'crew', power: 0 })).length).toBeGreaterThan(0);
    expect(validateCard(bad({ kind: 'crew', power: 2 }))).toEqual([]);
    const both = (extra: Record<string, unknown>): CardDefinition => {
      const face = mech.faces[0] as (typeof mech.faces)[0];
      const [rule, ...rest] = face.abilities;
      return {
        ...mech,
        faces: [
          {
            ...face,
            abilities: [
              {
                kind: 'replacement',
                replacement: { ...(rule as { replacement: object }).replacement, ...extra },
              },
              ...rest,
            ] as never,
          },
        ],
      };
    };
    expect(validateCard(both({ addTypes: ['artifact'] })).length).toBeGreaterThan(0);
    expect(validateCard(both({ setTypes: [] })).length).toBeGreaterThan(0);
    // A land type does not fit a copy that is only an artifact.
    expect(validateCard(both({ addSubtypes: ['Forest'] })).length).toBeGreaterThan(0);
  });
});

describe('"Vehicles you control have crew 2" (CR 702.122a, 613.1f)', () => {
  const lordGame = () =>
    defs()
      .seat(0)
      .library(...FILLER)
      .battlefield(WAGON, LORD, BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(WAGON)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('without the Lord a Vehicle with no crew ability of its own has none to activate', () => {
    const g = defs()
      .seat(0)
      .library(...FILLER)
      .battlefield(WAGON, BEARS)
      .seat(1)
      .seat(2)
      .at('precombatMain')
      .build();
    g.expect.derived(WAGON, { keywords: [] });
    expect(g.legalActions(0).some((a) => a.kind === 'activateAbility')).toBe(false);
  });

  test('my Vehicle has crew 2 and a creature with 2 power crews it; it becomes an artifact creature', () => {
    const g = lordGame();
    g.expect.derived(`${WAGON}[0]`, { keywords: ['crew'] });
    g.act(0).activate(`${WAGON}[0]`);
    const d = choosePermanentDecision(g);
    expect(d.purpose).toBe('crew');
    expect(d.min).toBe(1);
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.derived(`${WAGON}[0]`, { types: ['artifact', 'creature'] });
    g.expect.pt(`${WAGON}[0]`, 4, 4);
    g.expect.invariants();
  });

  test('the crew cost is 2: the Lord (power 2) crews alone, and a creature with power 1 does not', () => {
    const g = defs()
      .seat(0)
      .library(...FILLER)
      .battlefield(WAGON, LORD)
      .seat(1)
      .seat(2)
      .at('precombatMain')
      .build();
    g.act(0).activate(WAGON);
    g.expect.tapped(LORD);
    const weak = defs()
      .seat(0)
      .library(...FILLER)
      .battlefield(WAGON, LORD, 'SYNTHETIC Vanilla 1/1')
      .seat(1)
      .seat(2)
      .at('precombatMain')
      .build();
    weak.act(0).activate(WAGON);
    weak.expect.pending('choosePermanent', 0);
    expect(choosePermanentDecision(weak).minTotalPower).toBe(2);
  });

  test('a Vehicle of an opponent does not get it, whoever the opponent is (three players)', () => {
    const g = lordGame();
    g.expect.derived(`${WAGON}[1]`, { keywords: [] });
  });

  test('the grant ends with the Lord: when it dies the Vehicle has no crew ability', () => {
    const g = defs()
      .seat(0)
      .library(...FILLER)
      .hand('Murder')
      .battlefield(WAGON, LORD, 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .seat(2)
      .at('precombatMain')
      .build();
    g.expect.derived(WAGON, { keywords: ['crew'] });
    g.act(0).cast('Murder', { targets: [LORD], pay: true });
    g.passAll();
    g.expect.zone(LORD, 'graveyard', { seat: 0 });
    g.expect.derived(WAGON, { keywords: [] });
  });
});

describe('"Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types" (CR 613.1d, 613.1f)', () => {
  const auraGame = (target: string) =>
    defs()
      .seat(0)
      .library(...FILLER)
      .battlefield(WAGON)
      .battlefield(ANGEL)
      .battlefield(BEARS)
      .battlefield(AURA, { attachedTo: target })
      .seat(1)
      .seat(2)
      .at('precombatMain')
      .build();

  test('an enchanted creature is no creature: an artifact Vehicle with crew, and its creature types are gone', () => {
    const g = auraGame(ANGEL);
    g.expect.derived(ANGEL, {
      types: ['artifact'],
      subtypes: ['Vehicle'],
      keywords: ['flying', 'vigilance', 'crew'],
    });
  });

  test('crew 5: the Bears (2 power) and a Vehicle that is no creature cannot pay it', () => {
    const g = auraGame(ANGEL);
    // The engine refuses a crew it cannot pay: the Bears have 2 power and the Wagon is no creature.
    expect(g.act(0).try.activate(ANGEL).ok).toBe(false);
  });

  test('crewed, the Angel is an artifact creature until end of turn with its own power and toughness (CR 301.7b)', () => {
    const g = defs()
      .seat(0)
      .library(...FILLER)
      .battlefield(ANGEL)
      .battlefield(BEARS)
      .battlefield('SYNTHETIC Vanilla 5/5')
      .battlefield(AURA, { attachedTo: ANGEL })
      .seat(1)
      .seat(2)
      .at('precombatMain')
      .build();
    g.act(0).activate(ANGEL);
    g.act(0).choosePermanents('SYNTHETIC Vanilla 5/5');
    g.passAll();
    g.expect.derived(ANGEL, { types: ['artifact', 'creature'], subtypes: ['Vehicle'] });
    g.expect.pt(ANGEL, 4, 4);
    g.expect.invariants();
  });

  test('a Vehicle it enchants has the crew 5 as well as its own', () => {
    const g = auraGame(WAGON);
    g.expect.derived(WAGON, { types: ['artifact'], subtypes: ['Vehicle'], keywords: ['crew'] });
  });
});

describe('"enter as a copy of a creature an opponent controls ... Vehicle artifact with crew 3" (CR 614.12, 707.9b)', () => {
  const mechGame = () =>
    defs()
      .seat(0)
      .library(...FILLER)
      .hand(MECH)
      .battlefield(FOREST, 'Island')
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL)
      .seat(2)
      .library(...FILLER)
      .battlefield('Llanowar Elves')
      .at('precombatMain')
      .build();

  const cast = (g: ScenarioGame) => {
    g.act(0).cast(MECH, { pay: true });
    g.passAll();
    return g.state.pending;
  };

  test('only creatures of opponents are offered, those of every opponent', () => {
    const g = mechGame();
    const d = cast(g);
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.purpose).toBe('entersCopy');
    expect(d.min).toBe(0);
    expect([...d.legal].sort()).toEqual([g.id(ANGEL), g.id('Llanowar Elves')].sort());
  });

  test('copying the Angel: a Vehicle artifact that is no creature and no Angel, with flying and crew 3', () => {
    const g = mechGame();
    cast(g);
    g.act(0).choosePermanents(g.id(ANGEL));
    const copy = g.find({ name: ANGEL, zone: 'battlefield', seat: 0 });
    expect(copy).toHaveLength(1);
    g.expect.derived(copy[0]?.id as string, {
      types: ['artifact'],
      subtypes: ['Vehicle'],
      keywords: ['flying', 'vigilance', 'crew'],
    });
    g.expect.invariants();
  });

  test('crewed by 3 power it is an artifact creature with the Angel power and toughness (CR 301.7b)', () => {
    const g = defs()
      .seat(0)
      .library(...FILLER)
      .hand(MECH)
      .battlefield(FOREST, 'Island', 'SYNTHETIC Vanilla 3/3')
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL)
      .seat(2)
      .at('precombatMain')
      .build();
    cast(g);
    g.act(0).choosePermanents(g.id(ANGEL));
    const copy = g.find({ name: ANGEL, zone: 'battlefield', seat: 0 })[0]?.id as string;
    g.act(0).activate(copy);
    g.passAll();
    g.expect.derived(copy, { types: ['artifact', 'creature'], subtypes: ['Vehicle'] });
    g.expect.pt(copy, 4, 4);
    g.expect.invariants();
  });

  test('a creature with a creature type loses it: a copy of a Bear is not a Bear', () => {
    const g = defs()
      .seat(0)
      .library(...FILLER)
      .hand(MECH)
      .battlefield(FOREST, 'Island')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(2)
      .at('precombatMain')
      .build();
    cast(g);
    g.act(0).choosePermanents(g.id(BEARS));
    const copy = g.find({ name: BEARS, zone: 'battlefield', seat: 0 })[0]?.id as string;
    g.expect.derived(copy, { types: ['artifact'], subtypes: ['Vehicle'] });
    expect(derive(g.state, g.object(copy)).power).toBeNull();
  });

  test('declining the copy: it enters as itself, a Vehicle with crew 3', () => {
    const g = mechGame();
    cast(g);
    g.act(0).choosePermanents();
    g.expect.derived(MECH, { types: ['artifact'], subtypes: ['Vehicle'], keywords: ['crew'] });
  });
});
