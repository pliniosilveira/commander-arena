import { describe, expect, it } from 'vitest';
import {
  CARD_SCALES,
  currentCardSize,
  readStoredCardSize,
  setCardSize,
} from '../src/ui/panels/card-size';

describe('card size', () => {
  it('starts at the normal size, which changes nothing', () => {
    expect(currentCardSize()).toBe('normal');
    expect(CARD_SCALES.normal).toBe(1);
  });

  it('grows with each step', () => {
    expect(CARD_SCALES.large).toBeGreaterThan(CARD_SCALES.normal);
    expect(CARD_SCALES.xlarge).toBeGreaterThan(CARD_SCALES.large);
  });

  it('applies a choice, and survives storage that is not there', () => {
    setCardSize('xlarge', true);
    expect(currentCardSize()).toBe('xlarge');
    expect(() => readStoredCardSize()).not.toThrow();
    setCardSize('normal', false);
  });
});
