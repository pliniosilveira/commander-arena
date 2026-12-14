// Ian the Reckless: "Whenever ~ attacks, if it's modified, you may have it deal damage equal to its power to you and any target. (Equipment, Auras you control, and counters are
// modifications.)" (CR 700.9 modified, 603.4 intervening "if", 113.7a last known information, 120.3 damage). The wording is the real one under a SYNTHETIC name.
// Rulings (Scryfall, 2024-03-08): not modified when it attacks, the ability does not trigger; not modified when it tries to resolve, it does not resolve.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const IAN = parsed(
  'SYNTHETIC Ian',
  'Legendary Creature — Human Warrior',
  "Whenever ~ attacks, if it's modified, you may have it deal damage equal to its power to you and any target. (Equipment, Auras you control, and counters are modifications.)",
  { manaCost: '{1}{R}', power: '2', toughness: '1', colors: ['R'] },
);
const SWORD = parsed(
  'SYNTHETIC Sword',
  'Artifact — Equipment',
  'Equipped creature gets +1/+0.\nEquip {1}',
  {
    manaCost: '{1}',
  },
);
const LIBRARY = ['Forest', 'Forest', 'Forest'] as const;

const board = (options: { readonly counters?: Readonly<Record<string, number>> } = {}) =>
  scenario()
    .define(IAN)
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .battlefield(IAN.name, options)
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('the parsed card', () => {
  test('is valid', () => {
    expect(validateCard(IAN)).toEqual([]);
  });
});

describe('Ian the Reckless (CR 700.9, 603.4)', () => {
  test('modified by a counter: the damage equals its power (2 plus the counter), to you and to the target', () => {
    const g = board({ counters: { '+1/+1': 1 } });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: IAN.name, target: { player: 1 } }]);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('postcombatMain');
    // Power 3: three damage to you, three to the opponent, and three more combat damage.
    g.expect.life(0, 17);
    g.expect.life(1, 14);
  });

  test('modified by an Equipment: it triggers; you may decline', () => {
    const g = scenario()
      .define(IAN)
      .define(SWORD)
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .battlefield(IAN.name)
      .battlefield(SWORD.name, { attachedTo: IAN.name })
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: IAN.name, target: { player: 1 } }]);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(0).decline();
    g.advanceTo('postcombatMain');
    g.expect.life(0, 20);
    g.expect.life(1, 17);
  });

  test('not modified when it attacks: the ability does not trigger (ruling 2024-03-08)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: IAN.name, target: { player: 1 } }]);
    expect(g.state.stack).toHaveLength(0);
    g.advanceTo('postcombatMain');
    g.expect.life(0, 20);
    g.expect.life(1, 18);
  });
});
