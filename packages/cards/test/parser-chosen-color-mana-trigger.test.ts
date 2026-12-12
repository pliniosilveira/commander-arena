// Caged Sun: "Whenever a land's ability causes you to add one or more mana of the chosen color, add an additional one mana of that color."
// The trigger is the engine's tappedForMana with chosenColor (CR 106.12, 607.2d), the effect an addMana of the chosen color; run in packages/engine/test/scenario-xx-chosen-color-mana-trigger.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  "Whenever a land's ability causes you to add one or more mana of the chosen color, add an additional one mana of that color.";

describe('whenever a land makes mana of the chosen color, add one more', () => {
  test('lowers to a tappedForMana trigger with chosenColor and an addMana of the chosen color', () => {
    const [ability] = readAll(TEXT, 'artifact', []).abilities;
    const json = JSON.stringify(ability);
    expect(json).toContain('"tappedForMana"');
    expect(json).toContain('"chosenColor":true');
    expect(json).toContain('"addMana"');
  });

  test('two or more mana is dropped, never half read (SYNTHETIC)', () => {
    const text = TEXT.replace('one or more', 'two or more');
    expect(dropped(text, 'artifact', []).text).toBe(text);
  });
});
