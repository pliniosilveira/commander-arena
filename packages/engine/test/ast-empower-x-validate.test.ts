// validateCard for "Empower Jace X, where X is ..." (CR 701.71a, 107.3c) and the amount "the number of planeswalker types among planeswalkers you control" (CR 205.3j,
// `planeswalkerTypesAmong`). Cards are SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const rite = (effect: unknown) =>
  singleFace({
    name: 'SYNTHETIC Test Empower X',
    manaCost: ['1', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'test',
    spell: { effect: effect as Effect },
  });
const gate = (effect: unknown) => validateCard(rite(effect)).map((i) => `${i.path}: ${i.message}`);
const WALKERS = { types: ['planeswalker'], controller: 'you' };

describe('empower Jace with an amount', () => {
  test('a count read at resolution is valid', () => {
    expect(
      gate({
        kind: 'empowerJace',
        amount: {
          kind: 'countOf',
          filter: { types: ['land'], subtypes: ['Island'], controller: 'you' },
        },
      }),
    ).toEqual([]);
  });

  test('a fixed amount still has to be a positive whole number', () => {
    expect(gate({ kind: 'empowerJace', amount: 0 })).not.toEqual([]);
    expect(gate({ kind: 'empowerJace', amount: 1.5 })).not.toEqual([]);
  });

  test("X with no X in the spell's cost is refused (CR 107.3a)", () => {
    expect(gate({ kind: 'empowerJace', amount: { kind: 'x' } })).not.toEqual([]);
  });
});

describe('planeswalkerTypesAmong', () => {
  test('is a supported amount', () => {
    expect(isFeatureSupported('amount:planeswalkerTypesAmong')).toBe(true);
  });

  test('of planeswalkers on the battlefield is valid', () => {
    expect(
      gate({ kind: 'proliferate', times: { kind: 'planeswalkerTypesAmong', filter: WALKERS } }),
    ).toEqual([]);
  });

  test('refuses another zone, power and no filter', () => {
    const times = (filter: unknown) =>
      gate({ kind: 'proliferate', times: { kind: 'planeswalkerTypesAmong', filter } });
    expect(times({ ...WALKERS, zone: 'graveyard' })).not.toEqual([]);
    expect(times({ ...WALKERS, power: { op: 'gte', value: 1 } })).not.toEqual([]);
    expect(times(undefined)).not.toEqual([]);
  });
});
