/**
 * The web side of "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." (Mage-Ring Network; CR 118.3, 122.1, 605.3b): the
 * priority options carry one number each, and the chooser builds the activation that names it; while paying, a manual tap names how many, within what the engine offers.
 */
import type { ObjectView, PayManaDecision, PriorityDecision } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { menuItems } from '../src/ui/decisions/abilities';
import { manaChoiceLabel } from '../src/ui/decisions/mana-choice';
import { asksChoice, asksRemoved, setTapRemoved } from '../src/ui/decisions/payment';
import { clickOutcome } from '../src/ui/decisions/priority';
import { lookupIndexFor } from './decisions-helpers';

const index = lookupIndexFor([
  { id: 'o1', name: 'Ring', oracleText: '', controller: 0 } as unknown as ObjectView,
]);
const option = (removed: number) => ({
  kind: 'activateAbility',
  source: 'o1',
  abilityIndex: 1,
  color: null,
  removed,
});
const decision = (options: object[]) =>
  ({
    kind: 'priority',
    id: 2,
    seat: 0,
    options: [{ kind: 'pass' }, ...options],
  }) as unknown as PriorityDecision;

test('one choice for each number, each activation naming its number', () => {
  const outcome = clickOutcome(decision([option(1), option(2), option(3)]), 'o1', index);
  if (outcome.kind !== 'choose') throw new Error('expected choose');
  expect(outcome.choices.map((c) => c.removed)).toEqual([1, 2, 3]);
  expect(outcome.choices.map((c) => c.label)).toEqual([
    'Remove 1 counter',
    'Remove 2 counters',
    'Remove 3 counters',
  ]);
  expect(outcome.choices.map((c) => c.action)).toMatchObject([
    { kind: 'activateAbility', abilityIndex: 1, removed: 1 },
    { kind: 'activateAbility', abilityIndex: 1, removed: 2 },
    { kind: 'activateAbility', abilityIndex: 1, removed: 3 },
  ]);
});

test('the menu of a permanent with other abilities lists each number with its own key', () => {
  const items = menuItems(decision([option(1), option(2)]), 'o1', index);
  expect(items.map((i) => i.label)).toEqual(['Remove 1 counter', 'Remove 2 counters']);
  expect(new Set(items.map((i) => i.key)).size).toBe(2);
  expect(items[1]?.action).toMatchObject({ kind: 'activateAbility', removed: 2 });
});

test('the label of a choice with a number', () => {
  expect(manaChoiceLabel(1, null, undefined, undefined, 4)).toBe('Remove 4 counters');
});

type Source = PayManaDecision['manaSources'][number];
const source = (removeUpTo: number): Source => ({ object: 'o1', abilityIndex: 1, removeUpTo });

test('while paying, a source that may remove more than one counter asks how many', () => {
  expect(asksRemoved(source(3))).toBe(true);
  expect(asksChoice(source(3))).toBe(true);
  expect(asksRemoved(source(1))).toBe(false);
  expect(asksChoice(source(1))).toBe(false);
});

test('a manual tap names the number, within what the engine offers', () => {
  expect(setTapRemoved([], [source(3)], 'o1', 1, 2)).toEqual([
    { object: 'o1', abilityIndex: 1, removed: 2 },
  ]);
  expect(setTapRemoved([], [source(3)], 'o1', 1, 4)).toEqual([]);
  expect(setTapRemoved([], [source(3)], 'o1', 1, 0)).toEqual([]);
  // choosing again replaces the tap and keeps its place
  const first = setTapRemoved([], [source(3)], 'o1', 1, 2);
  expect(setTapRemoved(first, [source(3)], 'o1', 1, 3)).toEqual([
    { object: 'o1', abilityIndex: 1, removed: 3 },
  ]);
});
