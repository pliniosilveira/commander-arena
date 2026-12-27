import { describe, expect, test } from 'vitest';
import { triggerWording } from './trigger-text';

describe('the words of a trigger', () => {
  test('a batch of sacrificed Foods (Camellia) and a life loss during your turn (Kefka)', () => {
    expect(
      triggerWording(
        { kind: 'permanentSacrificed', by: 'you', filter: { subtypes: ['Food'] }, batch: true },
        {},
      ),
    ).toBe('Whenever you sacrifice one or more Foods');
    expect(triggerWording({ kind: 'lifeLost', who: 'opponent', duringTurn: 'you' }, { self: 'Kefka' })).toBe(
      'Whenever an opponent loses life during your turn',
    );
  });
});
