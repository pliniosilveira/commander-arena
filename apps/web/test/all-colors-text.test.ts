/** The web wording of the Painbow all-colors primitives (pure models, no DOM): "is all colors" and "+1/+1 for each of its colors". */
import { expect, test } from 'vitest';
import { lordWording } from '../src/game/static-text';

test('a permanent that is all colors says so', () => {
  expect(lordWording({ kind: 'allColors' }, { noun: 'creature' })).toBe(
    'This creature is all colors',
  );
});
