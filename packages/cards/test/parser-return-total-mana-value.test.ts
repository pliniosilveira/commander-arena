// Technomancer: "When this creature enters, mill three cards, then return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield."
// The choice is the engine's `ChooseSelector.totalManaValueAtMost`, run in packages/engine/test/scenario-xx-total-mana-value-choice.test.ts (CR 202.3, 608.2d).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  'When this creature enters, mill three cards, then return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield.';

describe('return any number of cards with total mana value N or less', () => {
  test('lowers to a mill, then an optional choice with a total mana value limit', () => {
    const [ability] = readAll(REAL.replace('this creature', '~'), 'creature', ['Necron']).abilities;
    expect(JSON.stringify(ability)).toContain('"totalManaValueAtMost":6');
    expect(ability).toMatchObject({ kind: 'triggered', trigger: { kind: 'entersBattlefield' } });
  });

  test('another limit comparison or a subtype is dropped, never half read (SYNTHETIC)', () => {
    for (const line of [
      'return any number of artifact creature cards with total mana value 6 or more from your graveyard to the battlefield.',
      'return any number of Necron cards with total mana value 6 or less from your graveyard to the battlefield.',
    ]) {
      const text = `When ~ enters, ${line}`;
      expect(dropped(text, 'creature', ['Necron']).text).toBe(text);
    }
  });
});
