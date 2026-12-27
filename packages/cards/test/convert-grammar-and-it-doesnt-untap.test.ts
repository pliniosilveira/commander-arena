// "Tap that creature and it doesn't untap during its controller's next untap step" (Matsu-Tribe Sniper, Kashi-Tribe Elite, Frostwalk Bastion and others), SYNTHETIC cards with the real
// wording: "and it doesn't" is another instruction about the same creature, not one more object of the tap.
// Pins (read from the CR text): CR 502.3 (the untap step: a permanent that doesn't untap stays tapped), CR 611.2a (an effect of one resolution lasts to the stated end), CR 603.2.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const ENTER = parsed(
  'SYNTHETIC Parsed Freezer',
  'Creature — Elemental',
  "When ~ enters, tap target creature an opponent controls and it doesn't untap during its controller's next untap step.",
  { manaCost: '{1}{U}', colors: ['U'], power: '1', toughness: '1' },
);
const DAMAGE = parsed(
  'SYNTHETIC Parsed Sniper',
  'Creature — Snake',
  "Whenever ~ deals damage to a creature, tap that creature and it doesn't untap during its controller's next untap step.",
  { manaCost: '{2}{G}', colors: ['G'], power: '2', toughness: '2' },
);
const SPELL = parsed(
  'SYNTHETIC Parsed Chill',
  'Instant',
  "Tap target creature and it doesn't untap during its controller's next untap step.",
  { manaCost: '{U}', colors: ['U'] },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 6 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([ENTER, DAMAGE, SPELL])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    // The creature "it" means is not the one tapped.
    "Tap target creature and it doesn't untap during your next untap step.",
    // Not the next untap step.
    "Tap target creature and it doesn't untap during its controller's untap step.",
  ])('%s', (text) => {
    expect(dropped(text, 'instant'), text).toBeDefined();
  });
});

describe('the creature is tapped and stays tapped for one untap step of its controller (CR 502.3)', () => {
  const build = (spell: CardDefinition) =>
    scenario()
      .define(spell)
      .define(BEAR)
      .seat(0)
      .hand(spell.name)
      .battlefield('Island', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEAR.name, { label: 'bear' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a spell: tapped now, still tapped after the next untap step, untapped after the one after', () => {
    const g = build(SPELL);
    g.act(0).cast(SPELL.name, { pay: true, targets: ['bear'] });
    g.passAll();
    g.expect.tapped('bear', true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped('bear', true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped('bear', false);
    g.expect.invariants();
  });

  test('an enters trigger of a creature: the same', () => {
    const g = build(ENTER);
    g.act(0).cast(ENTER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.tapped('bear', true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped('bear', true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped('bear', false);
  });
});
