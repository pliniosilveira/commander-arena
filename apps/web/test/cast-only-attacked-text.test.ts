// Heavy Fog: the words the board shows for its cast restriction (CR 508.6).
import { describe, expect, test } from 'vitest';
import { cantCastWording } from '../src/game/angels-text';

describe('Heavy Fog words', () => {
  test('when the spell can be cast', () => {
    expect(
      cantCastWording({
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: {
          kind: 'not',
          term: {
            kind: 'and',
            terms: [
              { kind: 'duringStep', step: 'declareAttackers' },
              { kind: 'youWereAttackedThisCombat' },
            ],
          },
        },
      }),
    ).toBe(
      "Cast this spell only during the declare attackers step and only if you've been attacked this step",
    );
  });
});
