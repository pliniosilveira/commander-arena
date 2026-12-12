// The War in Heaven, chapter III: "Choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with a necrodermis
// counter on it. They're artifacts in addition to their other types." The engine's moveToZone of the targets with withCounters and an additive setTypes (CR 115.1, 202.3, 122.6, 205.1b);
// run in packages/engine/test/scenario-xx-return-total-mana-value-targets.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const CHAPTER =
  "III — Choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with a necrodermis counter on it. They're artifacts in addition to their other types.";

describe('choose up to three target creature cards with a total mana value, return them with a counter as artifacts', () => {
  test('lowers to a slot of up to three with the total, a move with a counter and an additive type', () => {
    const json = JSON.stringify(readAll(CHAPTER, 'enchantment', ['Saga']).abilities);
    expect(json).toContain('"totalManaValueAtMost":8');
    expect(json).toContain('"max":3');
    expect(json).toContain('"min":0');
    expect(json).toContain('"necrodermis"');
    expect(json).toContain('"setTypes"');
    expect(json).toContain('"additive":true');
  });

  test('another total, counter count or card type is dropped (SYNTHETIC)', () => {
    const noTotal = CHAPTER.replace(' with total mana value 8 or less', '');
    expect(dropped(noTotal, 'enchantment', ['Saga']).text).toContain('Choose up to three');
    const more = CHAPTER.replace('a necrodermis counter', 'two necrodermis counters');
    expect(dropped(more, 'enchantment', ['Saga']).text).toContain('necrodermis counters');
  });
});
