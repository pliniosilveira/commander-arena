// "For each graveyard with seven or more cards in it" (`graveyardsWithAtLeast`, a static +N/+N). Pins: CR 404.1 (graveyard), CR 613.4c (a static +N/+N). Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const creature = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Graveyard Counter',
    manaCost: ['2'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC',
    abilities,
  });

const staticBonus = (amount: unknown): Ability =>
  ({
    kind: 'static',
    static: { kind: 'modifyPt', subject: { kind: 'this' }, power: amount, toughness: 0 },
  }) as Ability;

describe('graveyardsWithAtLeast as a static bonus', () => {
  test('plain, with or without a factor', () => {
    expect(
      validateCard(creature([staticBonus({ kind: 'graveyardsWithAtLeast', atLeast: 7 })])),
    ).toEqual([]);
    expect(
      validateCard(
        creature([staticBonus({ kind: 'graveyardsWithAtLeast', atLeast: 7, factor: 2 })]),
      ),
    ).toEqual([]);
  });

  test('a count of fewer than one card, a fraction or a missing count is refused', () => {
    for (const atLeast of [0, -1, 1.5, undefined]) {
      expect(
        validateCard(creature([staticBonus({ kind: 'graveyardsWithAtLeast', atLeast })])).length,
        String(atLeast),
      ).toBeGreaterThan(0);
    }
  });

  test('a factor of 0 or a fraction is refused', () => {
    for (const factor of [0, 1.5]) {
      expect(
        validateCard(creature([staticBonus({ kind: 'graveyardsWithAtLeast', atLeast: 7, factor })]))
          .length,
      ).toBeGreaterThan(0);
    }
  });

  test('an effect cannot read it: it is a static ability’s bonus only', () => {
    const draw = {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
      effect: {
        kind: 'draw',
        player: { kind: 'you' },
        count: { kind: 'graveyardsWithAtLeast', atLeast: 7 },
      } as unknown as Effect,
    } as Ability;
    expect(validateCard(creature([draw])).length).toBeGreaterThan(0);
  });
});
