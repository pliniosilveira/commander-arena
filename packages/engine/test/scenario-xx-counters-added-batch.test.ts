// "Whenever you put one or more +1/+1 counters on one or more other Heroes you control, ..." (Invisible Woman, Sue Storm shape): the `countersAdded` trigger with `batch`, once for
// the counters one run of events put on any number of the permanents it names, not once for each permanent.
// Pins: CR 603.2c (an ability that triggers on "one or more" of an event triggers once for the event, however many objects it involves), CR 122.6 (counters put on a permanent),
// CR 109.5 ("you": the controller of the ability), "other": the permanent with the ability is not one of them.
// Cards are SYNTHETIC, defined here; 3 seats so "you control" is the controller's own, not the other seats'.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WATCHER = 'SYNTHETIC Hero Watcher';
const watcherWith = (trigger: unknown): CardDefinition =>
  singleFace({
    name: WATCHER,
    manaCost: ['4', 'W'],
    types: ['creature'],
    subtypes: ['Human', 'Hero'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 5,
    oracleText:
      'SYNTHETIC: Whenever you put one or more +1/+1 counters on one or more other Heroes you control, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger,
        effect: { kind: 'gainLife', amount: 1, player: { kind: 'you' } },
      } as unknown as Ability,
    ],
  });
const TRIGGER = {
  kind: 'countersAdded',
  what: { subtypes: ['Hero'], controller: 'you', other: true },
  counter: '+1/+1',
  by: 'you',
  batch: true,
};
const watcher = watcherWith(TRIGGER);

const HERO = 'SYNTHETIC Plain Hero';
const hero = singleFace({
  name: HERO,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Hero'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC',
});

const BOOST_ALL = 'SYNTHETIC Rally Counters';
const boostAll = singleFace({
  name: BOOST_ALL,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Put a +1/+1 counter on each creature you control.',
  spell: {
    effect: {
      kind: 'addCounters',
      objects: {
        kind: 'each',
        filter: { types: ['creature'], controller: 'you', zone: 'battlefield' },
      },
      counter: '+1/+1',
      count: 1,
    },
  } as never,
});

const BOOST_ONE = 'SYNTHETIC Single Counter';
const boostOne = singleFace({
  name: BOOST_ONE,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Put a +1/+1 counter on target creature.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { types: ['creature'], zone: 'battlefield' } },
      },
    ],
    effect: {
      kind: 'addCounters',
      objects: { kind: 'target', id: 't1' },
      counter: '+1/+1',
      count: 1,
    },
  } as never,
});

const ONE_IN_HAND = { name: BOOST_ONE, zone: 'hand' as const, seat: 0 as const, nth: 0 };
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const game = (configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
  configure(
    scenario({ seats: 3 })
      .define(watcher)
      .define(hero)
      .define(boostAll)
      .define(boostOne)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(WATCHER, 'Plains', 'Plains', 'Plains')
      .hand(BOOST_ALL, BOOST_ONE, BOOST_ONE),
  )
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the trigger is valid', () => {
  test('the card is valid', () => {
    expect(validateCard(watcher)).toEqual([]);
  });

  test('batch is true, and is not said with each or reaches', () => {
    for (const extra of [{ batch: 'yes' }, { each: true }, { reaches: 3 }]) {
      const bad = watcherWith({ ...TRIGGER, ...extra, counter: '+1/+1' });
      expect(validateCard(bad).length).toBeGreaterThan(0);
    }
  });
});

describe('once for the counters one effect puts on any number of other Heroes you control', () => {
  test('counters on two other Heroes at once trigger it once', () => {
    const g = game((b) => b.battlefield(HERO, HERO, 'Grizzly Bears'));
    g.act(0).cast(BOOST_ALL).pay();
    g.passAll();
    g.expect.counters({ name: HERO, nth: 0 }, { '+1/+1': 1 });
    g.expect.counters({ name: HERO, nth: 1 }, { '+1/+1': 1 });
    g.passAll();
    g.expect.life(0, 41);
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('two separate effects trigger it twice', () => {
    const g = game((b) =>
      b.battlefield(HERO, { label: 'first' }).battlefield(HERO, { label: 'second' }),
    );
    g.act(0).cast(ONE_IN_HAND).targets(['first']).pay();
    g.passAll();
    g.passAll();
    g.act(0).cast(ONE_IN_HAND).targets(['second']).pay();
    g.passAll();
    g.passAll();
    g.expect.life(0, 42);
  });

  test('counters on the permanent itself, on a non-Hero or on an opponent Hero do not trigger it', () => {
    const g = game((b) =>
      b
        .battlefield('Grizzly Bears', { label: 'bears' })
        .seat(1)
        .battlefield(HERO, { label: 'theirs' }),
    );
    g.act(0).cast(ONE_IN_HAND).targets([WATCHER]).pay();
    g.passAll();
    g.act(0).cast(ONE_IN_HAND).targets(['bears']).pay();
    g.passAll();
    g.act(0).cast(BOOST_ALL).pay();
    g.passAll();
    g.expect.stack([]);
    g.expect.life(0, 40);
    // An opponent's Hero getting a counter from your spell is not a Hero you control.
    const h = game((b) => b.seat(1).battlefield(HERO, { label: 'theirs' }));
    h.act(0).cast(ONE_IN_HAND).targets(['theirs']).pay();
    h.passAll();
    h.expect.stack([]);
    h.expect.life(0, 40);
  });
});
