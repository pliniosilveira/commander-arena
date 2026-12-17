// The three Curses of the Nature of the Beast deck (issue 240): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine
// scenario and is played through applyAction at three seats. Curse of Predation and Curse of the Forsaken: "Whenever a creature attacks enchanted player, ..." (once for each creature
// declared as attacking that player as a player). Curse of Chaos: "Whenever a player attacks enchanted player with one or more creatures, that attacking player may discard a card. If
// the player does, they draw a card." (once for each declaration).
// Pins: CR 303.4m (an Aura that enchants a player), CR 508.1b (an attack on a planeswalker of that player is not one on them, the cards' ruling), CR 603.2c, CR 608.2c and 608.2d (the
// player asked does the "if the player does" sentence only when they discarded), CR 122.1 (counters), CR 119.3 (life).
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

const PREDATION = real('Curse of Predation');
const FORSAKEN = real('Curse of the Forsaken');
const CHAOS = real('Curse of Chaos');
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 10 }, () => 'Plains');

test.each([PREDATION, FORSAKEN, CHAOS])('$name is a valid card', (card) => {
  expect(validateCard(card)).toEqual([]);
});

/** Seat 0 casts the Curse on `enchanted` in its precombat main phase, at three seats; every seat has a Grizzly Bears. */
function table(curse: CardDefinition, enchanted: 0 | 1 | 2): ScenarioGame {
  let b = scenario({ seats: 3 })
    .define(curse)
    .seat(0)
    .library(...LIB)
    .hand(curse.name, 'Island')
    .battlefield('Mountain', 'Forest', 'Plains', BEARS, 'Llanowar Elves');
  for (const s of [1, 2] as const) {
    b = b
      .seat(s)
      .library(...LIB)
      .hand('Island')
      .battlefield(BEARS);
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(curse.name, { targets: [{ player: enchanted }], pay: true });
  g.passAll();
  expect(g.state.objects[g.id(curse.name)]?.attachedToPlayer).toBe(enchanted);
  return g;
}

const bearsOf = (g: ScenarioGame, seat: 0 | 1 | 2) => g.id({ name: BEARS, seat });

describe('Curse of Predation', () => {
  test('each creature attacking the enchanted player gets a +1/+1 counter; one attacking another opponent does not', () => {
    const g = table(PREDATION, 1);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: BEARS, seat: 0 }, target: { player: 1 } },
      { attacker: 'Llanowar Elves', target: { player: 2 } },
    ]);
    g.passAll();
    g.expect.counters({ name: BEARS, seat: 0 }, { '+1/+1': 1 });
    g.expect.counters('Llanowar Elves', {});
    g.expect.invariants();
  });

  test("the creature of the enchanted player's opponent gets it, whoever controls the Curse", () => {
    const g = table(PREDATION, 0);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.act(1).attack([bearsOf(g, 1)], { player: 0 });
    g.passAll();
    expect(g.state.objects[bearsOf(g, 1)]?.counters).toEqual({ '+1/+1': 1 });
  });
});

describe('Curse of the Forsaken', () => {
  test("the attacking creature's controller gains 1 life for each creature attacking the enchanted player", () => {
    const g = table(FORSAKEN, 2);
    g.advanceTo('declareAttackers');
    g.act(0).attack([bearsOf(g, 0), 'Llanowar Elves'], { player: 2 });
    g.act(0).orderTriggers(0, 1); // one trigger for each creature
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(42);
    expect(g.state.seats[1]?.life).toBe(40);
  });

  test('an attack on another player gains nothing', () => {
    const g = table(FORSAKEN, 2);
    g.advanceTo('declareAttackers');
    g.act(0).attack([bearsOf(g, 0)], { player: 1 });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(40);
  });
});

describe('Curse of Chaos', () => {
  test('once for the declaration: the attacking player may discard a card, and then draws one', () => {
    const g = table(CHAOS, 1);
    g.advanceTo('declareAttackers');
    g.act(0).attack([bearsOf(g, 0), 'Llanowar Elves'], { player: 1 });
    g.passAll();
    g.act(0).accept(); // the one card in hand is discarded
    g.passAll();
    g.expect.zone('Island', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('the player who declines neither discards nor draws', () => {
    const g = table(CHAOS, 1);
    g.advanceTo('declareAttackers');
    g.act(0).attack([bearsOf(g, 0)], { player: 1 });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.librarySize(0, LIB.length);
  });

  test('a player with no card to discard does not draw', () => {
    const g = table(CHAOS, 1);
    g.act(0).playLand('Island');
    g.advanceTo('declareAttackers');
    g.act(0).attack([bearsOf(g, 0)], { player: 1 });
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, LIB.length);
  });

  test('another opponent attacking the enchanted player is the one asked', () => {
    const g = table(CHAOS, 2);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.act(1).attack([bearsOf(g, 1)], { player: 2 });
    g.passAll();
    g.act(1).accept();
    g.act(1).chooseCards({ name: 'Island', seat: 1 }); // seat 1 drew a Plains this turn
    g.passAll();
    g.expect.zone('Island', 'graveyard', { seat: 1 });
    g.expect.handSize(1, 2);
    g.expect.handSize(0, 1);
  });
});
