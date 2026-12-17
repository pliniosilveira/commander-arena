/** The words of the amount "the amount of life you've lost this turn" (Greven, Predator Captain; CR 119.3): said in the card text of the game. */
import { expect, test } from 'vitest';
import { amountPhrase } from '../src/game/amount-text';

test('the amount names the life the controller lost this turn', () => {
  expect(amountPhrase({ kind: 'controllerLifeLostThisTurn' })).toBe(
    'the amount of life you lost this turn',
  );
});
