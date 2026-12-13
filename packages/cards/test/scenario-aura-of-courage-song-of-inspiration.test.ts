// Aura of Courage deck: Song of Inspiration read from its real Oracle text and run by the engine, at two and three seats.
// "Choose up to two target permanent cards in your graveyard. Roll a d20 and add the total mana value of those cards. 1—14 | Return those cards to your hand. 15+ | Return those cards to your hand. You gain life equal to their total mana value."
// Pins: CR 706.2 (the d20 is one draw of the seeded generator, plus the modifier), CR 202.3 (mana value of the cards, added up), CR 608.2c (the targets are "those cards").
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SPELL = real('Song of Inspiration');
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
// Serra Angel has mana value 5 and Grizzly Bears 2: together 7.
const TOTAL = 7;

function board(seed: number, seats: 2 | 3, targets: 'both' | 'one'): ScenarioGame {
  const b = scenario({ seats }).seed(seed).define(SPELL);
  const me = b.seat(0);
  me.library(...Array.from({ length: 5 }, () => 'Island'))
    .hand(SPELL.name)
    .battlefield('Forest', { count: 6 })
    .graveyard('Serra Angel');
  if (targets === 'both') me.graveyard('Grizzly Bears');
  b.seat(1).library(...Array.from({ length: 5 }, () => 'Plains'));
  if (seats === 3) b.seat(2).library(...Array.from({ length: 5 }, () => 'Swamp'));
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

function d20(g: ScenarioGame): number {
  return nextInt(g.state.rng, 20)[0] + 1;
}

describe('Song of Inspiration', () => {
  for (const seats of [2, 3] as const) {
    test(`returns both cards, and gains their total mana value only on a total of 15 or more, at ${seats} seats`, () => {
      const seen = new Set<boolean>();
      for (const seed of SEEDS) {
        const g = board(seed, seats, 'both');
        const total = d20(g) + TOTAL;
        const life = g.state.seats[0]?.life ?? 0;
        g.act(0).cast(SPELL.name, {
          pay: true,
          targets: [
            { name: 'Serra Angel', zone: 'graveyard' },
            { name: 'Grizzly Bears', zone: 'graveyard' },
          ],
        });
        g.passAll();
        g.expect.zone('Serra Angel', 'hand', { seat: 0, count: 1 });
        g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 1 });
        g.expect.life(0, total >= 15 ? life + TOTAL : life);
        seen.add(total >= 15);
        g.expect.invariants();
      }
      expect(seen.size).toBe(2);
    });
  }

  test('with one target the total is that card’s mana value', () => {
    for (const seed of SEEDS) {
      const g = board(seed, 2, 'one');
      const total = d20(g) + 5;
      const life = g.state.seats[0]?.life ?? 0;
      g.act(0).cast(SPELL.name, {
        pay: true,
        targets: [{ name: 'Serra Angel', zone: 'graveyard' }],
      });
      g.passAll();
      g.expect.zone('Serra Angel', 'hand', { seat: 0, count: 1 });
      g.expect.life(0, total >= 15 ? life + 5 : life);
    }
  });
});
