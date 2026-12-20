// "This land enters tapped unless it's your first, second, or third turn of the game." (Starting Town). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar
// as a card with no override and is played through applyAction. Pins: CR 500.1 (a player's turns are counted, the one in progress included), CR 614.1c (enters tapped), CR 305.1.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const TOWN = real('Starting Town');
const LIB = Array.from({ length: 10 }, () => 'Plains');

/** Seat 0 plays the land in its main phase of game turn `turn` (two seats, seat 0 first: turn 5 is its third turn, turn 7 its fourth). */
function played(turn: number) {
  const g = scenario({ seats: 2 })
    .define(TOWN)
    .seat(0)
    .library(...LIB)
    .hand(TOWN.name)
    .seat(1)
    .library(...LIB)
    .at('precombatMain', { active: 0, turn })
    .build();
  g.act(0).playLand(TOWN.name);
  g.expect.invariants();
  return g.object({ name: TOWN.name, seat: 0 });
}

describe('Starting Town: enters tapped unless it is your first, second, or third turn of the game', () => {
  test('the card is valid', () => {
    expect(validateCard(TOWN)).toEqual([]);
  });

  test('on its controller first and third turns it enters untapped', () => {
    expect(played(1).tapped).toBe(false);
    expect(played(5).tapped).toBe(false);
  });

  test('on the fourth turn it enters tapped', () => {
    expect(played(7).tapped).toBe(true);
  });

  test('"your second turn" alone is not read', () => {
    expect(
      dropped("This land enters tapped unless it's your second turn of the game.", 'land').text,
    ).toMatch(/second/);
  });
});
