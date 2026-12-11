// Leaves-the-battlefield abilities trigger when a phased-in permanent leaves the game because its owner leaves the game (CR 603.6c, 800.4a). The abilities of the players
// still in the game see it; the leaving player's own abilities left with them (CR 800.4a, 800.4d). Leaving the game is no move to a graveyard or to exile, so an ability that
// names the zone the permanent went to does not trigger. Pins: CR 603.6c (Handling Triggered Abilities), 603.10a (look back in time), 800.4a (leaving the game), 104.3a
// (concede). The watchers are SYNTHETIC (`src/cards/fixtures/synthetic-triggers-more.ts`); Grizzly Bears is a real fixture.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const RIVAL_WATCHER = 'SYNTHETIC Rival Departure Watcher'; // a creature an opponent controls leaves: gain 1
const OWN_WATCHER = 'SYNTHETIC Departure Watcher'; // a creature you control leaves: gain 1
const EXILE_WATCHER = 'SYNTHETIC Exile Watcher'; // a permanent is put into exile from the battlefield: gain 1
const LEAVER = 'SYNTHETIC Leaver any'; // this creature leaves the battlefield: gain 1
const LEAVER_GRAVEYARD = 'SYNTHETIC Leaver graveyard'; // this creature leaves and is put into a graveyard: gain 1
const FILLER = Array.from({ length: 10 }, () => 'Plains');

const three = () =>
  scenario({ seats: 3 })
    .seat(0)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER);

describe('CR 603.6c: a permanent leaves the game with its owner', () => {
  test('an opponent of the leaving player sees its creature leave the battlefield', () => {
    const g = three()
      .seat(0)
      .battlefield(RIVAL_WATCHER)
      .seat(1)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).concede();
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(2, 40);
    g.expect.invariants();
  });

  test('the controller of a creature the leaving player owns sees "a creature you control" leave', () => {
    const g = three()
      .seat(2)
      .battlefield(OWN_WATCHER)
      .seat(1)
      .battlefield(BEARS, { controller: 2 })
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).concede();
    g.passAll();
    g.expect.life(2, 41);
    g.expect.noObject(BEARS);
  });

  test('the creature’s own "when this leaves the battlefield" triggers for the player still in the game who controlled it', () => {
    const g = three()
      .seat(1)
      .battlefield(LEAVER, { controller: 2 })
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).concede();
    g.passAll();
    g.expect.life(2, 41);
  });

  test('the same when the owner leaves by losing to a state-based action', () => {
    const g = three()
      .seat(0)
      .battlefield(RIVAL_WATCHER)
      .seat(1)
      .life(0)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).pass();
    g.expect.hasLost(1);
    g.passAll();
    g.expect.life(0, 41);
  });

  test('the leaving player’s own ability does not trigger: it left the game with them (CR 800.4a)', () => {
    const g = three()
      .seat(1)
      .battlefield(OWN_WATCHER, BEARS)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).concede();
    g.expect.stack([]);
    g.expect.life(0, 40);
    g.expect.life(2, 40);
  });

  test('the mirror: leaving the game is not a move to exile or to a graveyard, so an ability that names that zone does not trigger', () => {
    const g = three()
      .seat(0)
      .battlefield(EXILE_WATCHER)
      .seat(1)
      .battlefield(BEARS)
      .battlefield(LEAVER_GRAVEYARD, { controller: 2 })
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).concede();
    g.expect.stack([]);
    g.expect.life(0, 40);
    g.expect.life(2, 40);
  });

  test('the mirror: a card in the leaving player’s hand is not a permanent, so nothing triggers', () => {
    const g = three()
      .seat(0)
      .battlefield(RIVAL_WATCHER)
      .seat(1)
      .hand(BEARS)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).concede();
    g.expect.stack([]);
    g.expect.life(0, 40);
  });
});
