// The number a permanent asks for as it enters (Talion; CR 607.2d, 614.12a): the casual agent picks 2.
import type { ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { chooseOptionAnswer } from '../src/casual-options';

test('a number from 1 to 10 is answered with 2', () => {
  const options = Array.from({ length: 10 }, (_, i) => String(i + 1));
  const d = { kind: 'chooseOption', options } as unknown as ChooseOptionDecision;
  expect(chooseOptionAnswer({} as GameView, d)).toEqual({ kind: 'chooseOption', option: '2' });
});
