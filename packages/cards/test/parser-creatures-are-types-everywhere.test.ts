// Biotransference: "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the
// battlefield." Three engine statics (setTypes, giveTypesToPermanentSpells with onlyTypes creature, giveTypesToCardsOffBattlefield); run in
// packages/engine/test/scenario-xx-creatures-are-types-everywhere.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.";

describe('creatures you control are artifacts, in every zone', () => {
  test('lowers to the three type statics', () => {
    const json = JSON.stringify(readAll(TEXT, 'enchantment', []).abilities);
    expect(json).toContain('"setTypes"');
    expect(json).toContain('"giveTypesToPermanentSpells"');
    expect(json).toContain('"onlyTypes":["creature"]');
    expect(json).toContain('"giveTypesToCardsOffBattlefield"');
  });

  test('the first sentence alone is still the battlefield-only static', () => {
    const json = JSON.stringify(
      readAll(
        'Creatures you control are artifacts in addition to their other types.',
        'enchantment',
        [],
      ).abilities,
    );
    expect(json).not.toContain('giveTypesToPermanentSpells');
  });

  test('a different second sentence is dropped, never half read (SYNTHETIC)', () => {
    const text = TEXT.replace(
      'creature spells you control',
      'creature spells your opponents control',
    );
    expect(dropped(text, 'enchantment', []).text).toContain('your opponents control');
  });
});
