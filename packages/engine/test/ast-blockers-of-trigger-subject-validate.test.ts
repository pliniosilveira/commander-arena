// validateCard for the amount `blockersOfTriggerSubject` and the trigger flag `firstTimeEachTurn` of `dealtDamage` (CR 509.1h, CR 120.3; She-Hulk, Wallbreaker; Hercules, Olympian Hero).
// Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const card = (ability: unknown) =>
  singleFace({
    name: 'SYNTHETIC Test Blocked Counter',
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Hero'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities: [ability as Ability],
  });
const gate = (ability: unknown) =>
  validateCard(card(ability)).map((i) => `${i.path}: ${i.message}`);

const counters = {
  kind: 'addCounters',
  objects: { kind: 'triggerSubject' },
  counter: '+1/+1',
  count: { kind: 'blockersOfTriggerSubject' },
};

describe('blockersOfTriggerSubject', () => {
  test('is a supported amount', () => {
    expect(isFeatureSupported('amount:blockersOfTriggerSubject')).toBe(true);
  });

  test('is valid in the effect of a becomesBlocked trigger', () => {
    const trigger = { kind: 'becomesBlocked', what: { types: ['creature'], controller: 'you' } };
    expect(gate({ kind: 'triggered', trigger, effect: counters })).toEqual([]);
  });

  test('is refused in a trigger that has no blocked attacker', () => {
    const trigger = { kind: 'attacks', what: { kind: 'this' } };
    const issues = gate({ kind: 'triggered', trigger, effect: counters });
    expect(issues.join('\n')).toContain('blockersOfTriggerSubject');
  });
});

describe('dealtDamage firstTimeEachTurn', () => {
  test('is a supported trigger feature', () => {
    expect(isFeatureSupported('trigger:dealtDamageFirstTime')).toBe(true);
  });
});
