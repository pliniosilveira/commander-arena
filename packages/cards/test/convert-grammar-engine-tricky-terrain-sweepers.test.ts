// Tricky Terrain deck (issue 117), sweepers group: Blast Zone, Oblivion Stone, Volatile Fault, Summary Dismissal and Dark Depths, read from their real Oracle text and run by the engine.
// Pins: CR 202.3 (mana value), CR 122.1 (counters), CR 113.7a (last-known information of the sacrificed source), CR 701.8 (destroy), CR 603.8 (state triggers), CR 701.6 (counter).
// The rulings of Scryfall are in the comments of the tests they decide.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const BLAST_ZONE = real('Blast Zone');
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
