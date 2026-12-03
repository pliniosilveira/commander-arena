/**
 * The web side of "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}." (Sunken Palace; CR 118.3, 605.3b): a source whose option lists the graveyard cards opens the chooser
 * (never an immediate activation), and the form builds the activation that names the cards ticked.
 */
import type { ObjectView, PriorityDecision } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { defaultExiled, exileAction, toggleExiled } from '../src/ui/decisions/exile-cost';
import { clickOutcome } from '../src/ui/decisions/priority';
import { lookupIndexFor } from './decisions-helpers';

const named = (id: string, name: string) =>
  ({ id, name, oracleText: '', controller: 0 }) as unknown as ObjectView;
const index = lookupIndexFor([named('o1', 'Land')]);

const option = (extra: object) => ({
  kind: 'activateAbility',
  source: 'o1',
  abilityIndex: 1,
  color: 'U',
  ...extra,
});
const decision = (options: object[]) =>
  ({
    kind: 'priority',
    id: 2,
    seat: 0,
    options: [{ kind: 'pass' }, ...options],
  }) as unknown as PriorityDecision;

test('a lone exile option with more candidates than the cost opens the chooser', () => {
  const outcome = clickOutcome(
    decision([option({ exileCandidates: ['o2', 'o3', 'o4'], exileCount: 2 })]),
    'o1',
    index,
  );
  expect(outcome.kind).toBe('choose');
});

test('a lone option without candidates activates at once', () => {
  expect(clickOutcome(decision([option({})]), 'o1', index).kind).toBe('act');
});

test('the default is the oldest, a tick beyond the count drops the earliest, the action names the cards', () => {
  expect(defaultExiled(['o2', 'o3', 'o4'], 2)).toEqual(['o2', 'o3']);
  expect(toggleExiled(['o2', 'o3'], 'o4', 2)).toEqual(['o3', 'o4']);
  expect(toggleExiled(['o2', 'o3'], 'o2', 2)).toEqual(['o3']);
  const outcome = clickOutcome(
    decision([option({ exileCandidates: ['o2', 'o3', 'o4'], exileCount: 2 })]),
    'o1',
    index,
  );
  if (outcome.kind !== 'choose') throw new Error('expected choose');
  const [choice] = outcome.choices;
  expect(choice?.exileCount).toBe(2);
  if (choice === undefined) return;
  expect(exileAction(choice.action, ['o3', 'o4'])).toMatchObject({
    kind: 'activateAbility',
    exiled: ['o3', 'o4'],
  });
});
