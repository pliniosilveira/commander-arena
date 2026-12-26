// Danny Pink (the real card of the golden corpus): "Creatures you control have "Whenever one or more counters are put on this creature for the first time each turn, draw a card."" Pins
// CR 122.6, 603.2: one draw per creature and turn, even from separate instances of putting, again the next turn, and not for another player's creature.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const DANNY = real('Danny Pink');
const BEAR = synthetic('SYNTHETIC Bear', { power: 1, toughness: 1 });
const PUMP = synthetic('SYNTHETIC Pump', {
  types: ['instant'],
  manaCost: ['G'],
  power: null,
  toughness: null,
  spell: {
    targets: [{ id: 'c', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: {
      kind: 'addCounters',
      objects: { kind: 'target', id: 'c' },
      counter: '+1/+1',
      count: 1,
    },
  },
});

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [DANNY, BEAR, PUMP]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(DANNY.name, BEAR.name, 'Forest', 'Forest', 'Forest', 'Forest')
    .hand(PUMP.name, PUMP.name, PUMP.name)
    .library('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  b = b.seat(1).battlefield(BEAR.name).library('Forest', 'Forest');
  b = b.seat(2).library('Forest', 'Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Danny Pink', () => {
  test('draws once for each of its creatures, only the first time in a turn', () => {
    const g = game();
    const hand = () => g.state.seats[0]?.hand.length ?? 0;
    const bear = { name: BEAR.name, seat: 0 } as const;
    g.act(0).cast(`${PUMP.name}[0]`, { pay: true, targets: [bear] });
    g.passAll();
    expect(hand()).toBe(3);
    g.act(0).cast(`${PUMP.name}[0]`, { pay: true, targets: [bear] });
    g.passAll();
    expect(hand()).toBe(2);
    // Another player's creature has no such ability.
    g.act(0).cast(PUMP.name, { pay: true, targets: [{ name: BEAR.name, seat: 1 }] });
    g.passAll();
    expect(hand()).toBe(1);
    g.expect.invariants();
  });
});
