// "If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent instead." and
// "If you would get one or more counters, you get that many plus one of each of those kinds of counters instead." (Winding Constrictor): `countersPlus` with no counter named
// (every kind) and `playerCountersPlus`. Pins: CR 614.1a (a replacement effect with "instead"), CR 122.6 (counters put on an object by an effect and as it enters), CR 122.1 (counters a
// player has: poison, energy, experience, rad), CR 614.5 (each effect applies once to one event, so two Constrictors add two), CR 614.12 (a permanent entering is read as it would be
// on the battlefield; the Constrictor ruling of 2017-02-09: its effect can't apply to itself or to a permanent entering with it), CR 616.1 (the order of an addition and a doubling),
// CR 701.34a (proliferate), CR 120.3b (infect damage gives poison counters), CR 702.164c (toxic). Four seats; cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const ARTIFACT_OR_CREATURE = {
  anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
  controller: 'you',
} as const;

const constrictorAbilities: readonly Ability[] = [
  {
    kind: 'replacement',
    replacement: { kind: 'countersPlus', what: ARTIFACT_OR_CREATURE, extra: 1 },
  },
  { kind: 'replacement', replacement: { kind: 'playerCountersPlus', extra: 1 } },
];

const creature = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['B', 'G'],
    types: ['creature'],
    colors: ['B', 'G'],
    colorIdentity: ['B', 'G'],
    power: 2,
    toughness: 3,
    oracleText: 'test',
    abilities,
  });

const sorcery = (
  name: string,
  effect: Effect,
  targets?: NonNullable<CardDefinition['faces'][number]['spell']>['targets'],
): CardDefinition =>
  singleFace({
    name,
    manaCost: ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'test',
    spell: { effect, ...(targets === undefined ? {} : { targets }) },
  });

const CONSTRICTOR = 'SYNTHETIC Winding Snake'; // both effects
const SECOND = 'SYNTHETIC Winding Snake Two'; // both effects again
const DOUBLER = 'SYNTHETIC Branching Growth'; // twice that many +1/+1 counters on a creature you control
const SELF_GROWER = 'SYNTHETIC Winding Grower'; // both effects, and enters with two +1/+1 counters
const TWO_KINDS = 'SYNTHETIC Two Kinds Beast'; // enters with a +1/+1 counter and a charge counter
const CHARGE = 'SYNTHETIC Charge Rite'; // two charge counters on target artifact
const GROW = 'SYNTHETIC Growth Rite'; // two +1/+1 counters on target creature
const LAND_CHARGE = 'SYNTHETIC Land Charge Rite'; // two charge counters on target land
const POISON = 'SYNTHETIC Poison Rite'; // you get two poison counters
const EXPERIENCE = 'SYNTHETIC Experience Rite'; // you get two experience counters
const RAD = 'SYNTHETIC Rad Rite'; // you get two rad counters
const SPARK = 'SYNTHETIC Spark Rite'; // you get two energy
const POISON_ALL = 'SYNTHETIC Poison Everyone'; // each player gets two poison counters
const AMPLIFY = 'SYNTHETIC Amplify Counters'; // double the number of each kind of counter you have
const SPREAD = 'SYNTHETIC Spreading Growth'; // proliferate
const ARTIFACT = 'SYNTHETIC Relic';
const INFECT = 'SYNTHETIC Infect Bear';

const target = (types: 'artifact' | 'creature' | 'land') =>
  [
    { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: [types] } } },
  ] as const;
const onTarget = (counter: string, count: number): Effect => ({
  kind: 'addCounters',
  objects: { kind: 'target', id: 't1' },
  counter,
  count,
});
const gets = (kind: 'givePoison' | 'gainExperience' | 'gainRad' | 'gainEnergy', player = 'you') =>
  ({ kind, player: { kind: player }, amount: 2 }) as Effect;

const DEFINED = [
  creature(CONSTRICTOR, constrictorAbilities),
  creature(SECOND, constrictorAbilities),
  singleFace({
    name: DOUBLER,
    manaCost: ['2', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'test',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'countersDouble',
          what: { types: ['creature'], controller: 'you' },
          counter: '+1/+1',
        },
      },
    ],
  }),
  creature(SELF_GROWER, [
    ...constrictorAbilities,
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 2 },
    },
  ]),
  creature(TWO_KINDS, [
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 1 },
    },
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: 'charge', count: 1 },
    },
  ]),
  singleFace({
    name: ARTIFACT,
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities: [],
  }),
  creature('SYNTHETIC Plain Snake', []),
  sorcery(CHARGE, onTarget('charge', 2), target('artifact')),
  sorcery(GROW, onTarget('+1/+1', 2), target('creature')),
  sorcery(LAND_CHARGE, onTarget('charge', 2), target('land')),
  sorcery(POISON, gets('givePoison')),
  sorcery(EXPERIENCE, gets('gainExperience')),
  sorcery(RAD, gets('gainRad')),
  sorcery(SPARK, gets('gainEnergy')),
  sorcery(POISON_ALL, gets('givePoison', 'eachPlayer')),
  sorcery(AMPLIFY, { kind: 'doublePlayerCounters', player: { kind: 'you' } }),
];
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Four seats; seat 0 is on its precombat main phase with Forests. */
const table = (opts: {
  mine?: readonly string[];
  hand?: readonly string[];
  theirs?: readonly string[];
}) => {
  let b = scenario({ seats: 4 });
  for (const card of DEFINED) b = b.define(card);
  return b
    .seat(0)
    .library(...LIBRARY)
    .hand(...(opts.hand ?? []))
    .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Swamp', 'Swamp')
    .battlefield(...(opts.mine ?? []))
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...(opts.theirs ?? []))
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

type Ref =
  | string
  | {
      readonly name: string;
      readonly seat?: number;
      readonly zone?: string;
      readonly nth?: number;
    };
const cast = (g: ReturnType<typeof table>, name: string, targets?: readonly Ref[]) => {
  g.act(0).cast(name, {
    pay: true,
    ...(targets === undefined ? {} : { targets: targets as never }),
  });
  g.passAll();
};

describe('the cards are valid', () => {
  test.each(DEFINED)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('the shapes that are refused: no extra counters, a counter name that is empty', () => {
    const face = DEFINED[0]?.faces[0];
    if (face === undefined || DEFINED[0] === undefined) throw new Error('no card');
    const withRule = (rule: Record<string, unknown>) =>
      ({
        ...DEFINED[0],
        faces: [{ ...face, abilities: [{ kind: 'replacement', replacement: rule }] }],
      }) as never;
    expect(validateCard(withRule({ kind: 'playerCountersPlus', extra: 1 }))).toEqual([]);
    expect(validateCard(withRule({ kind: 'playerCountersPlus', extra: 0 }))).not.toEqual([]);
    expect(
      validateCard(
        withRule({ kind: 'countersPlus', what: ARTIFACT_OR_CREATURE, counter: '', extra: 1 }),
      ),
    ).not.toEqual([]);
  });
});

describe('"that many plus one of each of those kinds of counters" on an artifact or creature you control', () => {
  test('a kind of counter that is not +1/+1 on an artifact: two become three', () => {
    const g = table({ mine: [CONSTRICTOR, ARTIFACT], hand: [CHARGE] });
    cast(g, CHARGE, [ARTIFACT]);
    expect(g.object(ARTIFACT).counters.charge).toBe(3);
  });

  test('+1/+1 counters on a creature: two become three', () => {
    const g = table({ mine: [CONSTRICTOR], hand: [GROW] });
    cast(g, GROW, [CONSTRICTOR]);
    expect(g.object(CONSTRICTOR).counters['+1/+1']).toBe(3);
  });

  test('a land is neither an artifact nor a creature: nothing is added', () => {
    const g = table({ mine: [CONSTRICTOR], hand: [LAND_CHARGE] });
    cast(g, LAND_CHARGE, [{ name: 'Forest', zone: 'battlefield', nth: 0 }]);
    expect(g.object({ name: 'Forest', zone: 'battlefield', nth: 0 }).counters.charge).toBe(2);
  });

  test('an artifact an opponent controls is not one you control', () => {
    const g = table({ mine: [CONSTRICTOR], theirs: [ARTIFACT], hand: [CHARGE] });
    cast(g, CHARGE, [{ name: ARTIFACT, seat: 1 }]);
    expect(g.object({ name: ARTIFACT, seat: 1 }).counters.charge).toBe(2);
  });

  test('two Constrictors add two (CR 614.5: each applies once)', () => {
    const g = table({ mine: [CONSTRICTOR, SECOND], hand: [GROW] });
    cast(g, GROW, [CONSTRICTOR]);
    expect(g.object(CONSTRICTOR).counters['+1/+1']).toBe(4);
  });

  test('a creature that enters with two kinds gets one more of each kind (the ruling of 2017-02-09)', () => {
    const g = table({ mine: [CONSTRICTOR], hand: [TWO_KINDS] });
    cast(g, TWO_KINDS);
    const entered = g.object({ name: TWO_KINDS, zone: 'battlefield' });
    expect(entered.counters['+1/+1']).toBe(2);
    expect(entered.counters.charge).toBe(2);
  });

  test("its effect can't apply to itself as it enters (CR 614.12, the ruling of 2017-02-09)", () => {
    const g = table({ hand: [SELF_GROWER] });
    cast(g, SELF_GROWER);
    expect(g.object({ name: SELF_GROWER, zone: 'battlefield' }).counters['+1/+1']).toBe(2);
  });

  test('the same creature entering while another one already has the effect: one more', () => {
    const g = table({ mine: [CONSTRICTOR], hand: [SELF_GROWER] });
    cast(g, SELF_GROWER);
    expect(g.object({ name: SELF_GROWER, zone: 'battlefield' }).counters['+1/+1']).toBe(3);
  });

  test('with a doubler (CR 616.1): the engine adds first and then doubles, 2 + 1 = 3, twice that is 6', () => {
    const g = table({ mine: [CONSTRICTOR, DOUBLER], hand: [GROW] });
    cast(g, GROW, [CONSTRICTOR]);
    expect(g.object(CONSTRICTOR).counters['+1/+1']).toBe(6);
  });

  test('a creature with no such ability adds nothing', () => {
    const g = table({ mine: ['SYNTHETIC Plain Snake'], hand: [GROW] });
    cast(g, GROW, ['SYNTHETIC Plain Snake']);
    expect(g.object('SYNTHETIC Plain Snake').counters['+1/+1']).toBe(2);
  });
});

describe('"you get that many plus one of each of those kinds of counters" (counters a player gets)', () => {
  const have = (g: ReturnType<typeof table>, seat: 0 | 1, kind: string): number => {
    const s = g.state.seats[seat];
    return (s as unknown as Record<string, number | undefined>)?.[kind] ?? 0;
  };

  test.each([
    [POISON, 'poison'],
    [EXPERIENCE, 'experience'],
    [RAD, 'rad'],
    [SPARK, 'energy'],
  ] as const)('%s: two become three', (spell, kind) => {
    const g = table({ mine: [CONSTRICTOR], hand: [spell] });
    cast(g, spell);
    expect(have(g, 0, kind)).toBe(3);
  });

  test('without the effect: two stay two', () => {
    const g = table({ hand: [POISON] });
    cast(g, POISON);
    expect(have(g, 0, 'poison')).toBe(2);
  });

  test('two Constrictors: two become four', () => {
    const g = table({ mine: [CONSTRICTOR, SECOND], hand: [POISON] });
    cast(g, POISON);
    expect(have(g, 0, 'poison')).toBe(4);
  });

  test('only the controller of the effect: the opponents get the number printed', () => {
    const g = table({ mine: [CONSTRICTOR], hand: [POISON_ALL] });
    cast(g, POISON_ALL);
    expect(have(g, 0, 'poison')).toBe(3);
    expect(have(g, 1, 'poison')).toBe(2);
    expect(g.state.seats[2]?.poison).toBe(2);
    expect(g.state.seats[3]?.poison).toBe(2);
  });

  test("an opponent's Constrictor does not change what I get", () => {
    const g = table({ theirs: [CONSTRICTOR], hand: [POISON] });
    cast(g, POISON);
    expect(have(g, 0, 'poison')).toBe(2);
  });

  test('doubling the counters you have: each kind you get is one more (CR 701.10)', () => {
    const g = scenario({ seats: 4 })
      .define(creature(CONSTRICTOR, constrictorAbilities))
      .define(DEFINED.find((c) => c.name === AMPLIFY) as CardDefinition)
      .seat(0)
      .library(...LIBRARY)
      .poison(2)
      .experience(1)
      .hand(AMPLIFY)
      .battlefield('Forest', CONSTRICTOR)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    cast(g, AMPLIFY);
    expect(g.state.seats[0]?.poison).toBe(5);
    expect(g.state.seats[0]?.experience).toBe(3);
  });

  test('proliferate gives a counter of each kind the player has, one more of each (CR 701.34a)', () => {
    const g = scenario({ seats: 4 })
      .define(creature(CONSTRICTOR, constrictorAbilities))
      .seat(0)
      .library(...LIBRARY)
      .poison(1)
      .rad(1)
      .hand(SPREAD)
      .battlefield('Forest', CONSTRICTOR)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SPREAD, { pay: true });
    g.passAll();
    g.choose({ kind: 'choosePermanents', objects: [], players: [0] });
    // CR 701.34a: one counter of each kind the player has, and the effect makes each one more.
    expect(g.state.seats[0]?.poison).toBe(3);
    expect(g.state.seats[0]?.rad).toBe(3);
  });

  test('infect damage from an opponent: the poison counters are one more (CR 120.3b)', () => {
    const g = scenario({ seats: 4 })
      .define(creature(CONSTRICTOR, constrictorAbilities))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(INFECT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(CONSTRICTOR)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack({ name: INFECT, seat: 0 }, { player: 1 });
    g.advanceTo('declareBlockers');
    if (g.state.pending?.kind === 'declareBlockers') g.act(1).declareBlockers([]);
    g.advanceTo('combatDamage');
    expect(g.state.seats[1]?.poison).toBe(3);
  });
});
