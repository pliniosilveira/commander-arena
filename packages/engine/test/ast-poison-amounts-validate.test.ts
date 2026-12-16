// "For each poison counter your opponents have" (`opponentsPoisonCounters`, a static +N/+N or an effect's amount) and "for each poison counter its controller has"
// (`affectedControllerPoison`, a `modifyPt` effect's amount). Pins: CR 122.1 (poison counters on a player), CR 102.2 (opponents), CR 613.4c (a static +N/+N).
// Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const creature = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Poison Counter',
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
    static: { kind: 'modifyPt', subject: { kind: 'this' }, power: amount, toughness: amount },
  }) as Ability;

const shrink = (amount: unknown): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
    effect: {
      kind: 'modifyPt',
      objects: { kind: 'each', filter: { types: ['creature'], controller: 'opponent' } },
      power: amount,
      toughness: amount,
      duration: 'untilEndOfTurn',
    } as Effect,
  }) as Ability;

describe('opponentsPoisonCounters as a static bonus', () => {
  test('plain, with or without a factor', () => {
    expect(validateCard(creature([staticBonus({ kind: 'opponentsPoisonCounters' })]))).toEqual([]);
    expect(
      validateCard(creature([staticBonus({ kind: 'opponentsPoisonCounters', factor: -2 })])),
    ).toEqual([]);
  });

  test('a factor of 0 or a fraction is refused', () => {
    for (const factor of [0, 1.5]) {
      expect(
        validateCard(creature([staticBonus({ kind: 'opponentsPoisonCounters', factor })])).length,
      ).toBeGreaterThan(0);
    }
  });
});

describe('affectedControllerPoison in a modifyPt effect', () => {
  test('read by a modifyPt effect, with a factor', () => {
    expect(
      validateCard(creature([shrink({ kind: 'affectedControllerPoison', factor: -1 })])),
    ).toEqual([]);
  });

  test('a factor of 0 is refused', () => {
    expect(
      validateCard(creature([shrink({ kind: 'affectedControllerPoison', factor: 0 })])).length,
    ).toBeGreaterThan(0);
  });

  test('another effect cannot read it', () => {
    const draw = {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
      effect: {
        kind: 'draw',
        player: { kind: 'you' },
        count: { kind: 'affectedControllerPoison' },
      },
    } as unknown as Ability;
    expect(validateCard(creature([draw])).length).toBeGreaterThan(0);
  });
});

describe('opponentCount as a static bonus (Blazing Sunsteel, CR 102.2, 102.3, 613.4c)', () => {
  test('plain, with or without a factor', () => {
    expect(validateCard(creature([staticBonus({ kind: 'opponentCount' })]))).toEqual([]);
    expect(validateCard(creature([staticBonus({ kind: 'opponentCount', factor: 2 })]))).toEqual([]);
  });

  test('a factor of 0 or a fraction is refused', () => {
    for (const factor of [0, 1.5]) {
      expect(
        validateCard(creature([staticBonus({ kind: 'opponentCount', factor })])).length,
      ).toBeGreaterThan(0);
    }
  });
});
