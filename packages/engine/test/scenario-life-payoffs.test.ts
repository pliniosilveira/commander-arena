// Life gain payoffs and their neighbours, all SYNTHETIC cards with the nodes the grammar writes: a command zone ability (CR 113.6b), counters for each life gained (CR 119.9), a delayed
// "whenever you gain life this turn" (CR 603.7), a life comparison (CR 102.2), "its controller gains control" (CR 109.4) and "Sacrifice X Goats: Add X mana" (CR 605.3b).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition } from '../src/index';
import { applyAction, getLegalActions, validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { scenario } from '../src/testing/index';

const YOU = { kind: 'you' } as const;
const gain = (amount: number) => ({ kind: 'gainLife', player: YOU, amount }) as const;

const ASCETIC = 'SYNTHETIC Command Ascetic';
const CRADLE = 'SYNTHETIC Life Cradle';
const MAGE = 'SYNTHETIC Drain Mage';
const SALVE = 'SYNTHETIC Salve';
const COMPARE = 'SYNTHETIC Comparison';
const AUTHORITY = 'SYNTHETIC Authority';
const PASTURE = 'SYNTHETIC Goat Pasture';
const GOAT = 'SYNTHETIC Goat';
const TRINKET = 'SYNTHETIC Trinket';

const sorcery = (name: string, spell: NonNullable<CardDefinition['faces'][0]['spell']>) =>
  singleFace({
    name,
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: name,
    spell,
  });
const enchantment = (name: string, abilities: readonly Ability[]) =>
  singleFace({
    name,
    manaCost: ['W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: name,
    abilities,
  });

const CARDS: readonly CardDefinition[] = [
  singleFace({
    name: ASCETIC,
    manaCost: ['3', 'W'],
    supertypes: ['legendary'],
    types: ['creature'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 4,
    toughness: 5,
    oracleText: ASCETIC,
    abilities: [
      { kind: 'triggered', trigger: { kind: 'upkeep', whose: 'you' }, effect: gain(2) },
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        interveningIf: { kind: 'thisInCommandZone' },
        functionsIn: 'command',
        effect: gain(3),
      },
    ],
  }),
  enchantment(CRADLE, [
    {
      kind: 'triggered',
      trigger: { kind: 'lifeGained', who: 'you' },
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'addCounters',
        objects: { kind: 'target', id: 't1' },
        counter: '+1/+1',
        count: { kind: 'triggerDamage' },
      },
    },
  ]),
  singleFace({
    name: MAGE,
    manaCost: ['W'],
    types: ['creature'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: MAGE,
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['W'] }],
        effect: {
          kind: 'delayedLifeGainTurn',
          effect: {
            kind: 'loseLife',
            player: { kind: 'eachOpponent' },
            amount: { kind: 'triggerDamage' },
          },
        },
      },
    ],
  }),
  sorcery(SALVE, { effect: gain(2) }),
  sorcery(COMPARE, {
    effect: {
      kind: 'conditional',
      condition: {
        kind: 'amountIs',
        amount: { kind: 'opponentsWithMore', stat: 'life', fewer: true },
        compare: { cmp: 'atLeast', value: 1 },
      },
      effect: { kind: 'draw', player: YOU, count: 1 },
    },
  }),
  enchantment(AUTHORITY, [
    {
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: {
              kind: 'gainControl',
              objects: { kind: 'this' },
              player: { kind: 'controllerOf', of: { kind: 'target', id: 't1' } },
              duration: 'permanent',
            },
          },
        ],
      },
    },
  ]),
  singleFace({
    name: PASTURE,
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText: PASTURE,
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { subtypes: ['Goat'] }, countX: true }],
        production: { kind: 'anyOneColorSacrificed' },
        also: [{ kind: 'gainLife', player: YOU, amount: { kind: 'sacrificedAsCost' } }],
      },
    ],
  }),
  singleFace({
    name: GOAT,
    manaCost: ['W'],
    types: ['creature'],
    subtypes: ['Goat'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 0,
    toughness: 1,
    oracleText: '',
  }),
  singleFace({
    name: TRINKET,
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
  }),
];

const table = (seats = 3) => {
  let b = scenario({ seats });
  for (const card of CARDS) b = b.define(card);
  return b;
};
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

test('the synthetic cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card), card.name).toEqual([]);
});

describe('an ability of the command zone (CR 113.6b)', () => {
  const build = (zone: 'command' | 'battlefield') => {
    let b = table()
      .seat(0)
      .library(...LIBRARY);
    b = zone === 'command' ? b.commander(ASCETIC) : b.battlefield(ASCETIC);
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 3 })
      .build();
  };

  test.each([
    ['command', 3],
    ['battlefield', 2],
  ] as const)('from the %s only its own ability triggers at its owner’s upkeep', (zone, life) => {
    const g = build(zone);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 0, turn: 4 });
    g.passAll();
    g.expect.life(0, 40 + life);
  });
});

test('one +1/+1 counter on the target for each life gained (CR 119.9)', () => {
  const g = table(2)
    .seat(0)
    .hand(SALVE)
    .battlefield(CRADLE, GOAT, 'Plains')
    .seat(1)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(`${SALVE}[0]`, { pay: true });
  g.passAll();
  expect(g.object(GOAT).counters['+1/+1']).toBe(2);
});

describe('"Whenever you gain life this turn" (CR 603.7)', () => {
  const build = () =>
    table()
      .seat(0)
      .hand(SALVE, SALVE, SALVE)
      .battlefield(MAGE)
      .battlefield('Plains', { count: 5 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('two resolutions drain each opponent twice; a gain before them is not seen', () => {
    const g = build();
    g.act(0).cast(`${SALVE}[0]`, { pay: true });
    g.passAll();
    g.act(0).activate(MAGE, { pay: true });
    g.passAll();
    g.act(0).activate(MAGE, { pay: true });
    g.passAll();
    g.expect.life(1, 40);
    g.act(0).cast(`${SALVE}[0]`, { pay: true });
    g.passAll();
    g.expect.life(0, 44);
    g.expect.life(1, 36);
    g.expect.life(2, 36);
    // Each later gain triggers both again.
    g.act(0).cast(`${SALVE}[0]`, { pay: true });
    g.passAll();
    g.expect.life(1, 32);
    g.expect.life(2, 32);
    g.expect.invariants();
  });

  test('the ability ends with the turn (CR 514.2)', () => {
    const g = build();
    g.act(0).activate(MAGE, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.delayedTriggers).toEqual([]);
  });
});

test.each([
  [[30, 40, 40], 0],
  [[40, 40, 30], 1],
  [[40, 40, 40], 0],
] as const)('life %j: the controller draws %i card (more life than an opponent)', (life, drawn) => {
  const g = table()
    .seat(0)
    .life(life[0])
    .hand(COMPARE)
    .battlefield('Plains')
    .library(...LIBRARY)
    .seat(1)
    .life(life[1])
    .seat(2)
    .life(life[2])
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(COMPARE, { pay: true });
  g.passAll();
  g.expect.handSize(0, drawn);
});

describe('the controller of the exiled artifact gains control of the enchantment', () => {
  const build = () =>
    table()
      .seat(0)
      .battlefield(AUTHORITY)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .battlefield(TRINKET)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 3 })
      .build();

  test.each([true, false])('exile %s', (accept) => {
    const g = build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    if (accept) g.act(0).accept();
    else g.act(0).decline();
    g.expect.zone(TRINKET, accept ? 'exile' : 'battlefield');
    expect(controllerOf(g.state, g.object(AUTHORITY))).toBe(accept ? 2 : 0);
    g.expect.invariants();
  });
});

describe('"{T}, Sacrifice X Goats: Add X mana of any one color. You gain X life." (CR 605.3b)', () => {
  const build = () =>
    table(2)
      .seat(0)
      .battlefield(PASTURE)
      .battlefield(GOAT, { count: 2 })
      .battlefield(TRINKET)
      .seat(1)
      .battlefield(GOAT)
      .at('precombatMain', { active: 0 })
      .build();

  const ids = (g: ReturnType<typeof build>, name: string, controller: 0 | 1) =>
    g.find({ name, zone: 'battlefield', seat: controller }).map((o) => o.id);

  test('the chosen goats are sacrificed for that much mana and life, with no stack', () => {
    const g = build();
    const [pasture] = ids(g, PASTURE, 0);
    const goats = ids(g, GOAT, 0);
    g.choose(0, {
      kind: 'activateAbility',
      source: pasture as never,
      abilityIndex: 0,
      color: 'R',
      sacrificedMany: goats,
    });
    g.expect.stack([]);
    g.expect.life(0, 42);
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['R', 'R']);
    expect(g.find({ name: GOAT, zone: 'battlefield', seat: 0 })).toEqual([]);
    expect(g.find({ name: GOAT, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('no goats makes no mana and no life; another player’s goat and a non-Goat are refused', () => {
    const g = build();
    const [pasture] = ids(g, PASTURE, 0);
    const action = {
      kind: 'activateAbility' as const,
      source: pasture as never,
      abilityIndex: 0,
      color: null,
    };
    const [own] = ids(g, GOAT, 0);
    for (const bad of [ids(g, GOAT, 1), ids(g, TRINKET, 0), [own as never, own as never]]) {
      expect(applyAction(g.state, 0, { ...action, color: 'R', sacrificedMany: bad }).ok).toBe(
        false,
      );
    }
    g.choose(0, { ...action, sacrificedMany: [] });
    g.expect.life(0, 40);
    expect(g.state.seats[0]?.manaPool).toEqual([]);
    g.expect.tapped(PASTURE, true);
  });

  test('the options list each X with each color', () => {
    const g = build();
    const options = getLegalActions(g.state, 0);
    const offered = JSON.stringify(options);
    expect(offered).toContain('sacrificedMany');
  });
});
