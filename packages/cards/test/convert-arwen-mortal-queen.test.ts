// Arwen, Mortal Queen: a SYNTHETIC card with the Oracle wording, read by the grammar and played by the engine. CR 115.1, 122.1b, 122.6, 608.2b, 608.2c, 704.5g.
import { getLegalActions, type SeatId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const ARWEN = parsed(
  'SYNTHETIC Parsed Queen',
  'Legendary Creature — Elf Noble',
  '~ enters with an indestructible counter on her.\n{1}, Remove an indestructible counter from ~: Another target creature gains indestructible until end of turn. Put a +1/+1 counter and a lifelink counter on that creature and a +1/+1 counter and a lifelink counter on ~.',
  { manaCost: '{1}{G}{W}', power: '2', toughness: '2' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const SHOCK = parsed('SYNTHETIC Parsed Shock', 'Instant', '~ deals 2 damage to target creature.', {
  manaCost: '{R}',
});

const game = () => {
  let b = scenario({ seats: 2 });
  for (const def of [ARWEN, BEAR, SHOCK]) b = b.define(def);
  for (let s = 0; s < 2; s += 1) b = b.seat(s as SeatId).library('Island', 'Forest');
  return b;
};

/** Arwen on the battlefield with her counter, a Bear to give it to and a Shock for the opponent. */
const board = () => {
  const g = game()
    .seat(0)
    .hand(ARWEN.name)
    .battlefield('Forest', 'Forest', 'Plains', 'Forest', BEAR.name)
    .seat(1)
    .hand(SHOCK.name)
    .battlefield('Mountain', 'Mountain')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(ARWEN.name, { pay: true });
  g.passAll();
  return g;
};

describe('Arwen, Mortal Queen', () => {
  test('she enters with an indestructible counter', () => {
    const g = board();
    g.expect.counters(ARWEN.name, { indestructible: 1 });
  });

  test('the counter moves the gift to another creature, and both get a +1/+1 and a lifelink counter', () => {
    const g = board();
    g.act(0).activate(ARWEN.name, { targets: [BEAR.name], pay: true });
    g.expect.counters(ARWEN.name, {});
    g.passAll();
    g.expect.counters(ARWEN.name, { '+1/+1': 1, lifelink: 1 });
    g.expect.counters(BEAR.name, { '+1/+1': 1, lifelink: 1 });
    // The Bear has indestructible until end of turn: 2 damage on a 3/3 is not lethal, and 2 more destroys nothing.
    g.act(0).pass();
    g.act(1).cast(SHOCK.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield');
    g.expect.damage(BEAR.name, 2);
  });

  test('without the counter the ability cannot be activated again', () => {
    const g = board();
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'activate')).toBe(true);
    g.act(0).activate(ARWEN.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'activate')).toBe(false);
  });

  test('a target that leaves before it resolves means no counters for anyone (ruling)', () => {
    const g = board();
    g.act(0).activate(ARWEN.name, { targets: [BEAR.name], pay: true });
    g.act(0).pass();
    g.act(1).cast(SHOCK.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard');
    g.expect.counters(ARWEN.name, {});
  });

  test('removing the counter is a cost: 2 damage already dealt destroys her first (ruling)', () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast(SHOCK.name, { targets: [ARWEN.name], pay: true });
    g.passAll();
    g.expect.zone(ARWEN.name, 'battlefield');
    g.act(0).activate(ARWEN.name, { targets: [BEAR.name], pay: true });
    g.expect.zone(ARWEN.name, 'graveyard');
    g.passAll();
    g.expect.counters(BEAR.name, { '+1/+1': 1, lifelink: 1 });
  });

  test('she cannot target herself', () => {
    const g = board();
    expect(() => g.act(0).activate(ARWEN.name, { targets: [ARWEN.name], pay: true })).toThrow();
  });
});
