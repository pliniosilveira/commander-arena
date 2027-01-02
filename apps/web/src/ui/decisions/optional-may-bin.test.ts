import type { ConfirmOptionalDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { optionalAsk } from './optional';

describe('the question of a top card that may go to the graveyard', () => {
  test('names the card and says what each button does', () => {
    const d = { mayBin: { card: 'Llanowar Elves' } } as ConfirmOptionalDecision;
    expect(optionalAsk(d, new Map())).toEqual({
      prompt:
        'Llanowar Elves is on top of your library. Put it into your graveyard, or keep it on top?',
      yes: 'Put into graveyard',
      no: 'Keep on top',
      cancellable: false,
    });
  });
});
