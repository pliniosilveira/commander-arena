// "~ can't block creatures with power N or greater/less." (Zurgo Bellstriker, Sunweb, Cyclops Tyrant, Ironclaw Orcs, Brassclaw Orcs, Ironclaw Buzzardiers), SYNTHETIC cards with the
// real wording. Pins: CR 509.1a (a creature can block only what the rules let it), CR 509.1b (blocking restrictions are checked as blockers are declared), CR 613.11 (read after the layers).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const ORC = parsed(
  'SYNTHETIC Parsed Orc Wall',
  'Creature — Orc',
  "This creature can't block creatures with power 2 or greater.",
  { manaCost: '{1}{R}', colors: ['R'], power: '1', toughness: '4' },
);
const WALL = parsed(
  'SYNTHETIC Parsed Weak Wall',
  'Creature — Wall',
  "This creature can't block creatures with power 2 or less.",
  { manaCost: '{1}{W}', colors: ['W'], power: '0', toughness: '4' },
);
const BIG = parsed('SYNTHETIC Parsed Big', 'Creature — Ogre', '', {
  manaCost: '{3}{R}',
  colors: ['R'],
  power: '3',
  toughness: '3',
});
const SMALL = parsed('SYNTHETIC Parsed Small', 'Creature — Goblin', '', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const FILLER = Array.from({ length: 6 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([ORC, WALL])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    "This creature can't block creatures with power 3 or greater unless you pay {1}.",
    "This creature can't block creatures with power 2 or more.",
    "This creature can't block creatures with power greater than this creature's power.",
    "This creature can't block creatures with toughness 2 or greater.",
    "This creature can't block creatures with flying.",
    "This creature can't block creatures with power 2 or greater and can't attack.",
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('the blocker may block only the attackers its restriction leaves (CR 509.1a)', () => {
  const check = (blocker: CardDefinition, attacker: CardDefinition, can: boolean): void => {
    const g = scenario()
      .define(blocker)
      .define(attacker)
      .seat(0)
      .battlefield(attacker.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(blocker.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: attacker.name }]);
    g.advanceTo('declareBlockers');
    // With no creature able to block, the engine asks no one: there is no declare blockers decision at all.
    if (can) g.expect.canBlock(blocker.name, attacker.name, true);
    else expect(g.state.pending?.kind).not.toBe('declareBlockers');
  };

  test('power 2 or greater: a 3-power attacker can not be blocked, a 1-power one can', () => {
    check(ORC, BIG, false);
    check(ORC, SMALL, true);
  });

  test('power 2 or less: a 1-power attacker can not be blocked, a 3-power one can', () => {
    check(WALL, SMALL, false);
    check(WALL, BIG, true);
  });
});
