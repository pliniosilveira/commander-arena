/** The web side of "Discard a card: Add {B}." (Skirge Familiar, CR 601.2b, 701.9): at priority the player chooses the card discarded, and the action carries it. */
import type { ObjectView, PriorityDecision } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { menuItems } from '../src/ui/decisions/abilities';
import { clickOutcome } from '../src/ui/decisions/priority';
import { lookupIndexFor } from './decisions-helpers';

const named = (id: string, name: string) =>
  ({ id, name, oracleText: '', controller: 0 }) as unknown as ObjectView;
const index = lookupIndexFor([
  named('o1', 'Skirge Familiar'),
  named('o2', 'Swamp'),
  named('o3', 'Doom Blade'),
]);

const priority = (discards: readonly string[]) =>
  ({
    kind: 'priority',
    id: 1,
    seat: 0,
    options: discards.map((discard) => ({
      kind: 'activateAbility',
      source: 'o1',
      abilityIndex: 1,
      color: null,
      discard,
    })),
  }) as unknown as PriorityDecision;

test('one choice for each card, naming it, and the action carries it', () => {
  const outcome = clickOutcome(priority(['o2', 'o3']), 'o1', index);
  if (outcome.kind !== 'choose') throw new Error(`got ${outcome.kind}`);
  expect(outcome.choices.map((c) => c.discardName)).toEqual(['Swamp', 'Doom Blade']);
  expect(outcome.choices.map((c) => c.action.discard)).toEqual(['o2', 'o3']);
});

test('a click with one card in hand asks, and never discards unasked', () => {
  expect(clickOutcome(priority(['o2']), 'o1', index).kind).toBe('choose');
});

test('in a menu the items name the card and are told apart', () => {
  const items = menuItems(priority(['o2', 'o3']), 'o1', index);
  expect(items.map((i) => i.label)).toEqual([
    'Mana ability 2, discarding Swamp',
    'Mana ability 2, discarding Doom Blade',
  ]);
  expect(new Set(items.map((i) => i.key)).size).toBe(2);
});
