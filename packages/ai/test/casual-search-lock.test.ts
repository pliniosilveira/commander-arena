// The casual agent pays to ignore "players can't search libraries" (CR 116.2d) only while its own search waits on the stack.
import type { GameView, PriorityDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseIgnoreSearchLock } from '../src/casual-search-lock';

const view = (controller: number, oracleText: string) =>
  ({ viewer: 0, stack: [{ controller, oracleText }] }) as unknown as GameView;
const offered = {
  options: [{ kind: 'pass' }, { kind: 'ignoreSearchLock', object: 'o7' }],
} as unknown as PriorityDecision;
const TUTOR = 'Search your library for a card, put it into your hand, then shuffle.';

describe('chooseIgnoreSearchLock', () => {
  test('pays for its own search', () => {
    expect(chooseIgnoreSearchLock(view(0, TUTOR), offered)).toEqual({
      kind: 'ignoreSearchLock',
      object: 'o7',
    });
  });

  test('does not pay for another spell or for an opponent', () => {
    expect(chooseIgnoreSearchLock(view(0, 'Draw a card.'), offered)).toBeNull();
    expect(chooseIgnoreSearchLock(view(1, TUTOR), offered)).toBeNull();
  });

  test('does nothing when the engine does not offer it', () => {
    const none = { options: [{ kind: 'pass' }] } as unknown as PriorityDecision;
    expect(chooseIgnoreSearchLock(view(0, TUTOR), none)).toBeNull();
  });
});
