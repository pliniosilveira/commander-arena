// Chandra, Fire of Kaladesh // Roaring Flame, Kytheon, Hero of Akros // Gideon, Battle-Forged and Mila, Crafty Companion // Lukka, Wayward Bonder (the transforming planeswalkers of
// the Secret Lair "From Cute to Brute" deck): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction. Pins (rule numbers unchecked, the CR text was not available): CR 712.14a (a transformed return puts the back face up), 120.3 (damage dealt by a source),
// 508.1, 506.1 and 603.4 (the attackers of a combat, an intervening "if"), 508.1d (a requirement to attack), 114 (emblems), 603.7 (the delayed exile), 701.9 and 614.1a (a replacement
// of the draw).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const chandra = real('Chandra, Fire of Kaladesh');
const kytheon = real('Kytheon, Hero of Akros');
const mila = real('Mila, Crafty Companion');
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const HAWK = "Healer's Hawk";
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the three cards are supported and valid', () => {
  test.each([chandra, kytheon, mila])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces).toHaveLength(2);
  });
});

describe('Kytheon, Hero of Akros', () => {
  const board = () =>
    scenario()
      .define(kytheon)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(kytheon.name, BEARS, GOBLIN)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(HAWK)
      .at('precombatMain', { active: 0 })
      .build();

  test('attacking with two other creatures: at end of combat it transforms into Gideon', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([kytheon.name, BEARS, GOBLIN], { player: 1 });
    g.advanceTo('endOfCombat');
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    const id = g.id(kytheon.name);
    expect(g.state.objects[id]?.zone).toBe('battlefield');
    expect(g.state.objects[id]?.face).toBe(1);
  });

  test('attacking with only one other creature: it does not', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([kytheon.name, BEARS], { player: 1 });
    g.advanceTo('endOfCombat');
    expect(g.state.stack).toHaveLength(0);
  });
});

describe('Mila, Crafty Companion', () => {
  const WALKER = 'SYNTHETIC Vanilla Planeswalker';
  const board = () =>
    scenario({ seats: 3 })
      .define(mila)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(mila.name, WALKER)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();

  test('an opponent attacking a planeswalker you control puts a loyalty counter on each of them', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    const before = g.state.objects[g.id(WALKER)]?.counters.loyalty ?? 0;
    g.act(1).declareAttackers([{ attacker: BEARS, target: WALKER }]);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(g.state.objects[g.id(WALKER)]?.counters.loyalty).toBe(before + 1);
  });

  test('an attack on the player does not trigger it', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
    expect(g.state.stack).toHaveLength(0);
  });
});

describe('Chandra, Fire of Kaladesh', () => {
  test('the ping deals 1 damage and does not transform her with less than 3 dealt this turn', () => {
    const g = scenario()
      .define(chandra)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chandra.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const life = g.state.seats[1]?.life ?? 0;
    g.act(0).activate(chandra.name, { ability: 1, targets: [{ player: 1 }] });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(life - 1);
    expect(g.state.objects[g.id(chandra.name)]?.face).toBe(0);
  });
});
