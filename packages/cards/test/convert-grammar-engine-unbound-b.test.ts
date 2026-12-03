// Eldrazi Unbound deck, group B (the stack): Not of This World, read from its real Oracle text and run by the engine.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const NOT = real('Not of This World');

test('every card is valid', () => {
  for (const card of [NOT] as readonly CardDefinition[]) expect(validateCard(card)).toEqual([]);
});

const FILLER = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const COLOSSUS = 'SYNTHETIC Free Colossus'; // a 7/7 creature
const WALL = 'Wall of Stone';

describe('Not of This World', () => {
  // Seat 1 (the active player) casts a Bolt; seat 0 holds the counterspell with the given lands.
  const game = (lands: readonly string[]) =>
    scenario()
      .define(NOT)
      .seat(0)
      .hand('Not of This World')
      .library(...FILLER)
      .battlefield(BEARS, COLOSSUS, ...lands)
      .seat(1)
      .hand('Lightning Bolt')
      .library(...FILLER)
      .battlefield('Mountain', 'Mountain', WALL)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();

  test('it counters a spell that targets a permanent of the caster', () => {
    const g = game(Array.from({ length: 7 }, () => 'Plains'));
    g.act(1).cast('Lightning Bolt', { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'], pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('it counters a spell that targets a player or a permanent of another player only if one of its targets is a permanent of the caster', () => {
    const g = game(Array.from({ length: 7 }, () => 'Plains'));
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.expect.illegal(0, { cast: 'Not of This World' });
  });

  test('a spell aimed at a permanent of its own controller is not a target', () => {
    const g = game(Array.from({ length: 7 }, () => 'Plains'));
    g.act(1).cast('Lightning Bolt', { targets: [{ name: WALL, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    g.expect.illegal(0, { cast: 'Not of This World' });
  });

  test('it counters an activated ability that targets a permanent of the caster', () => {
    const g = scenario()
      .define(NOT)
      .seat(0)
      .hand('Not of This World')
      .library(...FILLER)
      .battlefield(BEARS, ...Array.from({ length: 7 }, () => 'Plains'))
      .seat(1)
      .library(...FILLER)
      .battlefield('SYNTHETIC Spark Pinger')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).activate('SYNTHETIC Spark Pinger', { targets: [{ name: BEARS, zone: 'battlefield' }] });
    g.act(1).pass();
    g.act(0).cast('Not of This World', { targets: [{ name: 'SYNTHETIC Spark Pinger (ability)', zone: 'stack' }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('it costs nothing when it targets a spell that targets a creature of the caster with power 7 or greater', () => {
    const g = game([]);
    g.act(1).cast('Lightning Bolt', {
      targets: [{ name: COLOSSUS, zone: 'battlefield' }],
      pay: true,
    });
    g.act(1).pass();
    g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'] });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone('Not of This World', 'graveyard', { seat: 0 });
  });

  test('it costs full price when the creature the spell targets has power below 7', () => {
    const g = game([]);
    g.act(1).cast('Lightning Bolt', { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    // The question "may it be cast at all?" assumes the most favourable target (CR 601.2c comes before 601.2f); with the target chosen the full {7} is due and nothing pays it.
    expect(() => g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'], pay: true })).toThrow();
  });

  test('a creature of the opponent with power 7 does not reduce the cost, in a game of four seats', () => {
    const g = scenario({ seats: 4 })
      .define(NOT)
      .seat(0)
      .hand('Not of This World')
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(1)
      .hand('Lightning Bolt')
      .library(...FILLER)
      .battlefield('Mountain', COLOSSUS)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: [{ name: COLOSSUS, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    // The question "may it be cast at all?" assumes the most favourable target (CR 601.2c comes before 601.2f); with the target chosen the full {7} is due and nothing pays it.
    expect(() => g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'], pay: true })).toThrow();
  });
});
