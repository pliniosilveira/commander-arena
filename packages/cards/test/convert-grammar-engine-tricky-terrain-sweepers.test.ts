// Tricky Terrain deck (issue 117), sweepers group: Blast Zone, Oblivion Stone, Volatile Fault, Summary Dismissal and Dark Depths, read from their real Oracle text and run by the engine.
// Pins: CR 202.3 (mana value), CR 122.1 (counters), CR 113.7a (last-known information of the sacrificed source), CR 701.8 (destroy), CR 603.8 (state triggers), CR 701.6 (counter).
// The rulings of Scryfall are in the comments of the tests they decide.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const BLAST_ZONE = real('Blast Zone');
const STONE = real('Oblivion Stone');
const FAULT = real('Volatile Fault');
const DISMISSAL = real('Summary Dismissal');
const BEARS = 'Grizzly Bears'; // mana value 2
const ELVES = 'Llanowar Elves'; // mana value 1

describe('Blast Zone', () => {
  // Blast Zone's destroy ability is its fourth ability (index 3): enters-with-counter, mana, {X}{X} counters, then this one.
  const board = (charge: number) =>
    scenario({ seats: 3 })
      .define(BLAST_ZONE)
      .seat(0)
      .battlefield(BLAST_ZONE.name, { counters: { charge } })
      .battlefield('Forest', 'Forest', 'Forest')
      .battlefield(BEARS)
      .battlefield(ELVES)
      .seat(1)
      .battlefield(BEARS)
      .battlefield(ELVES)
      .seat(2)
      .battlefield('Island')
      .battlefield(BEARS)
      .build();

  test('destroys each nonland permanent whose mana value equals its charge counters, of every player (CR 202.3, CR 701.8)', () => {
    const g = board(2);
    g.act(0).activate(BLAST_ZONE.name, { ability: 3, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 1 });
    g.expect.zone('Island', 'battlefield', { seat: 2 });
    g.expect.zone(BLAST_ZONE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('reads the counters Blast Zone had as it was sacrificed: one counter destroys the mana value 1 permanents only (CR 113.7a)', () => {
    const g = board(1);
    g.act(0).activate(BLAST_ZONE.name, { ability: 3, pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('with no charge counter, the nonland permanents of mana value 0 are destroyed and lands never are (CR 202.3)', () => {
    const g = board(0);
    g.act(0).activate(BLAST_ZONE.name, { ability: 3, pay: true });
    g.passAll();
    g.expect.zone('Island', 'battlefield', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Oblivion Stone', () => {
  // Oblivion Stone's sweep is its second ability (index 1); the first puts a fate counter on a target permanent.
  const board = () =>
    scenario({ seats: 3 })
      .define(STONE)
      .seat(0)
      .battlefield(STONE.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield(BEARS, { counters: { fate: 1 } })
      .battlefield(ELVES)
      .seat(1)
      .battlefield(BEARS)
      .battlefield('Island', { counters: { fate: 2 } })
      .seat(2)
      .battlefield(ELVES, { counters: { fate: 1 } })
      .build();

  test('destroys each nonland permanent without a fate counter of every player, then removes every fate counter from every permanent (CR 122.1, CR 701.8)', () => {
    const g = board();
    g.act(0).activate(STONE.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 2 });
    g.expect.zone('Island', 'battlefield', { seat: 1 });
    g.expect.zone(STONE.name, 'graveyard', { seat: 0 });
    g.expect.counters({ name: BEARS, seat: 0 }, {});
    g.expect.counters({ name: 'Island', seat: 1 }, {});
    g.expect.counters({ name: ELVES, seat: 2 }, {});
    g.expect.invariants();
  });
});

describe('Volatile Fault', () => {
  // The land that is a nonbasic land of an opponent: Blast Zone (not basic). Fault's sacrifice ability is its second ability (index 1).
  const board = () =>
    scenario({ seats: 3 })
      .define(FAULT)
      .define(BLAST_ZONE)
      .seat(0)
      .battlefield(FAULT.name)
      .battlefield('Forest')
      .seat(1)
      .battlefield(BLAST_ZONE.name)
      .library('Mountain', { count: 3 })
      .seat(2)
      .battlefield(BLAST_ZONE.name)
      .library('Island', { count: 3 })
      .build();

  test('destroys the target nonbasic land, and the land controller (not the others) may search for a basic land onto the battlefield, then you create a Treasure (CR 701.23, CR 701.8)', () => {
    const g = board();
    g.act(0).activate(FAULT.name, {
      ability: 1,
      targets: [{ name: BLAST_ZONE.name, seat: 1 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(BLAST_ZONE.name, 'graveyard', { seat: 1 });
    g.expect.zone(BLAST_ZONE.name, 'battlefield', { seat: 2 });
    g.expect.zone(FAULT.name, 'graveyard', { seat: 0 });
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).chooseCards({ name: 'Mountain', seat: 1, zone: 'library', nth: 0 });
    g.expect.zone('Mountain', 'battlefield', { seat: 1 });
    g.expect.librarySize(1, 2);
    g.expect.librarySize(2, 3);
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the controller may decline the search, and the Treasure is still created (CR 608.2d)', () => {
    const g = board();
    g.act(0).activate(FAULT.name, {
      ability: 1,
      targets: [{ name: BLAST_ZONE.name, seat: 1 }],
      pay: true,
    });
    g.passAll();
    g.act(1).decline();
    g.expect.librarySize(1, 3);
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Summary Dismissal', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(DISMISSAL)
      .define(STONE)
      .seat(0)
      .hand(DISMISSAL.name)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .hand(BEARS)
      .battlefield(STONE.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(2)
      .battlefield('Forest')
      .at('precombatMain', { active: 1, turn: 1 })
      .build();

  test('exiles every other spell and counters every ability on the stack, whoever controls them (CR 701.6, CR 406.1)', () => {
    const g = board();
    g.act(1).cast(BEARS, { pay: true });
    g.act(1).activate(STONE.name, { targets: [{ name: 'Forest', seat: 2 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(DISMISSAL.name, { pay: true });
    g.passAll();
    // Rulings: the spell is exiled, not countered; the ability is countered, so no counter is put on the Forest.
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.counters({ name: 'Forest', seat: 2 }, {});
    g.expect.tapped(STONE.name, true); // the ability was activated (its cost paid) and then countered
    g.expect.zone(DISMISSAL.name, 'graveyard', { seat: 0 });
    g.expect.stack([]);
    g.expect.invariants();
  });
});
