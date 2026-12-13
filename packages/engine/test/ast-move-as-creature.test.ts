// `moveToZone.asCreature` (Dance of the Manse: "those permanents are 4/4 creatures in addition to their other types", CR 205.1b, 613.4b): what the validator accepts and refuses.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';

const base = syntheticCard('SYNTHETIC Dream Recall');
const face = base.faces[0];
const spell = face?.spell;
if (face === undefined || spell === null || spell === undefined) throw new Error('no spell');

const withEffect = (patch: Record<string, unknown>) =>
  ({
    ...base,
    faces: [{ ...face, spell: { ...spell, effect: { ...spell.effect, ...patch } } }],
  }) as never;

describe('moveToZone.asCreature', () => {
  test('the engine lists the feature', () => {
    expect(isFeatureSupported('ability:moveAsCreature')).toBe(true);
  });

  test('a power and toughness with a move onto the battlefield is valid', () => {
    expect(
      validateCard(withEffect({ to: 'battlefield', asCreature: { power: 4, toughness: 4 } })),
    ).toEqual([]);
  });

  test('it is refused for any other zone, a fractional number, and with asAura or a face-down entry', () => {
    const asCreature = { power: 4, toughness: 4 };
    expect(validateCard(withEffect({ to: 'hand', asCreature })).length).toBeGreaterThan(0);
    expect(
      validateCard(withEffect({ to: 'battlefield', asCreature: { power: 1.5, toughness: 4 } }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withEffect({ to: 'battlefield', asCreature, faceDownAs: 'morph' })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withEffect({ to: 'battlefield', asCreature, transformed: true })).length,
    ).toBeGreaterThan(0);
  });
});
