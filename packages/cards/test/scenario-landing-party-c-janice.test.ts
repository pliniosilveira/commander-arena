// Landing Party deck, group C: Janice Rand, Essential Aide, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// "Whenever a commander you control enters or attacks, put a +1/+1 counter on it, then reveal cards from the top of your library until you reveal a land card. Put that card onto the
// battlefield tapped and the rest on the bottom of your library in a random order."
// Pins: CR 903.3 (any commander of the controller, not only the one the player chose; a commander of another seat is not one "you control"), CR 603.2 (entering and attacking), CR 701.20 (reveal),
// CR 401.4 (the rest go to the bottom of the library), CR 110.2a (the land enters under the ability's controller). Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const JANICE = real('Janice Rand, Essential Aide');
const BEARS = 'Grizzly Bears';
const FOREST = 'Forest';

const attackWorld = (opts: { commander: boolean; seatOfAttacker?: 0 | 1 }) => {
  const b = scenario({ seats: 3 })
    .define(JANICE)
    .seat(0)
    .library('Serra Angel', 'Sol Ring', FOREST, 'Plains', 'Swamp')
    .battlefield(JANICE.name)
    .battlefield(BEARS, opts.commander ? { commander: true, label: 'cmdr' } : { label: 'cmdr' })
    .seat(1)
    .library('Island', { count: 4 })
    .seat(2)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0, turn: 3 });
  return b.build();
};

describe('Janice Rand, Essential Aide', () => {
  test('a commander I control attacks: it gets a counter, a land comes in tapped and the rest go to the bottom', () => {
    const g = attackWorld({ commander: true });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('cmdr', { player: 1 });
    g.passAll();
    g.expect.counters('cmdr', { '+1/+1': 1 });
    g.expect.zone(FOREST, 'battlefield', { seat: 0 });
    g.expect.tapped(FOREST, true);
    const library = g.state.seats[0]?.library ?? [];
    // 5 cards, 3 revealed (Grizzly Bears, Sol Ring, Forest); the land left: Plains, Island, then the two nonlands.
    expect(library).toHaveLength(4);
    expect(library.slice(0, 2)).toEqual([g.id('Plains'), g.id('Swamp')]);
    expect([...library.slice(2)].sort()).toEqual([g.id('Serra Angel'), g.id('Sol Ring')].sort());
    g.expect.invariants();
  });

  test('a creature that is not a commander does nothing', () => {
    const g = attackWorld({ commander: false });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('cmdr', { player: 1 });
    g.passAll();
    g.expect.counters('cmdr', {});
    g.expect.zone(FOREST, 'library', { seat: 0 });
  });

  test('a commander I control entering from my hand triggers it as well', () => {
    const g = scenario({ seats: 3 })
      .define(JANICE)
      .seat(0)
      .library('Mountain', 'Plains', 'Island')
      .battlefield(JANICE.name)
      .battlefield(FOREST, { count: 2 })
      .hand(BEARS, { commander: true })
      .seat(1)
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
  });

  test('an opponent’s commander attacking is not mine', () => {
    const g = scenario({ seats: 3 })
      .define(JANICE)
      .seat(0)
      .library(FOREST, 'Plains', 'Island')
      .battlefield(JANICE.name)
      .seat(1)
      .library('Island', { count: 4 })
      .battlefield(BEARS, { commander: true, label: 'foe cmdr' })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('foe cmdr', { player: 0 });
    g.passAll();
    g.expect.counters('foe cmdr', {});
    g.expect.zone(FOREST, 'library', { seat: 0 });
  });
});
