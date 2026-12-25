// The card picker and the cost "Exile two creature cards from a single graveyard" (CR 404.1, `chooseCards.sameGraveyard`): cards of two graveyards cannot be sent. SYNTHETIC decision.
import { describe, expect, test } from 'vitest';
import { activationCostPart } from '../src/game/cost-text';
import { foundHint, foundReady } from '../src/ui/decisions/cards-picker';

const decision = { min: 2, max: 2, sameGraveyard: { 1: 0, 2: 0, 3: 1 } } as never;

describe('from a single graveyard', () => {
  test('only two cards of one graveyard can be confirmed', () => {
    expect(foundReady([1, 2] as never, decision)).toBe(true);
    expect(foundReady([1, 3] as never, decision)).toBe(false);
    expect(foundHint([1, 3] as never, decision)).toBe('Choose cards from one graveyard');
  });

  test('the cost reads as written', () => {
    const cost = {
      kind: 'exileFromGraveyard',
      filter: { types: ['creature'] },
      count: 2,
      singleGraveyard: true,
    } as const;
    expect(activationCostPart(cost)).toContain('from a single graveyard');
  });
});
