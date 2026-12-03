// validateCard for the Eldrazi Incursion deck (issue 115), group E2 (SYNTHETIC cards defined here): the filter "unless it's colorless or it's only the color its controller chose"
// (CR 105.2, 101.4, 608.2d, Selective Obliteration), read only by an `each` selector after an `eachPlayerChooses` of the same sequence.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (abilities: readonly Ability[]) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Test Obliteration',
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

const activated = (effect: Effect): Ability => ({
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  effect,
});

const CHOOSE: Effect = {
  kind: 'eachPlayerChooses',
  players: { kind: 'eachPlayer' },
  options: ['white', 'blue', 'black', 'red', 'green'],
};
const filter = { zone: 'battlefield', notColorlessNorOnlyChosenColor: true } as const;
const EXILE: Effect = { kind: 'exile', objects: { kind: 'each', filter } };

describe('the registry lists what the engine runs', () => {
  test('selector:notColorlessNorOnlyChosenColor', () => {
    expect(isFeatureSupported('selector:notColorlessNorOnlyChosenColor')).toBe(true);
  });
});

describe('notColorlessNorOnlyChosenColor', () => {
  test("read by an 'each' selector after an eachPlayerChooses of the same sequence", () => {
    expect(issues([activated({ kind: 'sequence', effects: [CHOOSE, EXILE] })])).toEqual([]);
  });

  test('refused without a choice before it, or before the choice', () => {
    expect(issues([activated(EXILE)]).length).toBe(1);
    expect(issues([activated({ kind: 'sequence', effects: [EXILE, CHOOSE] })]).length).toBe(1);
  });

  test('refused in a target slot and in a static ability', () => {
    expect(
      issues([
        {
          kind: 'activated',
          cost: [{ kind: 'tap' }],
          targets: [{ id: 't1', what: { kind: 'object', filter } }],
          effect: {
            kind: 'sequence',
            effects: [CHOOSE, { kind: 'exile', objects: { kind: 'target', id: 't1' } }],
          },
        },
      ]).length,
    ).toBeGreaterThan(0);
    expect(
      issues([
        {
          kind: 'static',
          static: {
            kind: 'modifyPt',
            subject: {
              kind: 'filter',
              filter: { types: ['creature'], notColorlessNorOnlyChosenColor: true },
            },
            power: 1,
            toughness: 1,
          },
        },
      ]).length,
    ).toBeGreaterThan(0);
  });

  test('a value other than true is refused', () => {
    const bad = {
      kind: 'exile',
      objects: { kind: 'each', filter: { ...filter, notColorlessNorOnlyChosenColor: false } },
    };
    expect(
      issues([activated({ kind: 'sequence', effects: [CHOOSE, bad as unknown as Effect] })]).length,
    ).toBe(1);
  });
});
