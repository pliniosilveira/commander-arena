// Veloci-Ramp-Tor deck (issue 137), group B: "{X}{W}: Put target card with mana value X exiled with ~ into its owner's graveyard. You gain X life." after "When ~ enters, for each opponent, exile
// up to one target nonland permanent that player controls until ~ leaves the battlefield." (CR 607.2a, 115.1, 400.3, 406.3, 107.3a, 202.3). The wording is that of Bronzebeak Foragers; every
// card name starts with "SYNTHETIC". The table has three seats, so the ETB exiles one permanent of each of two opponents.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

const forager = parsed(
  'SYNTHETIC Parsed Forager',
  'Creature — Dinosaur',
  "When ~ enters, for each opponent, exile up to one target nonland permanent that player controls until ~ leaves the battlefield.\n{X}{W}: Put target card with mana value X exiled with ~ into its owner's graveyard. You gain X life.",
  { manaCost: '{3}{W}', power: '3', toughness: '4', colors: ['W'] },
);
const gem = parsed('SYNTHETIC Parsed Gem', 'Artifact', 'Flash', { manaCost: '{2}' });
const idol = parsed('SYNTHETIC Parsed Idol', 'Artifact', 'Flash', { manaCost: '{3}' });
const rock = parsed('SYNTHETIC Parsed Rock', 'Artifact', 'Flash', { manaCost: '{4}' });

const board = () =>
  scenario({ seats: 3 })
    .define(forager)
    .define(gem)
    .define(idol)
    .define(rock)
    .seat(0)
    .life(10)
    .library(...FILLER)
    .hand(forager.name)
    .battlefield('Plains', { count: 8 })
    .seat(1)
    .life(20)
    .library(...FILLER)
    .battlefield(gem.name)
    .battlefield(rock.name)
    .seat(2)
    .life(20)
    .library(...FILLER)
    .battlefield(idol.name)
    .at('precombatMain', { active: 0 })
    .build();

/** The forager is cast and exiles the gem of seat 1 and the idol of seat 2. */
const withExiled = () => {
  const g = board();
  g.act(0).cast(forager.name, { pay: true });
  g.passAll();
  g.act(0).chooseTargets(gem.name, idol.name);
  g.passAll();
  g.expect.zone(gem.name, 'exile', { seat: 1 });
  g.expect.zone(idol.name, 'exile', { seat: 2 });
  return g;
};

describe('"{X}{W}: Put target card with mana value X exiled with ~ into its owner\'s graveyard. You gain X life."', () => {
  test("X = 2: the card of mana value 2 goes to its owner's graveyard and you gain 2 life", () => {
    const g = withExiled();
    g.act(0).activate(forager.name, { x: 2, targets: [gem.name], pay: true });
    g.passAll();
    g.expect.zone(gem.name, 'graveyard', { seat: 1 });
    g.expect.zone(idol.name, 'exile', { seat: 2 });
    g.expect.life(0, 12);
    g.expect.invariants();
  });

  test("X = 3: the card of the third seat goes to that seat's graveyard and you gain 3 life", () => {
    const g = withExiled();
    g.act(0).activate(forager.name, { x: 3, targets: [idol.name], pay: true });
    g.passAll();
    g.expect.zone(idol.name, 'graveyard', { seat: 2 });
    g.expect.zone(gem.name, 'exile', { seat: 1 });
    g.expect.life(0, 13);
  });

  test('a card of another mana value is not a legal target for that X', () => {
    const g = withExiled();
    expect(() =>
      g.act(0).activate(forager.name, { x: 3, targets: [gem.name], pay: true }),
    ).toThrow();
    g.expect.zone(gem.name, 'exile', { seat: 1 });
  });

  test('a card not exiled with it (a permanent on the battlefield) is not a legal target', () => {
    const g = withExiled();
    g.expect.zone(rock.name, 'battlefield', { seat: 1 });
    expect(() =>
      g.act(0).activate(forager.name, { x: 4, targets: [rock.name], pay: true }),
    ).toThrow();
    g.expect.zone(rock.name, 'battlefield', { seat: 1 });
  });
});
