// validateCard for the Eldrazi Incursion deck (issue 115), group E1 (SYNTHETIC cards defined here): the reduction of colored mana only (CR 118.7, Morophon, the Boundless), the
// mana value parity filter and the group restriction of blockers (CR 202.3, 509.1a, 611.2c, Twins of Discord) and bloodthirst (CR 702.54a), printed and granted.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (abilities: readonly Ability[]) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Test Incursion',
      manaCost: ['3'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: 2,
      toughness: 2,
      oracleText: 'test',
      abilities: [...abilities],
    }),
  ).map((i) => `${i.path}: ${i.message}`);

const restrict = (creatures: unknown, restriction = 'cantBlock'): Ability => ({
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  effect: {
    kind: 'restrictGroup',
    creatures,
    restriction,
    duration: 'untilEndOfTurn',
  } as unknown as Effect,
});

describe('the registry lists what the engine runs', () => {
  test.each([
    'static:colorCostReduction',
    'selector:manaValueParity',
    'effect:restrictGroup',
    'keyword:bloodthirst',
  ] as const)('%s', (ref) => {
    expect(isFeatureSupported(ref)).toBe(true);
  });
});

describe('colorCostReduction', () => {
  const reduction = (colors: unknown, spells: unknown = { controller: 'you' }): Ability => ({
    kind: 'static',
    static: { kind: 'colorCostReduction', spells, colors } as never,
  });

  test('one to five different colors of spells being cast', () => {
    expect(issues([reduction(['W', 'U', 'B', 'R', 'G'])])).toEqual([]);
    expect(issues([reduction(['G'], { controller: 'you', types: ['creature'] })])).toEqual([]);
  });

  test('no color, a repeated color or colorless is refused', () => {
    expect(issues([reduction([])]).length).toBe(1);
    expect(issues([reduction(['W', 'W'])]).length).toBe(1);
    expect(issues([reduction(['C'])]).length).toBe(1);
  });

  test('the spell itself or a zone is refused', () => {
    expect(issues([reduction(['W'], { kind: 'this' })]).length).toBe(1);
    expect(issues([reduction(['W'], { controller: 'you', zone: 'stack' })]).length).toBe(1);
  });
});

describe('restrictGroup of cantBlock by mana value parity', () => {
  test('odd or even creatures that cannot block this turn', () => {
    expect(issues([restrict({ types: ['creature'], manaValueParity: 'odd' })])).toEqual([]);
    expect(issues([restrict({ types: ['creature'], manaValueParity: 'even' })])).toEqual([]);
  });

  test('another parity word or another restriction (one a group rule change does not give) is refused', () => {
    expect(issues([restrict({ types: ['creature'], manaValueParity: 'prime' })]).length).toBe(1);
    expect(issues([restrict({ types: ['creature'] }, 'cantBeBlocked')]).length).toBe(1);
  });
});

describe('bloodthirst', () => {
  const grant = (subject: unknown, count = 2): Ability => ({
    kind: 'static',
    static: {
      kind: 'grantKeyword',
      subject,
      keyword: { kind: 'bloodthirst', count },
    } as never,
  });

  test('printed, with a positive number', () => {
    expect(issues([{ kind: 'keyword', keyword: { kind: 'bloodthirst', count: 1 } }])).toEqual([]);
    expect(
      issues([{ kind: 'keyword', keyword: { kind: 'bloodthirst', count: 0 } }]).length,
    ).toBeGreaterThan(0);
  });

  test('given to a group by a static ability, read as each permanent enters', () => {
    const group = {
      kind: 'filter',
      filter: { types: ['creature'], colorless: true, controller: 'you' },
      other: true,
    };
    expect(issues([grant(group)])).toEqual([]);
  });

  test('given to the permanent itself is refused: it has entered already', () => {
    expect(issues([grant({ kind: 'this' })]).length).toBeGreaterThan(0);
  });
});
