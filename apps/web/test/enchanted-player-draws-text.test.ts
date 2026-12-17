// The words the board shows for the draw trigger of an Aura that enchants a player (Curse of Fool's Wisdom, CR 303.4m, 121.1, 603.2).
import { describe, expect, test } from 'vitest';
import { triggerWording } from '../src/game/trigger-text';

describe("Curse of Fool's Wisdom words", () => {
  const ctx = { self: 'this Aura' };

  test('the enchanted player drawing a card', () => {
    expect(triggerWording({ kind: 'drawn', who: 'enchantedPlayer' }, ctx)).toBe(
      'Whenever enchanted player draws a card',
    );
  });

  test("the enchanted player's nth card of the turn", () => {
    expect(triggerWording({ kind: 'drawn', who: 'enchantedPlayer', nth: 2 }, ctx)).toBe(
      'Whenever enchanted player draws their second card each turn',
    );
  });
});
