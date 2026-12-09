// Legends' Legacy deck (issue 165), group G3: Ashling the Pilgrim ("{1}{R}: Put a +1/+1 counter on Ashling. If this is the third time this ability has resolved this turn, remove all +1/+1
// counters from Ashling, and it deals that much damage to each creature and each player.", CR 608.2c, 122.1, 120.3, 603.10a), the real card read through the grammar with no override.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');

describe('Ashling the Pilgrim', () => {
  const ASHLING = real('Ashling the Pilgrim');
  const WALL = parsed('SYNTHETIC Ashling Wall', 'Creature — Wall', 'Defender', {
    manaCost: '{2}',
    power: '0',
    toughness: '5',
  });
  const BEAR = parsed('SYNTHETIC Ashling Bear', 'Creature — Bear', '', {
    manaCost: '{1}',
    power: '2',
    toughness: '3',
  });

  const build = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(ASHLING)
      .define(WALL)
      .define(BEAR)
      .seat(0)
      .library(...FILLER)
      .battlefield(ASHLING.name, WALL.name)
      .battlefield('Mountain', { count: 8 });
    b.seat(1)
      .library(...FILLER)
      .battlefield(BEAR.name, WALL.name);
    if (seats === 3)
      b.seat(2)
        .library(...FILLER)
        .battlefield(BEAR.name);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  const activate = (g: ReturnType<typeof build>) => {
    g.act(0).activate(ASHLING.name, { pay: true });
    g.passAll();
  };

  test('the real card is valid', () => {
    expect(validateCard(ASHLING)).toEqual([]);
  });

  test('the first two resolutions only add a counter', () => {
    const g = build();
    activate(g);
    g.expect.counters(ASHLING.name, { '+1/+1': 1 });
    activate(g);
    g.expect.counters(ASHLING.name, { '+1/+1': 2 });
    g.expect.life(0, 40);
    g.expect.life(1, 40);
  });

  test('the third resolution removes every counter and deals that much damage to each creature and each player (CR 608.2c)', () => {
    const g = build();
    activate(g);
    activate(g);
    activate(g);
    // Three counters removed: 3 damage to each creature (the 3-toughness bear and Ashling's 1/1 body, which has no counter left, die; the 5-toughness walls survive) and each player.
    g.expect.zone(ASHLING.name, 'graveyard');
    g.expect.zone(BEAR.name, 'graveyard');
    g.expect.zone(WALL.name, 'battlefield', { seat: 0 });
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    g.expect.life(0, 37);
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('the ability counts resolutions, not activations: three activated at once resolve one after the other', () => {
    const g = build();
    g.act(0).activate(ASHLING.name, { pay: true });
    g.act(0).activate(ASHLING.name, { pay: true });
    g.act(0).activate(ASHLING.name, { pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.life(1, 37);
  });

  test('at a table of three it damages every player', () => {
    const g = build(3);
    activate(g);
    activate(g);
    activate(g);
    g.expect.life(0, 37);
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.zone(BEAR.name, 'graveyard', { seat: 2 });
  });
});
