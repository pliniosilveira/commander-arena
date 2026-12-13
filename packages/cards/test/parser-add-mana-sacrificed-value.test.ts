// Illuminor Szeras: "{T}, Sacrifice another creature: Add an amount of {B} equal to the sacrificed creature's mana value." The engine's mana ability with the perSacrificedManaValue
// production (CR 106.1, 202.3, 605.3b, 701.21a); run in packages/engine/test/scenario-xx-sacrificed-mana-value-mana.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  "{T}, Sacrifice another creature: Add an amount of {B} equal to the sacrificed creature's mana value.";

describe('add mana for the mana value of the sacrificed creature', () => {
  test('lowers to a mana ability whose production counts the sacrificed permanent', () => {
    const json = JSON.stringify(readAll(TEXT, 'creature', []).abilities);
    expect(json).toContain('"perSacrificedManaValue"');
    expect(json).toContain('"mana":"B"');
    expect(json).toContain('"sacrifice"');
  });

  test('without a sacrifice of a kind of permanent it is dropped (SYNTHETIC)', () => {
    const own = TEXT.replace('Sacrifice another creature', 'Sacrifice ~');
    expect(dropped(own, 'creature', []).text).toContain('Add an amount of');
    const none = TEXT.replace('Sacrifice another creature', '{1}');
    expect(dropped(none, 'creature', []).text).toContain('Add an amount of');
  });
});
