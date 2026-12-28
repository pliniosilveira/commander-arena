// "Whenever a player taps a land for mana, that player adds one mana of any type that land produced." (Mana Flare, Heartbeat of Spring, Dictate of Karametra, Zhur-Taa Ancient, Lavaleaper's
// "basic land"), SYNTHETIC cards with the real wording. Pins: CR 106.12a (a permanent is tapped for mana as its mana ability resolves), CR 605.1b and 605.4a (a triggered mana ability resolves
// at once into the same pool), CR 106.1b (colorless is a type of mana), CR 603.2.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const FLARE = parsed(
  'SYNTHETIC Parsed Flare',
  'Enchantment',
  'Whenever a player taps a land for mana, that player adds one mana of any type that land produced.',
  { manaCost: '{2}{R}', colors: ['R'] },
);
const LEAPER = parsed(
  'SYNTHETIC Parsed Leaper',
  'Creature — Elemental',
  'Whenever a player taps a basic land for mana, that player adds one mana of any type that land produced.',
  { manaCost: '{3}{R}', colors: ['R'], power: '2', toughness: '2' },
);

describe('the cards are valid', () => {
  test.each([FLARE, LEAPER])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    'Whenever a player taps a land for mana, that player adds two mana of any type that land produced.',
    'Whenever a player taps a land for mana, that player adds one mana of any color that land produced.',
    'Whenever a player taps a land for mana, that player adds one mana of any type that land produced and draws a card.',
    'Whenever a player taps a land for mana, you add one mana of any type that land produced.',
    'Whenever a player taps a creature for mana, that player adds one mana of any type that land produced.',
  ])('%s', (text) => {
    expect(dropped(text, 'enchantment'), text).toBeDefined();
  });
});

describe('Mana Flare: the player who taps the land adds one more mana of a type it produced', () => {
  test("the controller's own land makes two mana", () => {
    const g = scenario()
      .define(FLARE)
      .seat(0)
      .battlefield(FLARE.name)
      .battlefield('Forest')
      .seat(1)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GG');
    g.expect.invariants();
  });

  test("an opponent's land makes its controller two mana, and nothing for the Flare's controller", () => {
    const g = scenario()
      .define(FLARE)
      .seat(0)
      .battlefield(FLARE.name)
      .battlefield('Forest')
      .seat(1)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).tapForMana('Mountain');
    g.expect.pool(1, 'RR');
    g.expect.pool(0, '');
  });
});

describe('Lavaleaper: only a basic land', () => {
  const build = (land: string) =>
    scenario()
      .define(LEAPER)
      .seat(0)
      .battlefield(LEAPER.name)
      .battlefield(land)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();

  test('a basic land makes two mana', () => {
    const g = build('Forest');
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GG');
  });

  test('the trigger names a basic land, for any player, and the effect is the mana of the produced type', () => {
    const [ability] =
      readAll(
        'Whenever a player taps a basic land for mana, that player adds one mana of any type that land produced.',
        'creature',
      ).abilities ?? [];
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'tappedForMana', by: 'tapper', what: { supertypes: ['basic'] } },
      effect: { kind: 'addMana', mana: { kind: 'producedType' } },
    });
  });
});
