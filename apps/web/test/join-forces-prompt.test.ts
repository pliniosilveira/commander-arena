// The prompt of a join forces payment (every player is asked into the same effect).
import { describe, expect, test } from 'vitest';
import { payAmountPrompt } from '../src/ui/decisions/x-picker';

describe('payAmountPrompt', () => {
  test('a join forces question says so, not "ability"', () => {
    expect(
      payAmountPrompt({
        sharedBy: 0,
        max: 3,
        sourceName: 'Minds Aglow',
        cost: [{ kind: 'mana', symbols: ['1'] }],
      }),
    ).toBe('Join forces: pay any amount of mana for Minds Aglow. You can pay up to 3.');
  });
});
