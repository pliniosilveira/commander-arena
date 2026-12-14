// "~ can't attack unless defending player controls an Island." and the like (Serpent of the Endless Sea, Manta Ray, Sealock Monster; CR 508.1a, 508.5): the creature may be declared
// attacking only a player of whom the condition holds, and may still attack another player. SYNTHETIC cards; the Oracle lines are the real example lines of the family of
// reports/families.json (the owner's run). Played through applyAction on three seats.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const make = (name: string, line: string) =>
  parsed(name, 'Creature — Serpent', line, { manaCost: '{2}{U}', power: '3', toughness: '3' });

const island = make(
  'SYNTHETIC Island Serpent',
  "~ can't attack unless defending player controls an Island.",
);
const flier = make(
  'SYNTHETIC Flier Hunter',
  "~ can't attack unless defending player controls a creature with flying.",
);
const monarch = make(
  'SYNTHETIC Crown Hunter',
  "~ can't attack unless defending player is the monarch.",
);
const grave = make(
  'SYNTHETIC Grave Hunter',
  "~ can't attack unless defending player has seven or more cards in their graveyard.",
);

/** Seat 0 has the creature; seat 1 has `theirs` (card names, battlefield); seat 2 has nothing. */
const table = (
  card: typeof island,
  theirs: readonly string[],
  graveyard: readonly string[] = [],
) => {
  const b = scenario({ seats: 3 })
    .define(card)
    .seat(0)
    .battlefield(card.name)
    .library('Forest', 'Forest')
    .seat(1)
    .library('Forest', 'Forest');
  if (theirs.length > 0) b.battlefield(...theirs);
  if (graveyard.length > 0) b.graveyard(...graveyard);
  return b
    .seat(2)
    .library('Forest', 'Forest')
    .at('beginningOfCombat', { active: 0, turn: 3 })
    .build();
};

const attacking = (g: ScenarioGame, card: typeof island, seat: 1 | 2) => {
  g.advanceTo('declareAttackers');
  g.act(0).attack([{ name: card.name, seat: 0 }], { player: seat });
};

describe("can't attack unless defending player ... (CR 508.1a, 508.5)", () => {
  test('the cards are valid', () => {
    for (const c of [island, flier, monarch, grave]) expect(validateCard(c), c.name).toEqual([]);
  });

  test('a player who controls an Island may be attacked; one who does not may not', () => {
    const g = table(island, ['Island']);
    attacking(g, island, 1);
    g.expect.combat({ attackers: [island.name] });
    const h = table(island, ['Island']);
    h.advanceTo('declareAttackers');
    expect(() => h.act(0).attack([{ name: island.name, seat: 0 }], { player: 2 })).toThrow();
  });

  test('with nobody controlling an Island the creature cannot attack at all', () => {
    const g = table(island, ['Forest']);
    g.advanceTo('declareAttackers');
    expect(() => g.act(0).attack([{ name: island.name, seat: 0 }], { player: 1 })).toThrow();
  });

  test('"a creature with flying": a Serra Angel lets that player be attacked', () => {
    attacking(table(flier, ['Serra Angel']), flier, 1);
    const g = table(flier, ['Grizzly Bears']);
    g.advanceTo('declareAttackers');
    expect(() => g.act(0).attack([{ name: flier.name, seat: 0 }], { player: 1 })).toThrow();
  });

  test('"has seven or more cards in their graveyard": six is not enough', () => {
    const seven = Array.from({ length: 7 }, () => 'Forest');
    attacking(table(grave, [], seven), grave, 1);
    const g = table(grave, [], seven.slice(0, 6));
    g.advanceTo('declareAttackers');
    expect(() => g.act(0).attack([{ name: grave.name, seat: 0 }], { player: 1 })).toThrow();
  });

  test('another wording is not read ("is poisoned", "can\'t block", a second instruction)', () => {
    for (const line of [
      "~ can't attack unless defending player is poisoned.",
      "~ can't block unless defending player controls an Island.",
      "~ can't attack unless defending player controls an Island and draw a card.",
    ]) {
      expect(dropped(line, 'creature'), line).toBeTruthy();
    }
  });
});
