// Family "Enchanted land is a Swamp." (Evil Presence, Spreading Seas, Tainted Well, Lingering Mirage, Sea's Claim, Lush Growth, Contaminated Ground's first line). SYNTHETIC Auras
// carry the real wordings. Pins CR 305.6, 305.7 (basic land types are set: the old land types and rules-text abilities go, the mana ability of the new type comes) and 613.1d.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const aura = (name: string, text: string) =>
  parsed(name, 'Enchantment — Aura', `Enchant land\n${text}`, { manaCost: '{B}', colors: ['B'] });

const EVIL = aura('SYNTHETIC Evil Presence', 'Enchanted land is a Swamp.');
const DOOM = parsed('SYNTHETIC Doom', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
  colors: ['B'],
});
const GROW = parsed('SYNTHETIC Grow', 'Instant', 'Destroy target creature.', {
  manaCost: '{G}',
  colors: ['G'],
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Enchanted land is a basic land type', () => {
  test('the real wordings are read', () => {
    for (const text of [
      'Enchanted land is a Swamp.',
      'Enchanted land is an Island.',
      'Enchanted land is a Mountain, Forest, and Plains.',
    ]) {
      expect(() => aura('SYNTHETIC A', text), text).not.toThrow();
    }
  });

  test('nearby wordings stay unread', () => {
    for (const text of [
      'Enchanted land is a Swamp and a Desert.',
      'Enchanted land is a Desert.',
      'Enchanted creature is a Swamp.',
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC B',
        typeLine: 'Enchantment — Aura',
        manaCost: '{B}',
        oracleText: `Enchant land\n${text}`,
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('an enchanted Forest is a Swamp: it taps for black', () => {
    const g = scenario()
      .define(EVIL)
      .define(DOOM)
      .seat(0)
      .hand(DOOM.name)
      .library(...LIBRARY)
      .battlefield('Forest')
      .battlefield(EVIL.name, { attachedTo: 'Forest' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const forest = getView(g.state, 0).battlefield.find((o) => o.name === 'Forest');
    expect(forest?.subtypes).toEqual(['Swamp']);
    g.act(0).cast(DOOM.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });

  test('an enchanted Forest no longer taps for green (CR 305.7)', () => {
    const g = scenario()
      .define(EVIL)
      .define(GROW)
      .seat(0)
      .hand(GROW.name)
      .library(...LIBRARY)
      .battlefield('Forest')
      .battlefield(EVIL.name, { attachedTo: 'Forest' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(() => g.act(0).cast(GROW.name, { targets: ['Grizzly Bears'], pay: true })).toThrow();
  });

  test('without the Aura the same Forest cannot pay for black', () => {
    const g = scenario()
      .define(DOOM)
      .seat(0)
      .hand(DOOM.name)
      .library(...LIBRARY)
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(() => g.act(0).cast(DOOM.name, { targets: ['Grizzly Bears'], pay: true })).toThrow();
  });
});
