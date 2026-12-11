// Triggers are checked against the game as it is right after each event of a resolution, not as it is when the whole spell is done.
// Pins: CR 603.2 and 603.6a (an enters ability looks at the permanent as it is right after the event), CR 603.10 (the objects checked
// are those that exist immediately after the event), CR 603.4 (an intervening "if" is checked when the trigger event happens), CR 603.7a
// (a delayed triggered ability made by a resolving spell can trigger only on events after it was made), CR 603.8 (a state trigger
// triggers when its state is true at any moment, also for a moment in the middle of a resolution), CR 608.2c (a spell's instructions are
// carried out in order). Cards are SYNTHETIC; defined here.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const T1 = { kind: 'target', id: 't1' } as const;
const CREATURE = { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } as const;
const GAIN_100 = { kind: 'gainLife', player: { kind: 'you' }, amount: 100 } as const;

/** "Whenever a creature you control with power 3 or greater enters, you gain 100 life." */
const BIG_WATCHER = singleFaceCard({
  name: 'SYNTHETIC Big Entry Watcher',
  manaCost: ['1', 'G'],
  types: ['creature'],
  subtypes: ['Bear'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: 'Whenever a creature you control with power 3 or greater enters, you gain 100 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['creature'], controller: 'you', power: { cmp: 'atLeast', value: 3 } },
      },
      effect: GAIN_100,
    },
  ],
});

/** "Create a 1/1 green Saproling creature token. Creatures you control get +2/+2 until end of turn." */
const SPROUT_AND_PUMP = singleFaceCard({
  name: 'SYNTHETIC Sprout and Pump',
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'Create a 1/1 green Saproling creature token. Creatures you control get +2/+2 until end of turn.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: {
              name: 'Saproling',
              manaCost: null,
              supertypes: [],
              types: ['creature'],
              subtypes: ['Saproling'],
              colors: ['G'],
              power: 1,
              toughness: 1,
              loyalty: null,
              defense: null,
              oracleText: '',
              abilities: [],
            },
          },
          count: 1,
        },
        {
          kind: 'modifyPt',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
          power: 2,
          toughness: 2,
          duration: 'untilEndOfTurn',
        },
      ],
    },
  },
});

/** "Whenever a creature dies, if you have 25 or more life, you gain 100 life." */
const RICH_MOURNER = singleFaceCard({
  name: 'SYNTHETIC Rich Mourner',
  manaCost: ['1', 'B'],
  types: ['creature'],
  subtypes: ['Bear'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText: 'Whenever a creature dies, if you have 25 or more life, you gain 100 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { types: ['creature'] } },
      interveningIf: { kind: 'lifeTotal', compare: { cmp: 'atLeast', value: 25 } },
      effect: GAIN_100,
    },
  ],
});

/** "Destroy target creature. You gain 5 life." */
const KILL_AND_GAIN = singleFaceCard({
  name: 'SYNTHETIC Kill and Gain',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Destroy target creature. You gain 5 life.',
  spell: {
    targets: [{ id: 't1', what: CREATURE }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'destroy', objects: T1 },
        { kind: 'gainLife', player: { kind: 'you' }, amount: 5 },
      ],
    },
  },
});

/** "Destroy target creature. Whenever a creature dies this turn, you gain 100 life." */
const KILL_THEN_WATCH = singleFaceCard({
  name: 'SYNTHETIC Kill Then Watch',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Destroy target creature. Whenever a creature dies this turn, you gain 100 life.',
  spell: {
    targets: [{ id: 't1', what: CREATURE }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'destroy', objects: T1 },
        { kind: 'delayedDiesTurn', filter: { types: ['creature'] }, effect: GAIN_100 },
      ],
    },
  },
});

/** "When a player has no cards in hand, you gain 100 life." (a state trigger, CR 603.8) */
const EMPTY_HAND_WATCHER = singleFaceCard({
  name: 'SYNTHETIC Empty Hand Watcher',
  manaCost: ['1', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'When a player has no cards in hand, you gain 100 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'state',
        condition: { kind: 'aPlayerCardsInHand', compare: { cmp: 'atMost', value: 0 } },
      },
      effect: GAIN_100,
    },
  ],
});

/** "Discard your hand, then draw a card." */
const WHEEL_ONE = singleFaceCard({
  name: 'SYNTHETIC Wheel of One',
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Discard your hand, then draw a card.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'discard',
          player: { kind: 'you' },
          count: { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
        },
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
      ],
    },
  },
});

describe('an entering permanent is judged as it is right after it enters (CR 603.6a, 603.10)', () => {
  test('a 1/1 token pumped by a later instruction of the same spell does not trigger "power 3 or greater"', () => {
    const g = scenario()
      .define(BIG_WATCHER)
      .define(SPROUT_AND_PUMP)
      .seat(0)
      .life(20)
      .hand(SPROUT_AND_PUMP.name)
      .pool('G')
      .battlefield(BIG_WATCHER.name)
      .seat(1)
      .build();
    g.act(0).cast(SPROUT_AND_PUMP.name, { pay: true });
    g.passAll();
    // The Saproling is 3/3 now, but it entered as a 1/1.
    g.expect.pt('Saproling', 3, 3);
    g.expect.life(0, 20);
  });
});

describe('an intervening "if" is checked when the event happens (CR 603.4)', () => {
  test('life gained by a later instruction does not make the condition true for an earlier death', () => {
    const g = scenario()
      .define(RICH_MOURNER)
      .define(KILL_AND_GAIN)
      .seat(0)
      .life(20)
      .hand(KILL_AND_GAIN.name)
      .pool('B')
      .battlefield(RICH_MOURNER.name)
      .seat(1)
      .battlefield(BEARS)
      .build();
    g.act(0).cast(KILL_AND_GAIN.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    // 20 when the Bears died: no trigger. Then 5 life.
    g.expect.life(0, 25);
  });

  test('with the condition true when the creature dies, it triggers', () => {
    const g = scenario()
      .define(RICH_MOURNER)
      .define(KILL_AND_GAIN)
      .seat(0)
      .life(25)
      .hand(KILL_AND_GAIN.name)
      .pool('B')
      .battlefield(RICH_MOURNER.name)
      .seat(1)
      .battlefield(BEARS)
      .build();
    g.act(0).cast(KILL_AND_GAIN.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.life(0, 130);
  });
});

describe('a delayed trigger made by a resolving spell sees only later events (CR 603.7a)', () => {
  test('the death of the instruction before it does not trigger it; a later death does', () => {
    const g = scenario()
      .define(KILL_THEN_WATCH)
      .define(KILL_AND_GAIN)
      .seat(0)
      .life(20)
      .hand(KILL_THEN_WATCH.name, KILL_AND_GAIN.name)
      .pool('BB')
      .seat(1)
      .battlefield(BEARS, { label: 'first' })
      .battlefield(BEARS, { label: 'second' })
      .build();
    g.act(0).cast(KILL_THEN_WATCH.name, { targets: ['first'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.life(0, 20);
    g.act(0).cast(KILL_AND_GAIN.name, { targets: ['second'], pay: true });
    g.passAll();
    g.expect.life(0, 125);
  });
});

describe('a state trigger sees a state that is true for a moment in a resolution (CR 603.8)', () => {
  test('"discard your hand, then draw a card" leaves the hand empty for a moment', () => {
    const g = scenario()
      .define(EMPTY_HAND_WATCHER)
      .define(WHEEL_ONE)
      .seat(0)
      .life(20)
      .hand(WHEEL_ONE.name, BEARS)
      .library('Island', 'Island', 'Island')
      .pool('U')
      .battlefield(EMPTY_HAND_WATCHER.name)
      .seat(1)
      .hand('Island')
      .build();
    g.act(0).cast(WHEEL_ONE.name, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.life(0, 120);
  });
});
