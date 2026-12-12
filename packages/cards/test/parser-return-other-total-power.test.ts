// Moorland Rescuer: "When this creature dies, return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is this creature's
// power. Exile this card." The choice is the engine's `ChooseSelector.totalPowerAtMost`, run in packages/engine/test/scenario-xx-total-power-choice.test.ts (CR 208.1, 608.2d, 608.2h).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  "When ~ dies, return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s power. Exile this card.";

describe('return any number of other creature cards with total power X or less', () => {
  test('lowers to a choice limited by the power of the creature, then the exile of its card', () => {
    const [ability] = readAll(REAL, 'creature', ['Human', 'Knight']).abilities;
    expect(ability).toMatchObject({ kind: 'triggered', trigger: { kind: 'dies' } });
    const text = JSON.stringify(ability);
    expect(text).toContain('"totalPowerAtMost":{"kind":"powerOf","of":{"kind":"this"}}');
    expect(text).toContain('"other":true');
    expect(text).toContain('"kind":"thisCard"');
  });

  test('another limit, a subtype or another definition of X is dropped, never half read (SYNTHETIC)', () => {
    for (const line of [
      "return any number of other creature cards with total power X or more from your graveyard to the battlefield, where X is ~'s power.",
      "return any number of other Human cards with total power X or less from your graveyard to the battlefield, where X is ~'s power.",
      "return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s toughness.",
    ]) {
      const text = `When ~ dies, ${line}`;
      expect(dropped(text, 'creature', ['Human']).text).toBe(text);
    }
  });
});
