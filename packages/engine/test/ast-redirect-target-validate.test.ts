// The validator of a redirection to a target creature and of a delayed "dies" ability with a target slot of its own (CR 614.9, 603.7, 115.1): the effects of Heroic Sacrifice-like spells.
// The run of the real wording is in packages/cards/test/parser-avengers-heroic-sacrifice.test.ts.
import { describe, expect, test } from 'vitest';
import type { Effect, TargetSpec } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const MINE: TargetSpec = {
  id: 't1',
  what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
};
const OWN: TargetSpec = {
  id: 'own',
  min: 0,
  what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
} as never;

const card = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Test Sacrifice',
    manaCost: ['W'],
    types: ['instant'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'test',
    spell: { targets: [MINE], effect },
  });

const redirect = (extra: Record<string, unknown> = {}): Effect =>
  ({
    kind: 'redirectDamageTo',
    to: { kind: 'target', id: 't1' },
    permanents: { types: ['creature'], controller: 'you' },
    duration: 'untilEndOfTurn',
    ...extra,
  }) as never;

const delayed = (extra: Record<string, unknown> = {}): Effect =>
  ({
    kind: 'delayedDies',
    objects: { kind: 'target', id: 't1' },
    targets: [OWN],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'putCountersOf',
          from: { kind: 'triggerSubject' },
          to: { kind: 'target', id: 'own' },
        },
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
      ],
    },
    ...extra,
  }) as never;

describe('redirectDamageTo a target', () => {
  test('a target and the permanents it covers are valid', () => {
    expect(validateCard(card(redirect()))).toEqual([]);
  });

  test('the permanents filter may not name a zone or another owner', () => {
    expect(
      validateCard(card(redirect({ permanents: { types: ['creature'], zone: 'graveyard' } })))
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(card(redirect({ permanents: { types: ['creature'], controller: 'opponent' } })))
        .length,
    ).toBeGreaterThan(0);
  });

  test('a target the spell does not declare is rejected', () => {
    expect(
      validateCard(card(redirect({ to: { kind: 'target', id: 'nope' } }))).length,
    ).toBeGreaterThan(0);
  });
});

describe('delayedDies with a target slot of its own', () => {
  test('is valid with the effect that reads the dead creature and the new target', () => {
    expect(validateCard(card(delayed()))).toEqual([]);
  });

  test('an effect that names a target the ability does not declare is rejected', () => {
    expect(validateCard(card(delayed({ targets: [] }))).length).toBeGreaterThan(0);
  });
});
