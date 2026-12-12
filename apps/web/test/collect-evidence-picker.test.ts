/**
 * "As an additional cost to cast this spell, you may collect evidence 8" (CR 701.59a): the decision overlay refuses a set of graveyard cards whose total mana value is too low before
 * the engine would, says why, and treats none as declining. Pure models, no DOM.
 */
import type { ChooseCardsDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { foundDetail, foundHint, foundReady } from '../src/ui/decisions/cards-picker';

const decision: ChooseCardsDecision = {
  id: 'd1',
  seat: 0,
  kind: 'chooseCards',
  source: 'o99',
  purpose: 'exile',
  zone: 'graveyard',
  legal: ['o1', 'o2', 'o3'],
  min: 0,
  max: 3,
  reveal: true,
  prompt: 'You may collect evidence 8.',
  forCost: true,
  minTotalManaValue: { amount: 8, values: { o1: 5, o2: 4, o3: 1 } },
};

describe('collect evidence in the decision overlay', () => {
  test('none is declining and may be confirmed', () => {
    expect(foundReady([], decision)).toBe(true);
    expect(foundHint([], decision)).toBeNull();
  });

  test('a set below the total is refused, with the reason', () => {
    expect(foundReady(['o1', 'o3'], decision)).toBe(false);
    expect(foundHint(['o1', 'o3'], decision)).toContain('total mana value 8 or greater');
  });

  test('a set at or above the total may be confirmed', () => {
    expect(foundReady(['o1', 'o2'], decision)).toBe(true);
    expect(foundReady(['o1', 'o2', 'o3'], decision)).toBe(true);
  });

  test('the bar says the total so far', () => {
    expect(foundDetail(decision, ['o1', 'o3'])).toContain('total mana value 6 (8 needed)');
  });
});
