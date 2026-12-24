// "Each of up to X targets" (Crackle with Power, CR 115.1, 601.2b-c) and "each of X targets" (Meteor Blast) of a spell with an X: the target slot `countX` may be any target, a player too,
// with `min` 0 (up to X) or with no `min` (exactly X). The base card is the engine fixture SYNTHETIC Dream Burn, its slot replaced.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';

const BASE = 'SYNTHETIC Dream Burn'; // {X}{R} sorcery: X damage to any target

function withSlot(extra: Record<string, unknown>) {
  const card = syntheticCard(BASE);
  const face = card.faces[0];
  const spell = face?.spell;
  if (face === undefined || spell === null || spell === undefined) throw new Error('no spell');
  const slot = { id: 't1', what: { kind: 'anyTarget' }, ...extra };
  return { ...card, faces: [{ ...face, spell: { ...spell, targets: [slot] } }] } as never;
}

describe('countX of any target (up to X)', () => {
  test('the engine lists the feature', () => {
    expect(isFeatureSupported('selector:countXAnyTarget')).toBe(true);
  });

  test('min 0 allows any target', () => {
    expect(validateCard(withSlot({ countX: true, min: 0 }))).toEqual([]);
  });

  test('no min (exactly X) allows any target', () => {
    expect(validateCard(withSlot({ countX: true }))).toEqual([]);
  });

  test.each([
    ['a min above 0', { countX: true, min: 1 }],
    ['a max', { countX: true, min: 0, max: 2 }],
    ['any number', { countX: true, min: 0, anyNumber: true }],
  ])('refused: %s', (_name, extra) => {
    expect(validateCard(withSlot(extra)).length).toBeGreaterThan(0);
  });
});
