// Bill Potts (the real card of the golden corpus): "Whenever you cast an instant or sorcery spell that targets only Bill Potts or activate an ability that targets only Bill Potts, copy that
// spell or ability. You may choose new targets for the copy. This ability triggers only once each turn." Pins CR 115.9c, 603.2 and 707.10.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const BILL = real('Bill Potts');
const PUMP = synthetic('SYNTHETIC Grow', {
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
const TOOL = synthetic('SYNTHETIC Tool', {
  types: ['artifact'],
  power: null,
  toughness: null,
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      targets: [{ id: 'c', what: { kind: 'object', filter: { types: ['creature'] } } }],
      effect: {
        kind: 'addCounters',
        objects: { kind: 'target', id: 'c' },
        counter: '+1/+1',
        count: 1,
      },
    },
  ],
} as never);

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [BILL, PUMP, TOOL]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(BILL.name, TOOL.name, 'Forest', 'Forest')
    .hand(PUMP.name, PUMP.name)
    .library('Forest');
  b = b.seat(1).library('Forest');
  b = b.seat(2).library('Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

const counters = (g: ReturnType<typeof game>) =>
  getView(g.state, 0).battlefield.find((p) => p.name === BILL.name)?.counters['+1/+1'];

describe('Bill Potts', () => {
  test('copies a spell aimed only at her, once a turn, shared with abilities', () => {
    const g = game();
    g.act(0).cast(`${PUMP.name}[0]`, { pay: true, targets: [BILL.name] });
    g.passAll();
    expect(counters(g)).toBe(2);
    g.act(0).activate(TOOL.name, { pay: true, targets: [BILL.name] });
    g.passAll();
    expect(counters(g)).toBe(3);
    g.expect.invariants();
  });

  test('copies an activated ability aimed only at her', () => {
    const g = game();
    g.act(0).activate(TOOL.name, { pay: true, targets: [BILL.name] });
    g.passAll();
    expect(counters(g)).toBe(2);
  });
});
