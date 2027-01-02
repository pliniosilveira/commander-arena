/** The words of the two turn-log conditions of batch 8 (CR 119.3, 601.2a). Pure models, no DOM. */
import { expect, test } from 'vitest';
import { gameConditionWords } from '../src/game/condition-text';

test('life lost this turn, gained or lost, and a spell cast from the hand', () => {
  expect(gameConditionWords({ kind: 'youLostLifeThisTurn', atLeast: 1 })).toBe(
    'you lost life this turn',
  );
  expect(gameConditionWords({ kind: 'youLostLifeThisTurn', atLeast: 2 })).toBe(
    'you lost 2 or more life this turn',
  );
  expect(gameConditionWords({ kind: 'youLostLifeThisTurn', atLeast: 1, orGained: true })).toBe(
    'you gained or lost life this turn',
  );
  expect(
    gameConditionWords({
      kind: 'not',
      term: { kind: 'spellsCastThisTurn', atLeast: 1, fromHand: true },
    }),
  ).toBe("you haven't cast a spell from your hand this turn");
});
