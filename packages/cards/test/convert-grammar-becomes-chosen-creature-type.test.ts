// "~ becomes the creature type of your choice until end of turn." (Mistform Stalker, Mistform Dreamer, Mistform Mask, Trickery Charm), SYNTHETIC cards with the real wording. Pins: CR 205.3m
// (creature types), CR 205.3d (a type-changing effect replaces the creature types), CR 608.2d (the controller chooses as it resolves), CR 611.2a (until end of turn), CR 514.2 (cleanup).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const SHAPER = parsed(
  'SYNTHETIC Parsed Shaper',
  'Creature — Illusion',
  '{1}: This creature becomes the creature type of your choice until end of turn.',
  { manaCost: '{1}{U}', colors: ['U'], power: '2', toughness: '2' },
);
const CHARM = parsed(
  'SYNTHETIC Parsed Charm',
  'Instant',
  'Target creature becomes the creature type of your choice until end of turn.',
  { manaCost: '{U}', colors: ['U'] },
);
const OGRE = parsed('SYNTHETIC Parsed Ogre', 'Creature — Ogre Warrior', '', {
  manaCost: '{3}{R}',
  colors: ['R'],
  power: '4',
  toughness: '4',
});
const FILLER = Array.from({ length: 6 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([SHAPER, CHARM])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    'This creature becomes the creature type of your choice.',
    'This creature becomes the creature type of your choice until your next turn.',
    'This creature becomes a creature type of your choice until end of turn.',
    'This creature becomes the creature type of your choice in addition to its other types until end of turn.',
    'Target land becomes the creature type of your choice until end of turn.',
    'Target creatures become the creature type of your choice until end of turn.',
    'This creature becomes the creature type of an opponent’s choice until end of turn.',
  ])('%s', (text) => {
    expect(dropped(text, 'instant'), text).toBeDefined();
  });
});

describe('the AST', () => {
  test('a choice of creature type, then the creature is that type until end of turn', () => {
    const [ability] =
      readAll(
        '{1}: This creature becomes the creature type of your choice until end of turn.',
        'creature',
      ).abilities ?? [];
    expect(ability).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'chooseCreatureType' },
          { kind: 'setTypes', chosenCreatureType: true, duration: 'untilEndOfTurn' },
        ],
      },
    });
  });
});

describe('the creature type chosen replaces the creature types until the turn ends (CR 205.3d, 611.2a)', () => {
  const build = () =>
    scenario()
      .define(CHARM)
      .define(OGRE)
      .seat(0)
      .hand(CHARM.name)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .seat(1)
      .battlefield(OGRE.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Ogre Warrior becomes a Goblin, then an Ogre Warrior again next turn', () => {
    const g = build();
    g.act(0).cast(CHARM.name, { pay: true, targets: [OGRE.name] });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Goblin');
    g.passAll();
    g.expect.derived(OGRE.name, { subtypes: ['Goblin'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(OGRE.name, { subtypes: ['Ogre', 'Warrior'] });
    g.expect.invariants();
  });
});
