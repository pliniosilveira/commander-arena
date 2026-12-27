/** The costs that return a permanent (web-slinging, "return an Island you control") and cleave as pure models: button labels, log words and the stack badge. Fake views, no DOM. */
import type { ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import {
  ALTERNATIVE_NAMES,
  alternativeBadge,
  alternativeLogWords,
  isNamedAlternative,
} from '../src/game/alt-cost';
import { alternativeLabel } from '../src/ui/decisions/alt-cost';

const card = (alternativeCosts: ObjectView['alternativeCosts']): ObjectView =>
  ({ id: 'o1', name: 'SYNTHETIC', alternativeCosts }) as unknown as ObjectView;

describe('costs that return a permanent, and cleave', () => {
  test('the labels say what is returned', () => {
    const daze = card([
      { kind: 'returnPermanents', cost: ['0'], returnToHand: { subtypes: ['Island'] } },
    ]);
    expect(alternativeLabel('returnPermanents', daze)).toBe(
      'Cast by returning an Island you control to hand',
    );
    const web = card([{ kind: 'webSlinging', cost: ['U'] }]);
    expect(alternativeLabel('webSlinging', web)).toBe(
      'Web-slinging {U}, return a tapped creature you control',
    );
    expect(alternativeLabel('cleave', card([{ kind: 'cleave', cost: ['1', 'U', 'U'] }]))).toBe(
      'Cleave {1}{U}{U}',
    );
  });

  test('names, log words and the badge of a cleaved spell', () => {
    for (const kind of ['returnPermanents', 'webSlinging', 'cleave'] as const) {
      expect(isNamedAlternative(kind)).toBe(true);
      expect(ALTERNATIVE_NAMES[kind]).not.toBe('');
    }
    expect(alternativeLogWords('returnPermanents')).toBe('by returning a permanent to hand');
    expect(alternativeLogWords('webSlinging')).toBe('for its web-slinging cost');
    expect(alternativeBadge({ alternative: 'cleave', zone: 'stack' })?.text).toBe('cleaved');
  });
});
