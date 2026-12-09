// "Whenever you attack with exactly two creatures, those creatures gain first strike until end of turn, then draw a card. Whenever either of those creatures deals combat damage to a
// player this combat, put a +1/+1 counter on it." (Love on the Battlefield; the SYNTHETIC Pair Rally of src/cards/fixtures/synthetic-avengers-triggers.ts is its twin). Pins: CR 508.1
// and 603.2 (the trigger is about the declaration, the creatures it declared), CR 702.7 (first strike), CR 603.7 and 603.7c (a delayed ability about those creatures only), CR 510.2.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RALLY = 'SYNTHETIC Pair Rally';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(RALLY))).toEqual([]);
});

const board = (seats = 2) => {
  const b = scenario({ seats })
    .define(syntheticCard(RALLY))
    .seat(0)
    .library(...LIBRARY)
    .battlefield(RALLY)
    .battlefield(BEARS, { label: 'a' })
    .battlefield(BEARS, { label: 'b' })
    .battlefield(BEARS, { label: 'c' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(SPIDER, { label: 'spider' });
  return (seats === 3 ? b.seat(2).library(...LIBRARY) : b)
    .at('precombatMain', { active: 0 })
    .build();
};

describe('attacking with exactly two creatures', () => {
  test('both gain first strike, a card is drawn, and a creature that connects gets a counter', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a', 'b']);
    g.passAll();
    g.expect.derived('a', { keywords: ['firstStrike'] });
    g.expect.derived('b', { keywords: ['firstStrike'] });
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.advanceTo('firstStrikeDamage');
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters('a', { '+1/+1': 1 });
    g.expect.counters('b', { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('a creature that is blocked gets no counter: only damage to a player counts', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a', 'b']);
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: 'spider', attacker: 'a' }]);
    g.advanceTo('firstStrikeDamage');
    g.passAll();
    g.expect.counters('a', {});
    g.expect.counters('b', { '+1/+1': 1 });
  });

  test('three attackers: nothing happens (the count is exactly two)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a', 'b', 'c']);
    g.passAll();
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
    g.expect.counters('a', {});
  });

  test('one attacker: nothing happens', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a']);
    g.passAll();
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
  });

  test('at a table of three, the same', () => {
    const g = board(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a', 'b'], { player: 1 });
    g.passAll();
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.advanceTo('firstStrikeDamage');
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters('a', { '+1/+1': 1 });
  });
});
