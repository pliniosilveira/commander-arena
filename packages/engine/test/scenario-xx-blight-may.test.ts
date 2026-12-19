// "You may blight 1. If you do, create a Treasure token." (Lorwyn Eclipsed): the instruction "blight N" offered with "you may", and the sentence after it that runs only when the
// player did blight. The card here is SYNTHETIC; the real one (Scuzzback Scrounger) is played in packages/cards/test/convert-grammar-engine-auntie-ool.test.ts.
// Pins: CR 701.68a (to blight N is to put N -1/-1 counters on a creature you control), CR 701.68b (a player who can't put the counters on any creature can't choose to blight, so nothing
// is asked), CR 608.2c and 608.2d ("if you do" reads whether the optional instruction was done), CR 505.1 (the first main phase is the precombat main phase).
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/index';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SCAVENGER = 'SYNTHETIC Blight Scavenger'; // 3/2: "At the beginning of your first main phase, you may blight 1. If you do, create a Treasure token."
const TOTEM = 'SYNTHETIC Blight Totem'; // enchantment with the same ability
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const offer: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'may', effect: { kind: 'blight', count: 1 } },
    {
      kind: 'conditional',
      condition: { kind: 'didPrevious' },
      effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
    },
  ],
};

const scavenger = singleFaceCard({
  name: SCAVENGER,
  manaCost: ['1', 'R'],
  types: ['creature'],
  subtypes: ['Goblin'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 3,
  toughness: 2,
  oracleText:
    'At the beginning of your first main phase, you may blight 1. If you do, create a Treasure token.',
  abilities: [
    { kind: 'triggered', trigger: { kind: 'step', step: 'main1', whose: 'you' }, effect: offer },
  ],
});

/** The same ability on an enchantment, so that its controller may control no creature. */
const totem = singleFaceCard({
  name: TOTEM,
  manaCost: ['1', 'R'],
  types: ['enchantment'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    'At the beginning of your first main phase, you may blight 1. If you do, create a Treasure token.',
  abilities: [
    { kind: 'triggered', trigger: { kind: 'step', step: 'main1', whose: 'you' }, effect: offer },
  ],
});

/** The tokens seat 0 controls on the battlefield. */
function tokens(g: ScenarioGame): number {
  return Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token !== null && o.controller === 0,
  ).length;
}

/** Seat 0 has the Scavenger and `mine`; their draw step is now, the first main phase next. */
function start(...mine: readonly string[]) {
  return scenario()
    .define(scavenger)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(SCAVENGER, ...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .at('draw', { active: 0, turn: 3 })
    .build();
}

describe('"you may blight 1. If you do, ..." (CR 701.68a, 608.2c)', () => {
  test('the card is valid: a blight is an instruction the engine can tell was done', () => {
    expect(validateCard(scavenger)).toEqual([]);
  });

  test('accepted: the counter goes on the creature chosen and the Treasure is made', () => {
    const g = start('Giant Spider');
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).choosePermanents('Giant Spider');
    g.expect.counters('Giant Spider', { '-1/-1': 1 });
    expect(tokens(g)).toBe(1);
    g.expect.invariants();
  });

  test('declined: no counter and no Treasure', () => {
    const g = start();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.expect.counters(SCAVENGER, {});
    expect(tokens(g)).toBe(0);
    g.expect.invariants();
  });

  test('a creature that dies from the counter still blighted: the Treasure is made (CR 701.68a ruling)', () => {
    const g = start('Llanowar Elves');
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents('Llanowar Elves');
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
    expect(tokens(g)).toBe(1);
  });

  test('with no creature to take the counter (CR 701.68b) nothing is asked and no Treasure is made', () => {
    const g = scenario()
      .define(totem)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(TOTEM)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('draw', { active: 0, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(tokens(g)).toBe(0);
    g.expect.invariants();
  });
});
