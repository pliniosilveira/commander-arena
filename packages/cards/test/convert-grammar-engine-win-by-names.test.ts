// Win-by-names cards (issue 140): Biovisionary ("if you control four or more creatures named ~, you win the game"), Liliana's Contract ("... four or more Demons with different names ...")
// and Maze's End ("If you control ten or more Gates with different names, you win the game."). The REAL Oracle text (the golden corpus) goes through the grammar with no override, is defined
// in an engine scenario and is played through applyAction. The Gates and Demons that fill the board are SYNTHETIC (invented names, no real card data).
// Rules pinned: CR 201.2 (a name is a characteristic; "different names" counts each name once), 603.4 (intervening "if": checked as the ability triggers and as it resolves),
// 104.2b (an effect may state that a player wins the game), 101.4 (three seats: both opponents lose), 400.7 (Maze's End returns to hand before the search).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden, type StoredCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function supported(stored: StoredCard, label: string): CardDefinition {
  const imported = importCard(stored, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, label).toEqual([]);
  expect(imported.support.reasons, label).toEqual([]);
  expect(imported.support.status, label).toBe('supported');
  return imported.definition;
}

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return supported(fromGoldenCard(card), name);
}

/** A SYNTHETIC vanilla Gate: a land with the subtype Gate and no ability. */
function gate(name: string): CardDefinition {
  return supported(syntheticCard({ name, typeLine: 'Land — Gate', oracleText: '' }), name);
}

/** A SYNTHETIC vanilla Demon creature. */
function demon(name: string): CardDefinition {
  return supported(
    syntheticCard({
      name,
      manaCost: '{B}',
      typeLine: 'Creature — Demon',
      power: '1',
      toughness: '1',
      colors: ['B'],
    }),
    name,
  );
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('Biovisionary (creatures named ~)', () => {
  const BIO = real('Biovisionary');

  const game = (copies: number) =>
    scenario({ seats: 3 })
      .define(BIO)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(...Array.from({ length: copies }, () => BIO.name))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(BIO)).toEqual([]);
  });

  test('three creatures with its name at the end step: nothing happens', () => {
    const g = game(3);
    g.advanceTo('end');
    g.passAll();
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
    g.expect.invariants();
  });

  test('four creatures with its name at the end step win the game', () => {
    const g = game(4);
    g.advanceTo('end');
    // Each creature with the name has the ability: four triggers, put on the stack in any order.
    g.act(0).orderTriggers(0, 1, 2, 3);
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });

  test('the opponent controlling creatures with the name does not count for me', () => {
    const g = scenario({ seats: 3 })
      .define(BIO)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BIO.name, BIO.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BIO.name, BIO.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
  });
});

describe("Liliana's Contract (Demons with different names)", () => {
  const CONTRACT = real("Liliana's Contract");
  const A = demon('SYNTHETIC Demon A');
  const B = demon('SYNTHETIC Demon B');
  const C = demon('SYNTHETIC Demon C');
  const D = demon('SYNTHETIC Demon D');

  const game = (board: readonly string[]) =>
    [A, B, C, D]
      .reduce((b, card) => b.define(card), scenario({ seats: 3 }).define(CONTRACT))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CONTRACT.name, ...board)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(CONTRACT)).toEqual([]);
  });

  test('four Demons but only three different names: no win', () => {
    const g = game([A.name, A.name, B.name, C.name]);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
    g.expect.invariants();
  });

  test('four Demons with four different names win at my upkeep', () => {
    const g = game([A.name, B.name, C.name, D.name]);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });
});

describe("Maze's End (Gates with different names)", () => {
  const MAZE = real("Maze's End");
  const GATES = Array.from({ length: 10 }, (_, i) => gate(`SYNTHETIC Gate ${i + 1}`));

  const game = (board: readonly string[], found: string) =>
    GATES.reduce((b, card) => b.define(card), scenario({ seats: 3 }).define(MAZE))
      .seat(0)
      .library(found, ...LIBRARY)
      .battlefield(MAZE.name, 'Island', 'Island', 'Island', ...board)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const names = GATES.map((g) => g.name);

  test('the card is valid', () => {
    expect(validateCard(MAZE)).toEqual([]);
  });

  test('nine Gates with different names, the search finds the tenth: I win', () => {
    const g = game(names.slice(0, 9), names[9] ?? '');
    g.act(0).activate(MAZE.name).pay();
    g.passAll();
    g.act(0).chooseCards(names[9] ?? '');
    g.expect.gameOver({ win: 0 });
  });

  test('ten Gates but a repeated name (nine different names): no win', () => {
    const board = [...names.slice(0, 8), names[0] ?? ''];
    const g = game(board, names[9] ?? '');
    g.act(0).activate(MAZE.name).pay();
    g.passAll();
    g.act(0).chooseCards(names[9] ?? '');
    g.expect.zone(names[9] ?? '', 'battlefield', { seat: 0 });
    g.expect.zone(MAZE.name, 'hand', { seat: 0 });
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
    g.expect.invariants();
  });
});
