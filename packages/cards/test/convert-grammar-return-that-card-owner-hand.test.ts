// Family "When enchanted creature/land dies, return that card to its owner's hand" (Demonic Vigor, Squee's Embrace, the Zendikons). SYNTHETIC Auras carry the
// real wordings. Pins CR 700.4, 603.10a (the dies ability looks back), 400.7 (the card in the graveyard is a new object), 205.1b and 303.4b.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const VIGOR = parsed(
  'SYNTHETIC Vigor',
  'Enchantment — Aura',
  "Enchant creature\nEnchanted creature gets +1/+1.\nWhen enchanted creature dies, return that card to its owner's hand.",
  { manaCost: '{1}{B}', colors: ['B'] },
);
const ZENDIKON = parsed(
  'SYNTHETIC Zendikon',
  'Enchantment — Aura',
  "Enchant land\nEnchanted land is a 1/1 black Ooze creature. It's still a land.\nWhen enchanted land dies, return that card to its owner's hand.",
  { manaCost: '{1}{B}', colors: ['B'] },
);
const REAL_ZENDIKONS = [
  "Enchant land\nEnchanted land is a 6/4 green Elemental creature. It's still a land.\nWhen enchanted land dies, return that card to its owner's hand.",
  "Enchant land\nEnchanted land is a 4/4 Elemental creature with reach and haste. It's still a land.\nWhen enchanted land dies, return that card to its owner's hand.",
  "Enchant land\nEnchanted land is a 2/6 white Wall creature with defender. It's still a land.\nWhen enchanted land dies, return that card to its owner's hand.",
];
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe("return that card to its owner's hand", () => {
  test('the real wordings are read', () => {
    for (const text of REAL_ZENDIKONS) {
      expect(() =>
        parsed('SYNTHETIC Z', 'Enchantment — Aura', text, { manaCost: '{2}{G}' }),
      ).not.toThrow();
    }
  });

  test('nearby wordings stay unread', () => {
    for (const text of [
      "When enchanted creature dies, return that card to its owner's hand at the beginning of the next end step.",
      "When enchanted creature dies, return that card to its owner's library.",
      'When enchanted land dies, return that card to the battlefield under your control and tap it.',
    ]) {
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
  });

  test("the enchanted creature returns to its owner's hand when it dies", () => {
    const g = scenario()
      .define(VIGOR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .battlefield(VIGOR.name, { attachedTo: 'Grizzly Bears' })
      .seat(1)
      .hand('Lightning Bolt')
      .library(...LIBRARY)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone(VIGOR.name, 'graveyard', { seat: 0 });
  });

  test("the enchanted land returns to its owner's hand when it dies", () => {
    const g = scenario()
      .define(ZENDIKON)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Forest')
      .battlefield(ZENDIKON.name, { attachedTo: 'Forest' })
      .seat(1)
      .hand('Lightning Bolt')
      .library(...LIBRARY)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['Forest'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Forest', 'hand', { seat: 0 });
  });
});
