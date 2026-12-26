// Dan Lewis (the real card of the golden corpus): "Noncreature, non-Equipment artifacts you control are Equipment in addition to their other types and have "Equipped creature gets +1/+0"
// and equip {1}." Pins CR 205.1b, 613.6 (the set is fixed by the first layer), 702.6a (equip) and 704.5p (an Equipment that stops being one becomes unattached).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const DAN = real('Dan Lewis');
const TRINKET = synthetic('SYNTHETIC Trinket', {
  types: ['artifact'],
  power: null,
  toughness: null,
});
const GOLEM = synthetic('SYNTHETIC Golem', {
  types: ['artifact', 'creature'],
  power: 1,
  toughness: 1,
});
const BEAR = synthetic('SYNTHETIC Bear', { power: 1, toughness: 1 });
const KILL = synthetic('SYNTHETIC Kill', {
  types: ['instant'],
  manaCost: ['R'],
  power: null,
  toughness: null,
  spell: {
    targets: [{ id: 'c', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 'c' } },
  },
});

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [DAN, TRINKET, GOLEM, BEAR, KILL]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(DAN.name, TRINKET.name, GOLEM.name, BEAR.name, 'Mountain', 'Mountain')
    .hand(KILL.name)
    .library('Forest');
  b = b.seat(1).battlefield(TRINKET.name).library('Forest');
  b = b.seat(2).library('Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Dan Lewis', () => {
  test("its controller's noncreature artifacts become Equipment that can be equipped", () => {
    const g = game();
    const find = (name: string, seat = 0) =>
      getView(g.state, 0).battlefield.find((p) => p.name === name && p.controller === seat);
    expect(find(TRINKET.name)?.subtypes).toContain('Equipment');
    expect(find(TRINKET.name, 1)?.subtypes).not.toContain('Equipment');
    expect(find(GOLEM.name)?.subtypes).not.toContain('Equipment');
    g.act(0).activate({ name: TRINKET.name, seat: 0 }, { targets: [BEAR.name], pay: true });
    g.passAll();
    expect(find(TRINKET.name)?.attachedTo).toBe(find(BEAR.name)?.id);
    expect(find(BEAR.name)?.power).toBe(2);
    g.act(0).cast(KILL.name, { pay: true, targets: [DAN.name] });
    g.passAll();
    expect(find(TRINKET.name)?.subtypes).not.toContain('Equipment');
    expect(find(TRINKET.name)?.attachedTo ?? null).toBeNull();
    expect(find(BEAR.name)?.power).toBe(1);
    g.expect.invariants();
  });
});
