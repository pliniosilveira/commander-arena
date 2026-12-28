// "Switch target creature's power and toughness until end of turn." (Twisted Image, About Face, Inside Out, Transmutation, Merfolk and Dwarven Thaumaturgist, Crookclaw Transmuter, Twisted
// Reflection), SYNTHETIC cards with the real wording. Pins: CR 613.4d (layer 7d: the switch applies after every other power and toughness effect and counter), CR 611.2a (an effect of one
// resolution lasts to the stated end), CR 115.1 (a target), CR 514.2 (the end of the turn).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const SWITCH = parsed(
  'SYNTHETIC Parsed About Face',
  'Instant',
  "Switch target creature's power and toughness until end of turn.",
  { manaCost: '{R}', colors: ['R'] },
);
const DRAW = parsed(
  'SYNTHETIC Parsed Inside Out',
  'Instant',
  "Switch target creature's power and toughness until end of turn.\nDraw a card.",
  { manaCost: '{U}', colors: ['U'] },
);
const WIZARD = parsed(
  'SYNTHETIC Parsed Thaumaturgist',
  'Creature — Merfolk Wizard',
  "{T}: Switch target creature's power and toughness until end of turn.",
  { manaCost: '{2}{U}', colors: ['U'], power: '1', toughness: '1' },
);
const OGRE = parsed('SYNTHETIC Parsed Ogre', 'Creature — Ogre', '', {
  manaCost: '{2}{R}',
  colors: ['R'],
  power: '4',
  toughness: '1',
});
const FILLER = Array.from({ length: 6 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([SWITCH, DRAW, WIZARD])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    "Switch target creature's power and toughness.",
    "Switch target creature's power and toughness until your next turn.",
    "Switch target creature's power and toughness until the end of turn.",
    "Switch target player's power and toughness until end of turn.",
    "Switch target creature's power until end of turn.",
  ])('%s', (text) => {
    expect(dropped(text, 'instant'), text).toBeDefined();
  });
});

describe('the power and toughness of the target are switched until the end of the turn (CR 613.4d)', () => {
  const build = (card: CardDefinition) =>
    scenario()
      .define(card)
      .define(OGRE)
      .seat(0)
      .hand(card.name)
      .battlefield('Island', 'Island', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield(OGRE.name, { label: 'ogre' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a 4/1 becomes a 1/4 and is a 4/1 again in the next turn', () => {
    const g = build(SWITCH);
    g.expect.pt('ogre', 4, 1);
    g.act(0).cast(SWITCH.name, { pay: true, targets: ['ogre'] });
    g.passAll();
    g.expect.pt('ogre', 1, 4);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('ogre', 4, 1);
    g.expect.invariants();
  });

  test('with the spell that also draws a card', () => {
    const g = build(DRAW);
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(DRAW.name, { pay: true, targets: ['ogre'] });
    g.passAll();
    g.expect.pt('ogre', 1, 4);
    expect(g.state.seats[0]?.hand.length).toBe(before);
  });

  test('the effect is a switchPt of the target', () => {
    const [ability] =
      readAll("{T}: Switch target creature's power and toughness until end of turn.", 'creature')
        .abilities ?? [];
    expect(ability).toMatchObject({
      kind: 'activated',
      effect: { kind: 'switchPt', duration: 'untilEndOfTurn' },
    });
  });
});

describe('an activated ability of a creature', () => {
  test('the tap ability switches the target', () => {
    const g = scenario()
      .define(WIZARD)
      .define(OGRE)
      .seat(0)
      .battlefield(WIZARD.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(OGRE.name, { label: 'ogre' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();
    g.act(0).activate(WIZARD.name, { targets: ['ogre'] });
    g.passAll();
    g.expect.pt('ogre', 1, 4);
  });
});
