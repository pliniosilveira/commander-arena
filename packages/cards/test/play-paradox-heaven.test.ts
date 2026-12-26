// Heaven Sent (the real card of the golden corpus): "III — This Saga deals 1 damage to each opponent. Then if an opponent has 0 or less life, draw seven cards. Otherwise, exile this Saga and
// you may cast it this turn." Pins CR 714.2 (chapter abilities), 704.5a (no state-based action while the ability resolves) and 601.3 (the permission to cast it from exile).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './play-paradox-helpers';

const SENT = real('Heaven Sent');

function game(life: number) {
  let b = scenario({ seats: 3 }).define(SENT);
  b = b
    .seat(0)
    .battlefield(SENT.name, { counters: { lore: 2 } })
    .battlefield('Island', 'Mountain')
    .library(...Array.from({ length: 10 }, () => 'Forest'));
  b = b.seat(1).life(life).library('Forest');
  b = b.seat(2).library('Forest');
  const g = b.at('upkeep', { active: 0 }).build();
  g.advanceTo('precombatMain');
  g.passAll();
  return g;
}

describe('Heaven Sent', () => {
  test('while every opponent keeps life, it goes to exile and may be cast again this turn', () => {
    const g = game(20);
    expect(g.state.seats[1]?.life).toBe(19);
    g.expect.zone(SENT.name, 'exile');
    g.act(0).cast(SENT.name, { pay: true });
    g.passAll();
    g.expect.zone(SENT.name, 'battlefield');
    g.expect.invariants();
  });

  test('when an opponent has no life left, its controller draws seven and it is not exiled', () => {
    const g = game(1);
    expect(g.state.seats[0]?.hand.length).toBe(8);
    g.expect.zone(SENT.name, 'graveyard');
  });
});
