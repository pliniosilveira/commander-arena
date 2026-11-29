// Immortal Obligation as an engine AST on SYNTHETIC cards: "Return target creature card from an opponent's graveyard to the battlefield under their control with a duty counter on it.
// For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control."
// Pins: CR 110.2a (the card enters under the control the effect says: its owner's), CR 122.6 (it enters with the counter), CR 611.2b ("for as long as": it ends for good with the
// counter), CR 701.15a-b (goaded: attacks each combat if able and a player other than the goader if able), CR 508.1a and 506.3 (can't attack a player or their planeswalkers),
// CR 509.1a (can't block). Three seats.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const OBLIGATION = 'SYNTHETIC Duty Return';
const PURGE = 'SYNTHETIC Duty Purge';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const DUTY = 'Serra Angel'; // vigilance: it stays untapped to block after it attacks
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const obligation = singleFaceCard({
  name: OBLIGATION,
  manaCost: ['1', 'B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    "Return target creature card from an opponent's graveyard to the battlefield under their control with a duty counter on it. For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control.",
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'graveyard', types: ['creature'], controller: 'opponent' },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'moveToZone',
          objects: { kind: 'target', id: 't1' },
          to: 'battlefield',
          controller: 'owner',
          withCounters: { count: 1, counter: 'duty' },
        },
        {
          kind: 'heldByCounter',
          objects: { kind: 'moved' },
          counter: 'duty',
          goaded: true,
          cantAttackYou: true,
          cantBlockYours: true,
        },
      ],
    },
  },
});

const purge = singleFaceCard({
  name: PURGE,
  manaCost: ['B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Remove a duty counter from target creature.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'removeCounters',
      objects: { kind: 'target', id: 't1' },
      counter: 'duty',
      count: 1,
    },
  },
});

/**
 * Seat 0 holds the spell with two Swamps and a planeswalker and has a creature; seat 1 has a bear in its graveyard (the target) and an Elves on the battlefield; seat 2 has an Elves
 * on the battlefield. The spell is cast and resolved in seat 0's main phase.
 */
function board(): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(obligation)
    .define(purge)
    .seat(0)
    .hand(OBLIGATION, PURGE)
    .library(...LIBRARY)
    .battlefield('Swamp', 'Swamp', 'Swamp', WALKER)
    .battlefield(BEARS, { label: 'mine' })
    .seat(1)
    .library(...LIBRARY)
    .graveyard(DUTY)
    .battlefield(ELVES, { label: 'e1' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ELVES, { label: 'e2' })
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
  g.act(0).cast(OBLIGATION, { pay: true, targets: [{ name: DUTY, zone: 'graveyard', seat: 1 }] });
  g.passAll();
  return g;
}

/** Seat 0 (the active player) attacks with nothing, and seat 1's declare attackers decision is reached. */
function skipOwnCombat(g: ScenarioGame): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([]);
  g.advanceTo('declareAttackers', { turn: 'next', attack: false });
}

describe('"For as long as that creature has a duty counter on it, it is goaded, can\'t attack you or a permanent you control, and can\'t block creatures you control."', () => {
  test('the cards are valid', () => {
    expect(validateCard(obligation)).toEqual([]);
    expect(validateCard(purge)).toEqual([]);
  });

  test('the creature enters under its owner control with the counter (CR 110.2a, 122.6)', () => {
    const g = board();
    g.expect.zone(DUTY, 'battlefield', { seat: 1 });
    g.expect.counters({ name: DUTY, zone: 'battlefield', seat: 1 }, { duty: 1 });
  });

  test('on its turn it must attack, can not attack the spell controller or their planeswalker, and attacks another player (CR 701.15b, 508.1a)', () => {
    const g = board();
    skipOwnCombat(g);
    g.expect.step('declareAttackers', { active: 1 });
    const bear = { name: DUTY, zone: 'battlefield' as const, seat: 1 };
    g.expect.illegal(1, { declareAttackers: [{ attacker: bear, target: { player: 0 } }] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: bear, target: WALKER }] });
    g.expect.illegal(1, { declareAttackers: [] });
    g.expect.legal(1, { declareAttackers: [{ attacker: bear, target: { player: 2 } }] });
    g.expect.invariants();
  });

  test('it can block the creature of another player (CR 509.1a)', () => {
    const g = board();
    skipOwnCombat(g);
    g.act(1).declareAttackers([
      { attacker: { name: DUTY, zone: 'battlefield', seat: 1 }, target: { player: 2 } },
    ]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 2 });
    g.act(2).declareAttackers([{ attacker: 'e2', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { block: false });
    g.expect.legal(1, {
      declareBlockers: [{ blocker: { name: DUTY, zone: 'battlefield', seat: 1 }, attacker: 'e2' }],
    });
  });

  test("it can not block the spell controller's creature, and another creature of its controller can", () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { block: false });
    g.expect.illegal(1, {
      declareBlockers: [
        { blocker: { name: DUTY, zone: 'battlefield', seat: 1 }, attacker: 'mine' },
      ],
    });
    g.expect.legal(1, { declareBlockers: [{ blocker: 'e1', attacker: 'mine' }] });
  });

  test('when the counter is removed, the creature is free again (CR 611.2b)', () => {
    const g = board();
    g.act(0).cast(PURGE, {
      pay: true,
      targets: [{ name: DUTY, zone: 'battlefield', seat: 1 }],
    });
    g.passAll();
    g.expect.counters({ name: DUTY, zone: 'battlefield', seat: 1 }, {});
    skipOwnCombat(g);
    const bear = { name: DUTY, zone: 'battlefield' as const, seat: 1 };
    g.expect.legal(1, { declareAttackers: [{ attacker: bear, target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [] });
  });
});
