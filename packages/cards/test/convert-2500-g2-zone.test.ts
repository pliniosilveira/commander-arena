// Loading Zone: its REAL Oracle text through the grammar with no override, played through applyAction. Every kind of counter put on a creature, Spacecraft or Planet of its controller is
// doubled (CR 614.1a, 122.6), as it is put or as the permanent enters.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const ZONE = real('Loading Zone');
const GROW = spell('Grow', 'Put two +1/+1 counters and a flying counter on target creature.');
const BEAR = creature('Bear', '');
const EGG = creature('Egg', '~ enters with three +1/+1 counters on it.', 0, 0);
const SHIP = made({
  name: 'SYNTHETIC Ship',
  manaCost: '{0}',
  typeLine: 'Artifact — Spacecraft',
  oracleText: '{T}: Put a charge counter on ~.',
});
const CARDS = [ZONE, GROW, BEAR, EGG, SHIP];

type Game = ReturnType<typeof table>;
const countersOf = (g: Game, name: string, kind: string) => {
  const id = g.state.battlefield.find((i) => zoneNames(g, [i])[0] === name);
  return id === undefined ? -1 : (g.state.objects[id]?.counters[kind as never] ?? 0);
};

describe('Loading Zone', () => {
  test('doubles each kind on a creature of its controller, and twice over with two', () => {
    const g = table(CARDS, (b) => b.seat(0).battlefield(ZONE.name, BEAR.name).hand(GROW.name));
    g.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect([countersOf(g, BEAR.name, '+1/+1'), countersOf(g, BEAR.name, 'flying')]).toEqual([4, 2]);
    const two = table(CARDS, (b) =>
      b.seat(0).battlefield(ZONE.name, ZONE.name, BEAR.name).hand(GROW.name),
    );
    two.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
    settle(two);
    expect(countersOf(two, BEAR.name, '+1/+1')).toBe(8);
  });

  test('another player creature is not doubled', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).battlefield(ZONE.name).hand(GROW.name).seat(2).battlefield(BEAR.name),
    );
    g.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(countersOf(g, BEAR.name, '+1/+1')).toBe(2);
  });

  test('a creature that enters with counters, and a Spacecraft that is no creature', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).battlefield(ZONE.name, SHIP.name).hand(EGG.name),
    );
    g.act(0).cast(EGG.name, { pay: true });
    settle(g);
    expect(countersOf(g, EGG.name, '+1/+1')).toBe(6);
    g.act(0).activate(SHIP.name);
    settle(g);
    expect(countersOf(g, SHIP.name, 'charge')).toBe(2);
  });
});
