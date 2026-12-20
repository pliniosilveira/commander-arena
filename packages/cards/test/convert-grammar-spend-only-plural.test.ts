// CR 106.6, 205.4a, 601.2a: "Spend this mana only to cast legendary spells" and "... cast spells from your graveyard" (Untaidake, Great Hall of the Citadel,
// Rootcoil Creeper) say the same as the singular wordings the engine already reads. SYNTHETIC cards carrying real Oracle lines.
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const abilitiesOf = (name: string, text: string) =>
  JSON.stringify(parsed(name, 'Artifact', text).faces[0]?.abilities);

describe('plural spend restrictions are the singular ones (CR 106.6)', () => {
  test('"legendary spells" restricts the mana to legendary spells', () => {
    const plural = abilitiesOf(
      'SYNTHETIC Legend Rock',
      '{T}: Add {C}{C}. Spend this mana only to cast legendary spells.',
    );
    expect(plural).toContain('"legendary":true');
    expect(plural).toBe(
      abilitiesOf(
        'SYNTHETIC Legend Rock',
        '{T}: Add {C}{C}. Spend this mana only to cast a legendary spell.',
      ),
    );
  });

  test('"spells from your graveyard" restricts the mana to spells cast from the graveyard', () => {
    const plural = abilitiesOf(
      'SYNTHETIC Grave Rock',
      '{T}: Add {C}{C}. Spend this mana only to cast spells from your graveyard.',
    );
    expect(plural).toContain('"fromGraveyard":true');
    expect(plural).toBe(
      abilitiesOf(
        'SYNTHETIC Grave Rock',
        '{T}: Add {C}{C}. Spend this mana only to cast a spell from your graveyard.',
      ),
    );
  });

  test('a restriction on creature spells of the plural is still not read', () => {
    expect(() =>
      abilitiesOf(
        'SYNTHETIC Legend Rock',
        '{T}: Add {C}{C}. Spend this mana only to cast legendary creature spells.',
      ),
    ).toThrow();
  });
});
