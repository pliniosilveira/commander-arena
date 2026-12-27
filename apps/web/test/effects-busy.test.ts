/** What the game-over pop-up waits for (`effects-busy.ts`). */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clearEffectsBusy, effectsBusyNow, markEffectsBusy } from '../src/ui/board/effects-busy';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  clearEffectsBusy();
  vi.useRealTimers();
});

describe('effects busy', () => {
  test('lasts as long as the longest animation, and clearing ends it', () => {
    markEffectsBusy(3000);
    markEffectsBusy(1000);
    vi.advanceTimersByTime(2999);
    expect(effectsBusyNow()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(effectsBusyNow()).toBe(false);
    markEffectsBusy(3000);
    clearEffectsBusy();
    expect(effectsBusyNow()).toBe(false);
  });

  test('nothing to play is not busy', () => {
    markEffectsBusy(0);
    expect(effectsBusyNow()).toBe(false);
  });
});
