// One source with lifelink that deals damage to several players or permanents at the same time causes one life gain event, of the total; only
// separate sources cause separate events. Pins: CR 702.15b (Lifelink: the damage makes its controller gain that much life), CR 702.15e (several
// sources with lifelink dealing damage at the same time make separate life gain events), CR 120.3f (the life gain is a result of the damage),
// CR 119.9 ("whenever you gain life" triggers once for each life gain event), CR 510.2 (combat damage is dealt at the same time), CR 608.2 (the
// damage of one instruction is dealt at the same time). The cards are SYNTHETIC, defined here or in `src/cards/fixtures/`.
import { describe, expect, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

/** SYNTHETIC: "Whenever you gain life, put a +1/+1 counter on this creature." */
const MATE = singleFaceCard({
  name: 'SYNTHETIC Gain Counter 2/2',
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Cat'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Whenever you gain life, put a +1/+1 counter on this creature.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'lifeGained', who: 'you' },
      effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
    },
  ],
});

/** SYNTHETIC: a 4/4 with lifelink and trample. */
const TRAMPLER = singleFaceCard({
  name: 'SYNTHETIC Lifelink Trampler 4/4',
  manaCost: ['2', 'W', 'G'],
  types: ['creature'],
  subtypes: ['Beast'],
  colors: ['W', 'G'],
  colorIdentity: ['W', 'G'],
  power: 4,
  toughness: 4,
  oracleText: 'Lifelink, trample',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'lifelink' } },
    { kind: 'keyword', keyword: { kind: 'trample' } },
  ],
});

/** SYNTHETIC: "Lifelink. This spell deals 1 damage to each opponent." */
const DRAIN = singleFaceCard({
  name: 'SYNTHETIC Lifelink Ripple',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Lifelink. This spell deals 1 damage to each opponent.',
  abilities: [{ kind: 'keyword', keyword: { kind: 'lifelink' } }],
  spell: { effect: { kind: 'dealDamage', amount: 1, to: { kind: 'eachOpponent' } } },
});

/** SYNTHETIC: "Lifelink. This spell deals 1 damage to each creature." */
const SWEEP = singleFaceCard({
  name: 'SYNTHETIC Lifelink Sweep',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Lifelink. This spell deals 1 damage to each creature.',
  abilities: [{ kind: 'keyword', keyword: { kind: 'lifelink' } }],
  spell: {
    effect: {
      kind: 'dealDamage',
      amount: 1,
      to: { kind: 'each', filter: { types: ['creature'] } },
    },
  },
});

const gains = (g: ScenarioGame, seat: number, since: number) =>
  g
    .eventsSince(since)
    .flatMap((e) => (e.kind === 'lifeGained' && e.seat === seat ? [e.amount] : []));

describe('combat damage (CR 510.2, 702.15b, 702.15e)', () => {
  test('a lifelink trampler that deals 2 to its blocker and 2 to the player gains 4 life in one event; "whenever you gain life" triggers once', () => {
    const g = scenario()
      .define(MATE)
      .define(TRAMPLER)
      .seat(0)
      .battlefield(TRAMPLER.name, MATE.name)
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(TRAMPLER.name);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'Grizzly Bears', attacker: TRAMPLER.name }]);
    g.passAll();
    const mark = g.mark();
    g.act(0).assignDamage([
      { from: TRAMPLER.name, to: 'Grizzly Bears', amount: 2 },
      { from: TRAMPLER.name, to: { player: 1 }, amount: 2 },
    ]);
    expect(gains(g, 0, mark)).toEqual([4]);
    g.passAll();
    g.expect.counters(MATE.name, { '+1/+1': 1 });
    g.expect.life(0, 44);
  });

  test('two sources with lifelink are two events (CR 702.15e): two counters', () => {
    const g = scenario()
      .define(MATE)
      .seat(0)
      .battlefield("Healer's Hawk", "Healer's Hawk", MATE.name)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    const mark = g.mark();
    g.act(0).attack(["Healer's Hawk[0]", "Healer's Hawk[1]"]);
    g.advanceTo('endOfCombat');
    expect(gains(g, 0, mark)).toEqual([1, 1]);
    g.expect.counters(MATE.name, { '+1/+1': 2 });
  });
});

describe('noncombat damage of one instruction (CR 608.2, 702.15b)', () => {
  test('1 damage to each of two opponents gains 2 life in one event', () => {
    const g = scenario({ seats: 3 })
      .define(MATE)
      .define(DRAIN)
      .seat(0)
      .battlefield('Swamp', MATE.name)
      .hand(DRAIN.name)
      .seat(1)
      .seat(2)
      .build();
    const mark = g.mark();
    g.act(0).cast(DRAIN.name, { pay: true });
    g.passAll();
    expect(gains(g, 0, mark)).toEqual([2]);
    g.passAll();
    g.expect.counters(MATE.name, { '+1/+1': 1 });
  });

  test('1 damage to each of three creatures gains 3 life in one event', () => {
    const g = scenario()
      .define(MATE)
      .define(SWEEP)
      .seat(0)
      .battlefield('Swamp', MATE.name)
      .hand(SWEEP.name)
      .seat(1)
      .battlefield('Grizzly Bears', 'Grizzly Bears')
      .build();
    const mark = g.mark();
    g.act(0).cast(SWEEP.name, { pay: true });
    g.passAll();
    expect(gains(g, 0, mark)).toEqual([3]);
    g.passAll();
    g.expect.counters(MATE.name, { '+1/+1': 1 });
  });
});
