// Berserker's Frenzy: the words the board shows for its cast restriction (CR 509.1).
import { describe, expect, test } from 'vitest';
import { cantCastWording } from '../src/game/angels-text';

describe("Berserker's Frenzy words", () => {
  test('when the spell can be cast', () => {
    expect(
      cantCastWording({
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: { kind: 'not', term: { kind: 'beforeBlockers' } },
      }),
    ).toBe('Cast this spell only before combat or during combat before blockers are declared');
  });
});
