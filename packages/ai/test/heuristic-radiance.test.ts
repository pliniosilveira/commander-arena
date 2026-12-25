// Radiance (CR 105.1) reaches only the creatures sharing a color with one target: the card traits judge it by that target, not as a mass effect.
import { describe, expect, test } from 'vitest';
import { shieldsOwn, wipesCreatures } from '../src/heuristic-card-traits';

const creature = { zone: 'battlefield', types: ['creature'] };
const target = { kind: 'target', id: 't' } as const;
const radiance = { kind: 'each', filter: creature, sharingColorWith: target, plus: target };
const part = (effect: unknown) =>
  ({
    targets: [{ id: 't', what: { kind: 'object', filter: creature } }],
    effect,
  }) as unknown as Parameters<typeof wipesCreatures>[0];

describe('radiance in the card traits', () => {
  test('radiance damage does not wipe creatures', () => {
    expect(wipesCreatures(part({ kind: 'dealDamage', amount: 2, to: radiance }))).toBe(false);
  });

  test('damage to each creature still does', () => {
    const to = { kind: 'each', filter: creature };
    expect(wipesCreatures(part({ kind: 'dealDamage', amount: 2, to }))).toBe(true);
  });

  test('radiance protection shields like protection of the one target', () => {
    const keyword = { kind: 'protection', from: 'colorOfChoice' };
    expect(shieldsOwn(part({ kind: 'grantKeyword', objects: radiance, keyword }))).toBe(true);
  });
});
