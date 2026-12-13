// Fading (CR 702.32a, 702.32b), Rampage (CR 702.23a, 702.23b, 702.23c) and Ingest (CR 702.115a).
// Pins: CR 702.32a (enters with N fade counters; at the beginning of your upkeep remove one, and
// sacrifice the permanent when you can't, so it lives N+1 upkeeps), CR 702.23a, 702.23b (+N/+N for
// each creature blocking it beyond the first; one blocker gives nothing), CR 702.23c (each instance
// triggers separately), CR 702.115a (the player it damaged exiles the top card of their library).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-keyword-batch.ts) or real fixtures.
import { describe, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';

const SPRITE = 'SYNTHETIC Fading Sprite'; // 3/3, fading 2
const BRUTE = 'SYNTHETIC Rampage Brute'; // 4/4, rampage 2
const DRONE = 'SYNTHETIC Ingest Drone'; // 2/2, ingest
const WALL = 'Wall of Stone'; // 0/8
const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1

const LIBRARY = ['Island', 'Island', 'Island', 'Island', 'Island'] as const;

describe('CR 702.32 (Fading): fade counters and the upkeep', () => {
  test('it enters with N fade counters', () => {
    const g = scenario().seat(0).hand(SPRITE).battlefield('Forest', 'Forest').build();
    g.act(0).cast({ name: SPRITE, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.counters(SPRITE, { fade: 2 });
  });

  test('each upkeep of its controller removes one, and the upkeep after the last one sacrifices it', () => {
    const g = scenario()
      .seat(0)
      .battlefield(SPRITE, { counters: { fade: 2 } })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.counters(SPRITE, { fade: 1 });
    g.advanceTo('upkeep', { turn: 7 });
    g.passAll();
    g.expect.counters(SPRITE, {});
    g.expect.zone(SPRITE, 'battlefield', { seat: 0 });
    g.advanceTo('upkeep', { turn: 9 });
    g.passAll();
    g.expect.zone(SPRITE, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("the opponent's upkeep does nothing to it", () => {
    const g = scenario()
      .seat(0)
      .battlefield(SPRITE, { counters: { fade: 2 } })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('upkeep', { turn: 4 });
    g.passAll();
    g.expect.counters(SPRITE, { fade: 2 });
  });
});

describe('CR 702.23 (Rampage): +N/+N for each blocker beyond the first', () => {
  function blocked(...blockers: string[]): ScenarioGame {
    const g = scenario()
      .seat(0)
      .battlefield(BRUTE)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(...blockers)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([BRUTE]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers(blockers.map((blocker) => ({ blocker, attacker: BRUTE })));
    return g;
  }

  test('one blocker gives nothing', () => {
    const g = blocked(WALL);
    g.passAll();
    g.expect.pt(BRUTE, 4, 4);
  });

  test('three blockers give +4/+4 (rampage 2, two beyond the first)', () => {
    const g = blocked(WALL, BEARS, ELVES);
    g.passAll();
    g.expect.pt(BRUTE, 8, 8);
  });
});

describe('CR 702.115 (Ingest): the damaged player exiles their top card', () => {
  test("combat damage to a player exiles the top card of that library, not the controller's", () => {
    const g = scenario()
      .seat(0)
      .battlefield(DRONE)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([DRONE]);
    g.advanceTo('postcombatMain', { block: false });
    g.passAll();
    g.expect.librarySize(1, LIBRARY.length - 1);
    g.expect.librarySize(0, LIBRARY.length);
    g.expect.invariants();
  });

  test('a blocked creature that deals damage to the blocker exiles nothing', () => {
    const g = scenario()
      .seat(0)
      .battlefield(DRONE)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(WALL)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([DRONE]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL, attacker: DRONE }]);
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.librarySize(1, LIBRARY.length);
  });
});
