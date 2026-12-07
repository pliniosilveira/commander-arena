// 20 Ways to Win deck (issue 140), group 8: Approach of the Second Sun, "If this spell was cast from your hand and you've cast another spell named ~ this game, you win the game.
// Otherwise, put ~ into its owner's library seventh from the top and you gain 7 life." The real card, read by the parser and played through the engine.
// Pins: CR 601.2i (the spells cast this game, by name), CR 400.7 (a card that changed zones is a new object), CR 401.7 (Nth from the top), CR 608.2n, CR 104.2b (win the game).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const APPROACH = real('Approach of the Second Sun');
const LIBRARY = Array.from({ length: 12 }, () => 'Forest');

const game = (hand: number, opponent: (b: ReturnType<typeof scenario>) => void = () => {}) => {
  const b = scenario()
    .define(APPROACH)
    .seat(0)
    .library(...LIBRARY)
    .battlefield('Plains', { count: 24 });
  for (let i = 0; i < hand; i += 1) b.hand(APPROACH.name, { label: `a${i}` });
  b.seat(1).library(...LIBRARY);
  opponent(b);
  return b.at('precombatMain', { active: 0 }).build();
};

describe('Approach of the Second Sun', () => {
  test('the first one goes seventh from the top of its owner’s library and gains 7 life', () => {
    const g = game(1);
    g.act(0).cast('a0', { pay: true });
    g.passAll();
    g.expect.life(0, 47);
    g.expect.librarySize(0, 13);
    expect(g.state.seats[0]?.library[6]).toBe(
      g.id({ name: APPROACH.name, zone: 'library', seat: 0 }),
    );
    expect(g.state.result).toBeNull();
    g.expect.invariants();
  });

  test('the second one cast from the hand wins the game', () => {
    const g = game(2);
    g.act(0).cast('a0', { pay: true });
    g.passAll();
    g.act(0).cast('a1', { pay: true });
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });

  test('a first one that was countered still counts', () => {
    const g = game(2, (b) => b.battlefield('Island', { count: 2 }).hand('Counterspell'));
    g.act(0).cast('a0', { pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', {
      pay: true,
      targets: [{ name: APPROACH.name, zone: 'stack', seat: 0 }],
    });
    g.passAll();
    g.expect.life(0, 40);
    g.act(0).cast('a1', { pay: true });
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });
});
