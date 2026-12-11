// "Remove all counters from all permanents and exile all tokens." read through the grammar (the real Oracle text of Aether Snap, from the golden corpus) and played through
// applyAction. Pins: CR 122.1 (counters), CR 111.1 (tokens), CR 111.7 and 704.5d (a token that leaves the battlefield ceases to exist), CR 608.2c (instructions in order), CR 403.3
// (counters on a player are not on a permanent). Scryfall ruling (2004-12-01), unverified here: counters on non-permanents (suspended cards, poison counters on players) are unaffected.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SNAP = real('Aether Snap');
const SOLDIERS = parsed(
  'SYNTHETIC Make Soldiers',
  'Sorcery',
  'Create two 1/1 white Soldier creature tokens.',
  { manaCost: '{W}', colors: ['W'] },
);
const BEARS = 'Grizzly Bears';
const ELVES = 'Giant Spider';

describe('Aether Snap', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(SNAP)
      .define(SOLDIERS)
      .seat(0)
      .hand(SNAP.name, SOLDIERS.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Plains')
      .battlefield(BEARS, { label: 'mine', counters: { '+1/+1': 2, flying: 1 } })
      .poison(2)
      .energy(3)
      .seat(1)
      .battlefield(ELVES, { counters: { '-1/-1': 1 } })
      .battlefield('Forest', { counters: { charge: 3 } })
      .poison(1)
      .seat(2)
      .battlefield(BEARS, { label: 'third', counters: { '+1/+1': 1 } })
      .at('precombatMain', { active: 0 })
      .build();

  test('the grammar reads it as two instructions in order: remove all counters, then exile the tokens', () => {
    const effect = SNAP.faces[0]?.spell?.effect;
    expect(effect?.kind).toBe('sequence');
    if (effect?.kind !== 'sequence') return;
    expect(effect.effects.map((e) => e.kind)).toEqual(['removeAllCounters', 'exile']);
  });

  test('removes every kind of counter from the permanents of every player (CR 122.1)', () => {
    const g = board();
    g.act(0).cast(SNAP.name, { pay: true });
    g.passAll();
    g.expect.counters('mine', {});
    g.expect.counters(ELVES, {});
    g.expect.counters('Forest', {});
    g.expect.counters('third', {});
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('counters on players are not on permanents and stay (CR 122.1)', () => {
    const g = board();
    g.act(0).cast(SNAP.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.poison).toBe(2);
    expect(g.state.seats[1]?.poison).toBe(1);
    g.expect.energy(0, 3);
  });

  test('exiles every token of every player, and a token in exile ceases to exist (CR 111.7, 704.5d)', () => {
    const g = scenario({ seats: 3 })
      .define(SNAP)
      .define(SOLDIERS)
      .seat(0)
      .hand(SOLDIERS.name, SNAP.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Plains', 'Plains')
      .battlefield(BEARS)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 2 });
    g.act(0).cast(SNAP.name, { pay: true });
    g.passAll();
    g.expect.noObject('Soldier', { zone: 'battlefield' });
    g.expect.noObject('Soldier', { zone: 'exile' });
    expect(g.state.exile).toEqual([]);
    // The nontoken creature is not exiled.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});
