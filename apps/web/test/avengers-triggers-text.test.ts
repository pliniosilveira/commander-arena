// The Avengers Assemble deck, group "triggers": the words the board shows for the tap and attack triggers of Captain America, Living Legend and Love on the Battlefield (CR 701.26a, 508.1).
import { describe, expect, test } from 'vitest';
import { triggerWording } from '../src/game/trigger-text';

describe('Avengers triggers words', () => {
  const ctx = { self: 'this creature' };

  test('a creature of yours becomes tapped during your turn, the first time', () => {
    expect(
      triggerWording(
        {
          kind: 'becomesTapped',
          what: { types: ['creature'], controller: 'you' },
          duringTurn: 'you',
          firstTimeEachTurn: true,
        },
        ctx,
      ),
    ).toBe(
      "Whenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn",
    );
  });

  test('you attack with exactly two creatures', () => {
    expect(
      triggerWording({ kind: 'attackBatch', who: 'you', atLeast: 2, exactly: true }, ctx),
    ).toBe('Whenever you attack with exactly two creatures');
  });
});
