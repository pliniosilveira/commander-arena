// A mana ability that discards the hand (Lion's Eye Diamond): the choices and the menu say so before it is done. SYNTHETIC decision, no card data.
import type { PriorityDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { menuItems } from '../src/ui/decisions/abilities';
import { clickOutcome } from '../src/ui/decisions/priority';

const decision = {
  kind: 'priority',
  id: 'd1',
  seat: 0,
  options: [
    { kind: 'pass' },
    ...(['W', 'U'] as const).map((color) => ({
      kind: 'activateAbility' as const,
      source: 'o1',
      abilityIndex: 0,
      color,
      discardsHand: true as const,
    })),
  ],
} as unknown as PriorityDecision;

describe('a mana ability that discards the hand', () => {
  test('is asked about, and each choice says that it discards the hand', () => {
    const outcome = clickOutcome(decision, 'o1' as never);
    expect(outcome.kind).toBe('choose');
    expect(outcome.kind === 'choose' && outcome.choices.every((c) => c.discardsHand)).toBe(true);
  });

  test('the menu item says it too, and the action does not carry the note', () => {
    const items = menuItems(decision, 'o1' as never);
    expect(items.map((i) => i.label)).toEqual([
      'Add W (discard your hand)',
      'Add U (discard your hand)',
    ]);
    expect(items[0]?.action).toEqual({
      kind: 'activateAbility',
      source: 'o1',
      abilityIndex: 0,
      color: 'W',
    });
  });
});
