/** The slot of a card that just died or was exiled (`departing.ts`): it is kept, and nothing moves into it, while its effect plays. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  clearSlots,
  departingNow,
  heldRow,
  holdSlot,
  releaseSlots,
} from '../src/ui/board/departing';

const row = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (list: readonly { id: string }[]) => list.map((o) => o.id);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  clearSlots();
  vi.useRealTimers();
});

describe('heldRow', () => {
  test('the departed card keeps its place and a newcomer waits', () => {
    const next = heldRow(row('a', 'b', 'c'), row('a', 'c', 'd'), new Set(['b']));
    expect(ids(next)).toEqual(['a', 'b', 'c']);
  });

  test('without a departure in the row, or once it is over, the row is the current one', () => {
    expect(ids(heldRow(row('a', 'b'), row('a', 'd'), new Set(['z'])))).toEqual(['a', 'd']);
    expect(ids(heldRow(row('a', 'b'), row('a', 'd'), new Set()))).toEqual(['a', 'd']);
  });

  test('a card that left some other way does not stay', () => {
    expect(ids(heldRow(row('a', 'b', 'c'), row('a'), new Set(['b'])))).toEqual(['a', 'b']);
  });
});

describe('holdSlot', () => {
  test('frees the slot when the effect ends, and clearSlots frees all at once', () => {
    holdSlot('a', 1000);
    holdSlot('b', 3000);
    vi.advanceTimersByTime(1000);
    expect([...departingNow()]).toEqual(['b']);
    clearSlots();
    expect(departingNow().size).toBe(0);
  });

  test('a card back on the battlefield is drawn again at once (a cancelled sacrifice)', () => {
    holdSlot('a', 1000);
    holdSlot('b', 1000);
    releaseSlots([{ id: 'a' }, { id: 'c' }]);
    expect([...departingNow()]).toEqual(['b']);
  });
});
