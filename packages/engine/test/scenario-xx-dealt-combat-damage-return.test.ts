// "When this creature dies, if it dealt combat damage to a player this turn, return it to the battlefield under its owner's control" (the intervening "if" of Wave of Rats: the engine's
// `thisDealtCombatDamageToPlayerThisTurn`). Pins: CR 510.2 (combat damage is dealt by every creature at once), CR 603.4 (an intervening "if" is checked as the event happens and again on
// resolution), CR 603.10a (a dies ability looks back: the "if" reads the creature as it last existed), CR 400.7 (the card in the graveyard is a new object; one that left is not found),
// CR 110.2 (under its owner's control, not the controller's). The card is the SYNTHETIC "Test Rat", written to the AST the parser lowers.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const RAT = 'SYNTHETIC Test Rat';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const rat = singleFaceCard({
  name: RAT,
  manaCost: ['2', 'B'],
  types: ['creature'],
  subtypes: ['Rat'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText:
    "Trample\nWhen this creature dies, if it dealt combat damage to a player this turn, return it to the battlefield under its owner's control.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'trample' } },
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      interveningIf: { kind: 'thisDealtCombatDamageToPlayerThisTurn' },
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'triggerCard' },
        to: 'battlefield',
        controller: 'owner',
      },
    },
  ],
});

const THIEF = 'SYNTHETIC Test Mind Thief';
const thief = singleFaceCard({
  name: THIEF,
  manaCost: ['B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: gain control of target creature.',
  spell: {
    targets: [
      {
        id: 't1',
        min: 1,
        max: 1,
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    ],
    effect: {
      kind: 'gainControl',
      objects: { kind: 'target', id: 't1' },
      player: { kind: 'you' },
      duration: 'permanent',
    },
  },
});

const BANISH = 'SYNTHETIC Test Grave Banish';
const banish = singleFaceCard({
  name: BANISH,
  manaCost: ['B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: exile target creature card from a graveyard.',
  spell: {
    targets: [
      {
        id: 't1',
        min: 1,
        max: 1,
        what: { kind: 'object', filter: { zone: 'graveyard', types: ['creature'] } },
      },
    ],
    effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
  },
});

const BANISH_CARD = { name: BANISH, zone: 'hand', nth: 0 } as const;
const BOLT_CARD = { name: BOLT, zone: 'hand', nth: 0 } as const;
const THIEF_CARD = { name: THIEF, zone: 'hand', nth: 0 } as const;

/** Seat 0 attacks with the Rat; seat 1 holds a Bolt and a Mountain; seat 2 only exists. Seat 0 has a Bolt too. */
const table = () =>
  scenario({ seats: 3 })
    .define(rat)
    .define(thief)
    .define(banish)
    .seat(0)
    .battlefield(RAT)
    .hand(BOLT)
    .battlefield('Mountain')
    .library('Island', { count: 10 })
    .seat(1)
    .hand(BOLT, THIEF, BANISH)
    .battlefield('Mountain', { count: 2 })
    .battlefield('Swamp', { count: 2 })
    .battlefield(BEARS)
    .library('Island', { count: 10 })
    .seat(2)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

/** Seat 0 holds priority in its own turn, so its own Bolt kills the Rat. */
const bolt = (g: ScenarioGame, seat: 0 | 1 = 0) => {
  g.act(seat).cast(BOLT_CARD, { targets: [RAT], pay: true });
  g.passAll();
};

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(rat)).toEqual([]);
  });
});

describe('"if it dealt combat damage to a player this turn"', () => {
  test('it dealt combat damage to a player, then died to a spell: it returns', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([RAT], { player: 1 });
    g.advanceTo('endOfCombat');
    expect(g.state.seats[1]?.life).toBe(38);
    const old = g.id({ name: RAT, zone: 'battlefield', seat: 0 });
    bolt(g);
    g.expect.zone(RAT, 'battlefield', { seat: 0 });
    expect(g.id({ name: RAT, zone: 'battlefield', seat: 0 })).not.toBe(old); // CR 400.7
    g.expect.invariants();
  });

  test('it dealt no combat damage this turn: it stays dead', () => {
    const g = table();
    bolt(g);
    g.expect.zone(RAT, 'graveyard', { seat: 0 });
    g.expect.noObject(RAT, { zone: 'battlefield' });
  });

  test('it dealt its combat damage to a creature only: it stays dead', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([RAT], { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: RAT }]);
    g.advanceTo('endOfCombat');
    expect(g.state.seats[1]?.life).toBe(40);
    // The Bears killed it in the same damage step; it dealt its damage to a creature, not a player.
    g.expect.zone(RAT, 'graveyard', { seat: 0 });
    g.expect.noObject(RAT, { zone: 'battlefield' });
  });

  test('damage of an earlier turn does not count', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([RAT], { player: 1 });
    g.advanceTo('endOfCombat');
    expect(g.state.seats[1]?.life).toBe(38);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    bolt(g);
    g.expect.zone(RAT, 'graveyard', { seat: 0 });
  });

  test('it returns under its owner control even if an opponent controlled it as it died', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([RAT], { player: 1 });
    g.advanceTo('endOfCombat');
    // Seat 0 bolts its own Rat; in response seat 1 takes control of it, so it dies under seat 1's control.
    g.act(0).cast(BOLT_CARD, { targets: [RAT], pay: true });
    g.act(0).pass();
    g.act(1).cast(THIEF_CARD, { targets: [RAT], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.expect.zone(RAT, 'battlefield', { seat: 1 });
    g.passAll();
    // The Rat dealt its damage as seat 0's creature, died under seat 1's control and comes back under its owner's (CR 110.2, 400.7).
    g.expect.zone(RAT, 'battlefield', { seat: 0 });
    g.expect.noObject(RAT, { zone: 'battlefield', seat: 1 });
  });

  test('it left the graveyard before the ability resolved: nothing returns (CR 603.4, 400.7)', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([RAT], { player: 1 });
    g.advanceTo('endOfCombat');
    g.act(0).cast(BOLT_CARD, { targets: [RAT], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.expect.stack([`${RAT} (ability)`]);
    g.act(0).pass();
    g.act(1).cast(BANISH_CARD, { targets: [RAT], pay: true });
    g.passAll();
    g.expect.noObject(RAT, { zone: 'battlefield' });
    g.expect.noObject(RAT, { zone: 'graveyard' });
  });
});
