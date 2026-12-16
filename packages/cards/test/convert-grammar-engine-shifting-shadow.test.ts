// Shifting Shadow, run through the engine as written: a SYNTHETIC card with the wording of the real one.
// "Enchant creature / Enchanted creature has haste and \"At the beginning of your upkeep, destroy this creature. Reveal cards from the top of your library until you reveal a creature card.
// Put that card onto the battlefield and attach Shifting Shadow to it, then put all other cards revealed this way on the bottom of your library in a random order.\""
// Pins: CR 503.1 (upkeep trigger), CR 701.20 (reveal), CR 401.4 (library order), CR 701.3 (attach), CR 303.4f (an Aura put onto the battlefield attached), CR 613.1f (granted ability).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const NAME = 'SYNTHETIC Parsed Shadow';
const shadow = parsed(
  NAME,
  'Enchantment — Aura',
  `Enchant creature\nEnchanted creature has haste and "At the beginning of your upkeep, destroy this creature. Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and attach ${NAME} to it, then put all other cards revealed this way on the bottom of your library in a random order."`,
  { manaCost: '{1}{R}' },
);
const bear = (n: string) =>
  parsed(n, 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
const OLD = bear('SYNTHETIC Parsed Old Bear');
const NEW = bear('SYNTHETIC Parsed New Bear');

describe('the lowering', () => {
  test('a reveal until, then an attach of the granting Aura to the card found', () => {
    const text = JSON.stringify(shadow.faces[0]?.abilities);
    expect(text).toContain('"revealUntil"');
    expect(text).toContain('"kind":"granter"');
    expect(text).toContain('"kind":"moved"');
  });
});

describe('the engine', () => {
  test('at your upkeep the creature dies and the Aura goes to the first creature card of the library', () => {
    const g = scenario({ seats: 3 })
      .define(shadow)
      .define(OLD)
      .define(NEW)
      .seat(0)
      .library('Forest', 'Island', NEW.name, 'Mountain')
      .battlefield(OLD.name)
      .battlefield(NAME, { attachedTo: OLD.name })
      .seat(1)
      .library('Forest', 'Forest')
      .seat(2)
      .library('Forest', 'Forest')
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.zone(OLD.name, 'graveyard', { seat: 0 });
    g.expect.zone(NEW.name, 'battlefield', { seat: 0 });
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.attached(NAME, NEW.name);
    g.expect.librarySize(0, 3);
    g.expect.invariants();
  });
});
