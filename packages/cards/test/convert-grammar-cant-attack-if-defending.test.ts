// "~ can't attack if defending player controls an untapped land / an untapped creature with power N or greater/less." (Veteran Brawlers, Mogg Jailer, Goblin Mutant, Orgg), SYNTHETIC cards
// with the real wording. Pins: CR 508.1a (a creature can't be declared as an attacker if a restriction forbids it), CR 508.5 (the defending player of the attack).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const LAND_SHY = parsed(
  'SYNTHETIC Parsed Land Shy',
  'Creature — Human',
  "This creature can't attack if defending player controls an untapped land.",
  { manaCost: '{1}{R}', colors: ['R'], power: '3', toughness: '3' },
);
const POWER_SHY = parsed(
  'SYNTHETIC Parsed Power Shy',
  'Creature — Goblin',
  "This creature can't attack if defending player controls an untapped creature with power 3 or greater.",
  { manaCost: '{1}{R}', colors: ['R'], power: '3', toughness: '3' },
);
const SMALL_SHY = parsed(
  'SYNTHETIC Parsed Small Shy',
  'Creature — Goblin',
  "This creature can't attack if defending player controls an untapped creature with power 2 or less.",
  { manaCost: '{1}{R}', colors: ['R'], power: '3', toughness: '3' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const OGRE = parsed('SYNTHETIC Parsed Ogre', 'Creature — Ogre', '', {
  manaCost: '{3}{R}',
  colors: ['R'],
  power: '4',
  toughness: '4',
});
const FILLER = Array.from({ length: 6 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([LAND_SHY, POWER_SHY, SMALL_SHY])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    "This creature can't attack if defending player controls an untapped land",
    "This creature can't attack if defending player is poisoned.",
    "This creature can't block if defending player controls an untapped land.",
    "This creature can't attack if an opponent controls an untapped land.",
    "This creature can't attack if defending player controls an untapped land and draw a card.",
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('the attacker is barred only while the condition holds for the defending player (CR 508.1a)', () => {
  const attackWith = (
    card: CardDefinition,
    defenders: readonly (string | { name: string; tapped: true })[],
  ) => {
    const b = scenario()
      .define(card)
      .define(BEAR)
      .define(OGRE)
      .seat(0)
      .battlefield(card.name)
      .library(...FILLER)
      .seat(1);
    for (const d of defenders) {
      if (typeof d === 'string') b.battlefield(d);
      else b.battlefield(d.name, { tapped: true });
    }
    const g = b
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    return g;
  };

  test('an untapped land stops it, a tapped one or none does not', () => {
    attackWith(LAND_SHY, ['Island']).expect.canAttack(LAND_SHY.name, false);
    attackWith(LAND_SHY, [{ name: 'Island', tapped: true }]).expect.canAttack(LAND_SHY.name, true);
    attackWith(LAND_SHY, []).expect.canAttack(LAND_SHY.name, true);
  });

  test('power 3 or greater: an untapped 4/4 stops it, an untapped 2/2 does not', () => {
    attackWith(POWER_SHY, [OGRE.name]).expect.canAttack(POWER_SHY.name, false);
    attackWith(POWER_SHY, [BEAR.name]).expect.canAttack(POWER_SHY.name, true);
    attackWith(POWER_SHY, [{ name: OGRE.name, tapped: true }]).expect.canAttack(
      POWER_SHY.name,
      true,
    );
  });

  test('power 2 or less: an untapped 2/2 stops it, an untapped 4/4 does not', () => {
    attackWith(SMALL_SHY, [BEAR.name]).expect.canAttack(SMALL_SHY.name, false);
    attackWith(SMALL_SHY, [OGRE.name]).expect.canAttack(SMALL_SHY.name, true);
  });
});
