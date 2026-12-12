// validateCard for the target limit "total mana value N or less" (Rampaging Yao Guai; CR 115.1, 202.3, 608.2b) and the filter "power different from its base power"
// (Jason Bright; CR 208.4b). Cards are SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const sorcery = (target: unknown, x = false) =>
  singleFace({
    name: 'SYNTHETIC Test Total',
    manaCost: x ? ['X', 'W'] : ['1', 'W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'test',
    spell: {
      effect: { kind: 'destroy', objects: { kind: 'target', id: 'victims' } } as Effect,
      targets: [{ id: 'victims', ...(target as object) }],
      ...(x ? { x: true } : {}),
    } as never,
  });
const issues = (target: unknown, x = false) =>
  validateCard(sorcery(target, x)).map((i) => `${i.path}: ${i.message}`);
const what = { kind: 'object', filter: { types: ['artifact'] } };

describe('totalManaValueAtMost', () => {
  test('the registry lists it', () => {
    expect(isFeatureSupported('selector:totalManaValueAtMost')).toBe(true);
    expect(isFeatureSupported('selector:powerDiffersFromBase')).toBe(true);
  });

  test('a number with any number of targets is valid', () => {
    expect(issues({ what, anyNumber: true, totalManaValueAtMost: 3 })).toEqual([]);
  });

  test('up to a number of targets is valid, and a fixed number is not', () => {
    expect(issues({ what, min: 0, max: 3, totalManaValueAtMost: 8 })).toEqual([]);
    expect(issues({ what, min: 1, max: 3, totalManaValueAtMost: 8 })).not.toEqual([]);
  });

  test('X is valid in a spell with an X', () => {
    expect(issues({ what, anyNumber: true, totalManaValueAtMost: { kind: 'x' } }, true)).toEqual(
      [],
    );
  });

  test.each([
    ['a negative number', { what, anyNumber: true, totalManaValueAtMost: -1 }],
    ['a fraction', { what, anyNumber: true, totalManaValueAtMost: 1.5 }],
    ['one target only', { what, totalManaValueAtMost: 3 }],
    [
      'both a total power and a total mana value',
      { what, anyNumber: true, totalManaValueAtMost: 3, totalPowerAtMost: 3 },
    ],
  ])('%s is refused', (_label, target) => {
    expect(issues(target)).not.toEqual([]);
  });
});
