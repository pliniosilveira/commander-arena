/**
 * "Return any number of other creature cards with total power X or less from your graveyard to the battlefield" (Moorland Rescuer, CR 208.1): the decision overlay refuses a set of
 * graveyard cards whose total power is too high before the engine would, and says why. Pure models, no DOM.
 */
import type { ChooseCardsDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { foundHint, foundReady } from '../src/ui/decisions/cards-picker';

const decision: ChooseCardsDecision = {
  id: 'd1',
  seat: 0,
  kind: 'chooseCards',
  source: 'o99',
  purpose: 'move',
  zone: 'graveyard',
  legal: ['o1', 'o2', 'o3'],
  min: 0,
  max: 3,
  reveal: true,
  prompt:
    'Choose any number of cards with total power 4 or less from your graveyard to put onto the battlefield',
  maxTotalPower: { limit: 4, values: { o1: 3, o2: 2, o3: 1 } },
};

describe('total power in the decision overlay', () => {
  test('none, and a set within the total, may be confirmed', () => {
    expect(foundReady([], decision)).toBe(true);
    expect(foundReady(['o1', 'o3'], decision)).toBe(true);
    expect(foundHint(['o1', 'o3'], decision)).toBeNull();
  });

  test('a set above the total is refused, with the reason', () => {
    expect(foundReady(['o1', 'o2'], decision)).toBe(false);
    expect(foundHint(['o1', 'o2'], decision)).toContain('total power 4 or less');
  });
});
