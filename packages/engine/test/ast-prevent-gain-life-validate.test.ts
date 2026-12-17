// Issue 1052 (the "flying unicorn" deck): the validation of `preventDamage.gainPrevented`, "You gain life equal to the damage prevented this way" (CR 615.5, 119.9), and its feature.
// Cards are defined here, with no name of a real card (SYNTHETIC).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type CardDefinition,
  type Effect,
  isFeatureSupported,
  isKnownFeature,
  validateCard,
} from '../src/index';

function instant(name: string, effect: Effect): CardDefinition {
  return singleFace({
    name,
    manaCost: ['W'],
    types: ['instant'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Test.',
    spell: { effect },
  } as never);
}

const issues = (card: CardDefinition) => validateCard(card).map((i) => `${i.path}: ${i.message}`);

const shield = (extra: Record<string, unknown>): Effect =>
  ({
    kind: 'preventDamage',
    scope: 'all',
    amount: 'all',
    to: { kind: 'any' },
    byFilter: { types: ['creature'] },
    duration: 'untilEndOfTurn',
    ...extra,
  }) as unknown as Effect;

describe('preventDamage: gainPrevented', () => {
  test('true is valid', () => {
    expect(issues(instant('SYNTHETIC Chant A', shield({ gainPrevented: true })))).toEqual([]);
  });

  test('another value, or with a second additional effect, is refused', () => {
    expect(issues(instant('SYNTHETIC Chant B', shield({ gainPrevented: 1 }))).join('\n')).toMatch(
      /gainPrevented/,
    );
    expect(
      issues(
        instant('SYNTHETIC Chant C', shield({ gainPrevented: true, reflect: 'sourceController' })),
      ).join('\n'),
    ).toMatch(/gainPrevented/);
  });

  test('the feature is known and supported', () => {
    expect(isKnownFeature('selector:lifePerPrevented' as never)).toBe(true);
    expect(isFeatureSupported('selector:lifePerPrevented' as never)).toBe(true);
  });
});
