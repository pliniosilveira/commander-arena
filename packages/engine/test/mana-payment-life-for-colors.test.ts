// The planner's `lifeForColors` (K'rrik, Son of Yawgmoth: "For each {B} in a cost, you may pay 2 life rather than pay that mana."; CR 118.3, 107.4e, 107.4f).
// A {B} symbol of the cost (a hybrid symbol chosen as {B} too) may be paid with 2 life; generic mana never is; the least life is paid; the mana value and the cost are untouched.
// The Comprehensive Rules text was not available when this was written: the rules are cited as far as the code and the docs already cite them, and the rulings of the card are the
// source of the cases.
import { describe, expect, test } from 'vitest';
import { parseManaCost, planPayment } from '../src/mana/index';
import type { PaymentRequest } from '../src/mana/payment';
import { land, mana } from './mana-fixtures';

function request(symbols: string[], over: Partial<PaymentRequest> = {}): PaymentRequest {
  return {
    cost: parseManaCost(symbols),
    x: 0,
    pool: [],
    sources: [],
    lifeAvailable: 40,
    lifeForColors: ['B'],
    spell: { types: ['sorcery'] },
    ...over,
  };
}

describe('life for {B}', () => {
  test('each {B} with no black mana is paid with 2 life', () => {
    const plan = planPayment(request(['B', 'B', 'B']));
    expect(plan?.lifePaid).toBe(6);
    expect(plan?.permissionLifePaid).toBe(6);
    expect(plan?.taps).toEqual([]);
  });

  test('black mana is spent first: the least life is paid', () => {
    const plan = planPayment(request(['B', 'B', 'B'], { sources: [land(1, 'B'), land(2, 'B')] }));
    expect(plan?.lifePaid).toBe(2);
    expect(plan?.taps.length).toBe(2);
    const all = planPayment(
      request(['B', 'B'], { sources: [land(1, 'B'), land(2, 'B'), land(3, 'B')] }),
    );
    expect(all?.lifePaid).toBe(0);
    expect(all?.permissionLifePaid).toBeUndefined();
  });

  test('pool mana is spent before life', () => {
    const plan = planPayment(request(['B'], { pool: [mana('B')] }));
    expect(plan?.lifePaid).toBe(0);
    expect(plan?.fromPool).toEqual([0]);
  });

  test('generic mana is never paid with life, even when only black mana could pay it', () => {
    expect(planPayment(request(['2', 'B']))).toBeNull();
    expect(planPayment(request(['3']))).toBeNull();
    expect(
      planPayment(request(['2', 'B'], { sources: [land(1, 'U'), land(2, 'U')] }))?.lifePaid,
    ).toBe(2);
  });

  test('only the color the permission names: {R} is not paid with life, {B} is', () => {
    expect(planPayment(request(['R']))).toBeNull();
    expect(planPayment(request(['R', 'B'], { sources: [land(1, 'R')] }))?.lifePaid).toBe(2);
  });

  test('without the permission the same cost cannot be paid', () => {
    expect(planPayment(request(['B'], { lifeForColors: [] }))).toBeNull();
    const { lifeForColors: _none, ...without } = request(['B']);
    expect(planPayment(without)).toBeNull();
  });

  test('the life budget limits it: 2 life pays one {B}, 3 life pays one, 4 pays two', () => {
    expect(planPayment(request(['B'], { lifeAvailable: 1 }))).toBeNull();
    expect(planPayment(request(['B', 'B'], { lifeAvailable: 3 }))).toBeNull();
    expect(
      planPayment(request(['B', 'B'], { lifeAvailable: 3, sources: [land(1, 'B')] }))?.lifePaid,
    ).toBe(2);
    expect(planPayment(request(['B', 'B'], { lifeAvailable: 4 }))?.lifePaid).toBe(4);
  });

  test('a hybrid {B/R} paid as {B} may be paid with life; paid as {R} it is not (ruling: choose how to pay it first)', () => {
    expect(planPayment(request(['B/R']))?.lifePaid).toBe(2);
    const red = planPayment(request(['B/R'], { sources: [land(1, 'R')] }));
    expect(red?.lifePaid).toBe(0);
    expect(red?.taps.length).toBe(1);
  });

  test('{2/B}: two generic mana or {B}, which may be life', () => {
    expect(planPayment(request(['2/B']))?.lifePaid).toBe(2);
    expect(planPayment(request(['2/B'], { sources: [land(1, 'U'), land(2, 'U')] }))?.lifePaid).toBe(
      0,
    );
  });

  test('a Phyrexian {B/P} costs the same 2 life, and is not counted as the permission life', () => {
    const plan = planPayment(request(['B/P', 'B']));
    expect(plan?.lifePaid).toBe(4);
    expect(plan?.permissionLifePaid).toBe(2);
    const phyrexianOnly = planPayment(request(['B/P', 'B'], { sources: [land(1, 'B')] }));
    expect(phyrexianOnly?.lifePaid).toBe(2);
  });

  test("three {B/P} (K'rrik's own cost) with {4}: six life or black mana, nothing else changes", () => {
    const lands = [1, 2, 3, 4].map((n) => land(n, 'U'));
    const plan = planPayment(request(['4', 'B/P', 'B/P', 'B/P'], { sources: lands }));
    expect(plan?.lifePaid).toBe(6);
    expect(plan?.permissionLifePaid).toBeUndefined();
  });

  test('mana of any type spent as though it were mana of any type still leaves {B} payable with life', () => {
    const plan = planPayment(
      request(['B', 'B'], {
        sources: [land(1, 'U')],
        spell: { types: ['sorcery'], anyType: true },
      }),
    );
    expect(plan?.lifePaid).toBe(2);
  });
});
