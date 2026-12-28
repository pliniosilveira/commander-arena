// Library of Leng in the web UI (CR 614.1a, 701.9c): the words of the question and the log line that names no hidden card. SYNTHETIC cards; no real card data.
import type { ObjectId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import {
  confirmLabel,
  foundBadge,
  foundDetail,
  foundReady,
} from '../src/ui/decisions/cards-picker';

const d = {
  purpose: 'discardToTop' as const,
  min: 0,
  max: 2,
};
const a = 'o1' as ObjectId;
const b = 'o2' as ObjectId;

describe('the question', () => {
  test('none or some, in the order picked', () => {
    const decision = d as never;
    expect(foundReady([], d as never)).toBe(true);
    expect(confirmLabel(decision, [], 'hand')).toBe("Don't put on top");
    expect(confirmLabel(decision, [a], 'hand')).toBe('Put on top');
    expect(foundBadge(decision, [a, b], b)).toBe('2nd from top');
    expect(foundDetail(decision, [a])).toContain('the first you pick ends on top');
  });
});

describe('the log', () => {
  const event = { kind: 'discarded', seat: 1, object: a, to: b, toLibrary: true } as const;
  const state = { seats: [{}, {}], objects: {}, lki: {}, casting: null } as never;

  test('names the card to its owner only', () => {
    expect(describeEvent(event, state, state, 0)?.text).toBe(
      'Opponent discards a card and puts it on top of their library.',
    );
    expect(describeEvent(event, state, state, 1)?.text).toContain('on top of your library');
  });
});
