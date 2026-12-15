// `ObjectFilter.toughnessAtMost` ("each creature with toughness X or less, where X is ..."). Pins: CR 208.1 (power and toughness), CR 107.3c (X), CR 608.2c, CR 611.2c. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const creature = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Toughness Limit',
    manaCost: ['2'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC',
    abilities,
  });

const bounce = (filter: ObjectFilter): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    effect: { kind: 'moveToZone', objects: { kind: 'each', filter }, to: 'hand' },
  }) as Ability;

const ISLANDS = { kind: 'countOf', filter: { subtypes: ['Island'], controller: 'you' } } as const;

describe('toughnessAtMost', () => {
  test('a number or a count of the game is read by an each selector', () => {
    for (const toughnessAtMost of [3, ISLANDS] as const) {
      expect(
        validateCard(
          creature([bounce({ types: ['creature'], controller: 'opponent', toughnessAtMost })]),
        ),
      ).toEqual([]);
    }
  });

  test('an amount that reads an X, or any other amount, is refused', () => {
    for (const toughnessAtMost of [{ kind: 'x' }, { kind: 'lifeGainedThisTurn' }] as const) {
      expect(
        validateCard(creature([bounce({ types: ['creature'], toughnessAtMost })])).length,
      ).toBeGreaterThan(0);
    }
  });

  test('it replaces toughness: both set is refused', () => {
    expect(
      validateCard(
        creature([
          bounce({
            types: ['creature'],
            toughness: { cmp: 'atMost', value: 2 },
            toughnessAtMost: 3,
          }),
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('a target slot does not read it', () => {
    const ability = {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'target',
          id: 't1',
          spec: { what: { filter: { types: ['creature'], toughnessAtMost: 3 } } },
        },
        to: 'hand',
      },
    } as unknown as Ability;
    expect(validateCard(creature([ability])).length).toBeGreaterThan(0);
  });
});
