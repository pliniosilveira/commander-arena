// The sorceries of the Upgrades Unleashed Neon Dynasty Commander deck: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played
// through applyAction in an engine scenario with three seats. Pins: CR 701.24 (Shuffle), 701.20a (Reveal), 110.2a, 401.4, 401.5, 111.7, 101.4.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

describe('Collision of Realms', () => {
  const collision = real('Collision of Realms');

  test('it is valid', () => {
    expect(validateCard(collision)).toEqual([]);
  });

  test('three seats: the players who shuffled a nontoken creature reveal until a creature, the player with none does not', () => {
    const lands = ['Plains', 'Plains', 'Plains', 'Plains'];
    const g = scenario({ seats: 3 })
      .define(collision)
      .seed(7)
      .seat(0)
      .hand(collision.name)
      .pool('RRRRRRRR')
      .battlefield('Grizzly Bears')
      .library(...lands)
      .seat(1)
      .library('Grizzly Bears', ...lands)
      .seat(2)
      .battlefield('Grizzly Bears', 'Grizzly Bears')
      .library(...lands)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(collision.name, { pay: true });
    g.passAll();
    const creatures = (seat: number): number =>
      g.state.battlefield.filter((id) => g.state.objects[id]?.owner === seat).length;
    // Seats 0 and 2 shuffled a nontoken creature in and put one creature card back; seat 1 had none and keeps its library (and its Bears) as it was.
    expect(creatures(0)).toBe(1);
    expect(creatures(1)).toBe(0);
    expect(creatures(2)).toBe(1);
    expect(g.state.seats[0]?.library.length).toBe(4);
    expect(g.state.seats[1]?.library.length).toBe(5);
    expect(g.state.seats[2]?.library.length).toBe(5);
    g.expect.invariants();
  });
});

describe("Smoke Spirits' Aid", () => {
  const smoke = real("Smoke Spirits' Aid");

  test('it is valid', () => {
    expect(validateCard(smoke)).toEqual([]);
  });

  test('three seats: a token attached to each target, and the Aura it dies with pays the Treasure to the caster', () => {
    const g = scenario({ seats: 3 })
      .define(smoke)
      .seat(0)
      .hand(smoke.name, 'Lightning Bolt')
      .pool('RRRRRRRR')
      .battlefield('Grizzly Bears', { label: 'bears0' })
      .seat(1)
      .battlefield('Grizzly Bears', { label: 'bears1' })
      .seat(2)
      .battlefield('Grizzly Bears', { label: 'bears2' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(smoke.name, { x: 3, targets: ['bears0', 'bears1', 'bears2'], pay: true });
    g.passAll();
    expect(g.find({ name: 'Smoke Blessing' })).toHaveLength(3);
    const life = g.state.seats[1]?.life ?? 0;
    g.act(0).cast('Lightning Bolt', { targets: ['bears1'], pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(life - 1);
    expect(g.find({ name: 'Treasure', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: 'Smoke Blessing' })).toHaveLength(2);
    g.expect.invariants();
  });
});
