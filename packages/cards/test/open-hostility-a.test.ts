// Breath of Fury, Brutal Hordechief and Charging Cinderhorn (Open Hostility). The REAL Oracle texts (golden.jsonl) go through the grammar with no override and are played. Pins: CR
// 508.1, 508.4, 603.4, 701.3, 701.21a, 500.8, 509.1a, 509.1c, 113.7a and the rulings of 2005-10-01, 2014-11-24 and 2016-11-08. The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FURY = real('Breath of Fury');
const CHIEF = real('Brutal Hordechief');
const HORN = real('Charging Cinderhorn');
const BEARS = 'Grizzly Bears';
const WARD: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Red Ward',
  layout: 'normal',
  colorIdentity: ['W'],
  support: 'supported',
  faces: [
    {
      name: 'SYNTHETIC Red Ward',
      manaCost: ['W'],
      colors: ['W'],
      supertypes: [],
      types: ['creature'],
      subtypes: [],
      oracleText: 'Protection from red',
      abilities: [
        { kind: 'keyword', keyword: { kind: 'protection', from: 'color', colors: ['R'] } },
      ],
      spell: null,
      power: 1,
      loyalty: null,
      defense: null,
      toughness: 1,
    },
  ],
};

const table = (seats: 2 | 3, mine: (s: number) => readonly string[]) => {
  let b = scenario({ seats }).define(FURY).define(CHIEF).define(HORN).define(WARD).seed(3);
  for (let s = 0; s < seats; s += 1) {
    b = b
      .seat(s as 0 | 1 | 2)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(...mine(s));
  }
  return b;
};

test('the cards are valid', () => {
  for (const card of [FURY, CHIEF, HORN]) expect(validateCard(card)).toEqual([]);
});

describe('Breath of Fury', () => {
  const attack = (others: readonly string[]) => {
    const g = table(3, (s) => (s === 0 ? [] : [BEARS]))
      .seat(0)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(...others)
      .battlefield(FURY.name, { attachedTo: 'host' })
      .at('beginningOfCombat', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    const also = others.includes('Llanowar Elves') ? 'Llanowar Elves' : WARD.name;
    g.act(0).attack([`${BEARS}[0]`, also], { player: 2 });
    g.advanceTo('combatDamage');
    g.passAll();
    return g;
  };
  test('sacrifices the creature, moves to another and gives an additional combat phase with creatures untapped', () => {
    const g = attack(['Llanowar Elves', 'Typhoid Rats', WARD.name]);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`pending is ${d?.kind}`);
    expect(d.seat).toBe(0);
    // the creature with protection from red could not be enchanted, so it is not offered
    expect(d.legal).toEqual([g.id('Llanowar Elves'), g.id('Typhoid Rats')]);
    g.expect.tapped('Llanowar Elves', true);
    g.act(0).choosePermanents('Typhoid Rats');
    g.passAll();
    g.expect.attached(FURY.name, 'Typhoid Rats');
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.tapped('Llanowar Elves', false);
    g.expect.invariants();
    g.advanceTo('declareAttackers');
    expect(g.state.turn.step).toBe('declareAttackers');
    g.act(0).attack('Typhoid Rats', { player: 1 });
  });

  test('with no creature it could enchant it goes to the graveyard and there is no other combat (ruling)', () => {
    const g = attack([WARD.name]);
    g.passAll();
    g.expect.zone(FURY.name, 'graveyard', { seat: 0 });
    // nothing was untapped either: the creature that attacked stays tapped
    g.expect.tapped(WARD.name, true);
    g.advanceTo('postcombatMain');
  });
});

describe('Brutal Hordechief', () => {
  test('each attacking creature makes its own defending player lose 1 life and you gain 1 (ruling)', () => {
    const g = table(3, (s) => (s === 0 ? [CHIEF.name, BEARS, BEARS] : []))
      .at('beginningOfCombat', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: CHIEF.name, seat: 0 }, target: { player: 1 } },
      { attacker: { name: BEARS, seat: 0, nth: 0 }, target: { player: 2 } },
      { attacker: { name: BEARS, seat: 0, nth: 1 }, target: { player: 2 } },
    ]);
    g.act(0).orderTriggers(0, 1, 2);
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 38);
    g.expect.life(0, 43);
  });

  test('its ability makes opposing creatures block and lets you choose how', () => {
    const g = table(2, (s) =>
      s === 0 ? [CHIEF.name, 'Swamp', 'Mountain', 'Mountain', 'Mountain', 'Mountain'] : [BEARS],
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(CHIEF.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(CHIEF.name);
    g.passAll();
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
    expect([d.seat, d.defender]).toEqual([0, 1]);
    expect(d.candidates.map((c) => c.mustBlock)).toEqual([true]);
  });
});

describe('Charging Cinderhorn', () => {
  const game = () =>
    table(3, (s) => (s === 0 ? [HORN.name, BEARS] : [BEARS]))
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  test("at each player's end step with no attack it gets a counter and damages that player", () => {
    const g = game();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(1, 39);
    g.expect.counters(HORN.name, { fury: 1 });
    g.advanceTo('end', { turn: 4 });
    g.passAll();
    g.expect.life(2, 38);
    g.expect.life(1, 39);
    g.expect.counters(HORN.name, { fury: 2 });
  });

  test('does not trigger in a turn a creature attacked', () => {
    const g = game();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 2 });
    g.advanceTo('end');
    g.passAll();
    g.expect.life(1, 40);
    g.expect.counters(HORN.name, {});
  });

  test('gone in response, it deals damage for the counters it had (ruling)', () => {
    const g = table(2, (s) => (s === 0 ? [HORN.name, 'Swamp', 'Swamp', 'Swamp'] : []))
      .seat(0)
      .hand('Murder')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 39);
    g.advanceTo('end', { turn: 4 });
    g.passAll();
    g.expect.life(1, 38);
    g.advanceTo('end', { turn: 5 });
    g.expect.counters(HORN.name, { fury: 2 });
    g.act(0).cast('Murder', { targets: [{ name: HORN.name }], pay: true });
    g.passAll();
    // the counter is not put on a creature that left; the damage is the two it had
    g.expect.life(0, 40 - 1 - 2);
  });
});
