// CasualAgent and the search that puts its card into the hand or the graveyard (CR 608.2d, 701.23; Dina's Guidance): accepting is the graveyard, so the agent declines and keeps the card.
import type { ConfirmOptionalDecision, GameView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { confirmOptional } from '../src/casual-permanents';

describe('the agent and "put it into your hand or graveyard"', () => {
  test('it keeps the card found in its hand', () => {
    const decision = {
      kind: 'confirmOptional',
      seat: 0,
      purpose: 'searchPut',
      putZone: 'graveyard',
      sourceOracleText: '',
    } as unknown as ConfirmOptionalDecision;
    const view = { viewer: 0, seats: [{ id: 0 }] } as unknown as GameView;
    expect(confirmOptional(decision, view)).toEqual({ kind: 'declineOptional' });
  });
});
