// Archnemesis (Doom Prevails deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction at two, three and four seats. "Enchant opponent. Whenever you attack enchanted player, that player loses 2 life. You draw a card and gain 2 life. Whenever a player attacks
// you, you may attach this Aura to that player."
// Pins: CR 702.5a and 303.4m (an Aura that enchants a player; "enchant opponent": CR 102.3), CR 508.1b and 603.2c (the trigger is once for the declaration, and only an attack on the
// player as a player counts), CR 701.3 (attach: the Aura moves to the attacker, a legal host only), CR 603.5 (the controller may decline), CR 119.3 (life loss).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ARCH = real('Archnemesis');
const A = ARCH.name;
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 10 }, () => 'Plains');

test('the card is valid', () => {
  expect(validateCard(ARCH)).toEqual([]);
});

/** Seat 0 casts Archnemesis on `enchanted` in its precombat main phase. */
function table(seats: 2 | 3 | 4, enchanted: 1 | 2 | 3): ScenarioGame {
  let b = scenario({ seats })
    .define(ARCH)
    .seat(0)
    .library(...LIB)
    .hand(A, 'Plains')
    .battlefield('Island', 'Swamp', 'Swamp', BEARS);
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s as 1 | 2 | 3)
      .library(...LIB)
      .battlefield(BEARS);
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(A, { targets: [{ player: enchanted }], pay: true });
  g.passAll();
  expect(g.state.objects[g.id(A)]?.attachedToPlayer).toBe(enchanted);
  return g;
}

describe('whenever you attack enchanted player', () => {
  test.each([2, 3, 4] as const)(
    'at %i seats only the enchanted player loses 2 life, once, and you draw and gain 2',
    (seats) => {
      const enchanted = (seats - 1) as 1 | 2 | 3;
      const g = table(seats, enchanted);
      const hand = g.state.seats[0]?.hand.length ?? 0;
      g.advanceTo('declareAttackers');
      g.act(0).attack([BEARS], { player: enchanted });
      g.passAll();
      for (let s = 1; s < seats; s += 1) {
        // The trigger resolved in the declare attackers step, before combat damage: only the enchanted player lost the 2 life.
        expect(g.state.seats[s]?.life, `seat ${s}`).toBe(s === enchanted ? 38 : 40);
      }
      expect(g.state.seats[0]?.life).toBe(42);
      expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
      g.expect.invariants();
    },
  );

  test('an attack on another opponent is not an attack on the enchanted player', () => {
    const g = table(3, 1);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS], { player: 2 });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(40);
    expect(g.state.seats[0]?.life).toBe(40);
    expect(g.state.seats[0]?.hand.length).toBe(hand);
  });
});

describe('whenever a player attacks you, you may attach this Aura to that player', () => {
  test('the Aura moves from the enchanted player to the attacker, who is then the enchanted player', () => {
    const g = table(3, 2);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.act(1).attack([BEARS], { player: 0 });
    g.passAll(); // the ability resolves and asks seat 0
    g.act(0).accept();
    g.passAll();
    expect(g.state.objects[g.id(A)]?.attachedToPlayer).toBe(1);
    g.expect.invariants();
  });

  test('the controller may decline', () => {
    const g = table(3, 2);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.act(1).attack([BEARS], { player: 0 });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(g.state.objects[g.id(A)]?.attachedToPlayer).toBe(2);
  });

  test('an attack on another player does not trigger it', () => {
    const g = table(3, 2);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.act(1).attack([BEARS], { player: 2 });
    expect(g.state.pending?.kind).not.toBe('mayEffect');
    expect(g.state.objects[g.id(A)]?.attachedToPlayer).toBe(2);
  });
});
