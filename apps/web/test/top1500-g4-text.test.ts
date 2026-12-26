/** Wheel of Misfortune's secret number on screen: the question and the log line that names no number. */
import type { GameState } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { chooseNumberPrompt } from '../src/ui/decisions/x-picker';

test('a secret number is asked without naming the top of the range', () => {
  expect(
    chooseNumberPrompt({ sourceName: 'SYNTHETIC Wheel', min: 0, max: 1000, secret: true }),
  ).toBe('SYNTHETIC Wheel: secretly choose a number, 0 or greater.');
});

test('the log says that a number was chosen, not which', () => {
  const g = scenario({ seats: 3 }).seat(0).battlefield('Plains').build();
  const state: GameState = g.state;
  const source = state.battlefield[0] ?? 'o0';
  const line = describeEvent(
    { kind: 'secretlyChose', seat: 1, object: source, what: 'number' },
    state,
    state,
    0,
  );
  expect(line?.text).toContain('secretly chooses a number');
  expect(line?.rule).toBe('CR 608.2d');
});
