// The Ruinous Powers deck request (issue 163), group 2. Lines are the real Oracle text of the deck's cards (name replaced by ~) with the nodes the grammar produces.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Plague Drone: "If an opponent would gain life, that player loses that much life instead."', () => {
  const LINE = 'If an opponent would gain life, that player loses that much life instead.';
  test('reads as the life-gain-to-loss replacement for opponents', () => {
    expect(readAll(LINE, 'creature', ['Insect']).abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'lifeGainToLoss', players: 'opponents' } },
    ]);
  });
  test('near misses are dropped', () => {
    for (const text of [
      'If a player would gain life, that player loses that much life instead.',
      'If an opponent would gain life, you lose that much life instead.',
    ]) {
      expect(dropped(text, 'creature').text).toBe(text);
    }
    expect(validateCard).toBeDefined();
  });
});
