// The validator of the prevention that also does something (CR 615.5, 615.8, 609.7a, 614.9): `preventDamage` with `once` and `reflect`, `chooseObjects` with `damageSource`, and the
// effect `redirectDamageTo`. The runs of the real cards are in packages/cards/test/convert-grammar-engine-blame-game-prevent.test.ts.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { SUPPORTED_FEATURES, validateCard } from '../src/index';

const withEffect = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Test Shield',
    manaCost: ['W'],
    types: ['instant'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'test',
    spell: { effect },
  });

const choose = (extra: Record<string, unknown> = {}): Effect =>
  ({
    kind: 'chooseObjects',
    id: 'source',
    filter: {},
    count: 1,
    exactly: true,
    damageSource: true,
    ...extra,
  }) as never;

const shield = (extra: Record<string, unknown> = {}): Effect =>
  ({
    kind: 'preventDamage',
    scope: 'all',
    amount: 'all',
    to: { kind: 'you' },
    duration: 'untilEndOfTurn',
    ...extra,
  }) as never;

const seq = (...effects: Effect[]): Effect => ({ kind: 'sequence', effects });

describe('the features', () => {
  test('the new effect and selectors are listed', () => {
    expect(SUPPORTED_FEATURES.effectKinds).toContain('redirectDamageTo');
    expect(SUPPORTED_FEATURES.selectorKinds).toContain('damageReflected');
    expect(SUPPORTED_FEATURES.selectorKinds).toContain('damageSourceChoice');
  });
});

describe('preventDamage with once and reflect', () => {
  test('the shield of a source of the player’s choice is valid', () => {
    const e = seq(
      choose(),
      shield({
        by: { kind: 'chosen', id: 'source' },
        once: true,
        reflect: 'sourceController',
      }),
    );
    expect(validateCard(withEffect(e))).toEqual([]);
  });

  test('a shield for each recipient with the damage dealt back to a creature or its controller is valid', () => {
    const e = seq(
      shield({ byFilter: { controller: 'opponent' }, reflect: 'creatureOrController' }),
    );
    expect(validateCard(withEffect(e))).toEqual([]);
  });

  test('once and reflect go with a shield that prevents all', () => {
    expect(validateCard(withEffect(shield({ amount: 3, once: true }))).length).toBeGreaterThan(0);
    expect(
      validateCard(withEffect(shield({ amount: 3, reflect: 'sourceController' }))).length,
    ).toBeGreaterThan(0);
  });

  test('once is true and reflect is one of the two ways', () => {
    expect(validateCard(withEffect(shield({ once: false }))).length).toBeGreaterThan(0);
    expect(validateCard(withEffect(shield({ reflect: 'owner' }))).length).toBeGreaterThan(0);
  });

  test('the damage dealt back is not combined with tokens or counters for the prevented damage', () => {
    expect(
      validateCard(
        withEffect(
          shield({
            reflect: 'sourceController',
            perPrevented: {
              token: { kind: 'preset', preset: 'treasure' },
            },
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('a chosen source is the choice of an earlier instruction', () => {
    const e = shield({ by: { kind: 'chosen', id: 'source' }, once: true });
    expect(validateCard(withEffect(e)).length).toBeGreaterThan(0);
  });
});

describe('chooseObjects with damageSource', () => {
  test('is true, with no zone and none of the other ways to choose', () => {
    expect(validateCard(withEffect(choose({ damageSource: false }))).length).toBeGreaterThan(0);
    expect(
      validateCard(withEffect(choose({ filter: { zone: 'battlefield' } }))).length,
    ).toBeGreaterThan(0);
    expect(validateCard(withEffect(choose({ anyNumber: true }))).length).toBeGreaterThan(0);
    expect(validateCard(withEffect(choose({ perPlayer: true }))).length).toBeGreaterThan(0);
  });
});

describe('redirectDamageTo', () => {
  const redirect = (extra: Record<string, unknown> = {}): Effect =>
    ({
      kind: 'redirectDamageTo',
      to: { kind: 'chosen', id: 'chosen' },
      duration: 'untilEndOfTurn',
      ...extra,
    }) as never;
  const pick = (): Effect =>
    ({
      kind: 'chooseObjects',
      id: 'chosen',
      filter: { controller: 'you', anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }] },
      count: 1,
      exactly: true,
    }) as never;

  test('a choice and a redirection to it are valid', () => {
    expect(validateCard(withEffect(seq(pick(), redirect())))).toEqual([]);
  });

  test('it redirects to a chosen permanent, until end of turn', () => {
    expect(validateCard(withEffect(redirect())).length).toBeGreaterThan(0);
    expect(
      validateCard(withEffect(seq(pick(), redirect({ to: { kind: 'this' } })))).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withEffect(seq(pick(), redirect({ duration: 'permanent' })))).length,
    ).toBeGreaterThan(0);
  });
});
