// Rooftop Storm: "You may pay {0} rather than pay the mana cost for Zombie creature spells you cast." (CR 118.9, 601.2b, 613.1f)
// Secrets of the Dead: "Whenever you cast a spell from your graveyard, draw a card." (CR 601.2a, 601.2i, 404.1)
// Run in packages/engine/test/scenario-xx-rooftop-secrets.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const ROOFTOP =
  'You may pay {0} rather than pay the mana cost for Zombie creature spells you cast.';
const SECRETS = 'Whenever you cast a spell from your graveyard, draw a card.';

describe('Rooftop Storm: {0} rather than the mana cost for Zombie creature spells', () => {
  test('lowers to a grantEnergyAlternative of 0 for Zombie creature spells, with no once-a-turn limit', () => {
    const [ability] = readAll(ROOFTOP, 'enchantment', []).abilities;
    expect(ability).toEqual({
      kind: 'static',
      static: {
        kind: 'grantEnergyAlternative',
        what: { controller: 'you', types: ['creature'], subtypes: ['Zombie'] },
        energy: 0,
      },
    });
  });

  test('another creature type is read the same way (SYNTHETIC)', () => {
    const text = ROOFTOP.replace('Zombie', 'Goblin');
    const json = JSON.stringify(readAll(text, 'enchantment', []).abilities);
    expect(json).toContain('"subtypes":["Goblin"]');
  });

  test('a cost other than {0}, a word that is no creature type and other casters are dropped, never half read', () => {
    for (const text of [
      ROOFTOP.replace('{0}', '{1}'),
      ROOFTOP.replace('Zombie', 'Banana'),
      ROOFTOP.replace('you cast', 'your opponents cast'),
    ]) {
      expect(dropped(text, 'enchantment', []).text).toBe(text);
    }
  });
});

describe('Secrets of the Dead: whenever you cast a spell from your graveyard, draw a card', () => {
  test("lowers to a spell-cast trigger on a spell cast from the caster's own graveyard", () => {
    const json = JSON.stringify(readAll(SECRETS, 'enchantment', []).abilities);
    expect(json).toContain('"castFromOwnGraveyard":true');
    expect(json).toContain('"draw"');
  });

  test("an opponent casting, or a library, never lowers to the caster's own graveyard", () => {
    const opponent = SECRETS.replace('you cast', 'an opponent casts');
    expect(dropped(opponent, 'enchantment', []).text).toBe(opponent);
    // A library is read now (trigger.cast-from-your-library) as a library cast, never a graveyard one.
    const library = SECRETS.replace('your graveyard', 'your library');
    const json = JSON.stringify(readAll(library, 'enchantment', []).abilities);
    expect(json).toContain('castFromLibrary');
    expect(json).not.toContain('graveyard');
  });
});
