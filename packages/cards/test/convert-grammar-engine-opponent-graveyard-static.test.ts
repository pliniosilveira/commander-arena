// "As long as an opponent has eight or more cards in their graveyard, Rogues you control get +1/+0" (Soaring Thought-Thief), the REAL card of the golden corpus read through the
// grammar only and played through applyAction. A static ability reads "an opponent has N or more cards in their graveyard" (CR 404.1, 102.2, 611.3a) as one opponent's own graveyard,
// for any number of opponents. Stand-ins are SYNTHETIC (named so).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const THIEF = real('Soaring Thought-Thief');
const ROGUE = parsed('SYNTHETIC Rogue', 'Creature — Human Rogue', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');
const cardsIn = (n: number) => Array.from({ length: n }, () => 'Island');

describe('static condition: an opponent has N or more cards in their graveyard', () => {
  test('lowered as a static condition on the opponent’s own graveyard', () => {
    const parsedFace = readAll(
      'As long as an opponent has eight or more cards in their graveyard, Rogues you control get +1/+0.',
      'creature',
    );
    expect(JSON.stringify(parsedFace)).toContain('"cardsInGraveyard"');
    expect(JSON.stringify(parsedFace)).toContain('"anOpponent"');
  });

  test('a kind of card in the graveyard is not read', () => {
    expect(
      dropped(
        'As long as an opponent has eight or more creature cards in their graveyard, Rogues you control get +1/+0.',
        'creature',
      ),
    ).toBeDefined();
  });

  const game = (...yards: number[]) => {
    let s = scenario({ seats: yards.length })
      .define(THIEF)
      .define(ROGUE)
      .define(BEAR)
      .seat(0)
      .battlefield(THIEF.name)
      .battlefield(ROGUE.name)
      .battlefield(BEAR.name)
      .library(...FILLER);
    for (let i = 1; i < yards.length; i += 1) {
      s = s
        .seat(i)
        .graveyard(...cardsIn(yards[i] ?? 0))
        .library(...FILLER);
    }
    return s.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('seven cards: no bonus; eight in the graveyard of one opponent: Rogues get +1/+0, other creatures do not', () => {
    const seven = game(0, 7);
    seven.expect.pt(ROGUE.name, 1, 1);
    const eight = game(0, 8);
    eight.expect.pt(ROGUE.name, 2, 1);
    eight.expect.pt(BEAR.name, 2, 2);
    eight.expect.invariants();
  });

  test('three seats: holds when any one opponent has eight, and is not the sum of the graveyards', () => {
    game(0, 5, 5).expect.pt(ROGUE.name, 1, 1);
    game(0, 2, 8).expect.pt(ROGUE.name, 2, 1);
    game(0, 8, 0).expect.pt(ROGUE.name, 2, 1);
  });

  test('your own graveyard does not count', () => {
    const g = scenario({ seats: 2 })
      .define(THIEF)
      .define(ROGUE)
      .seat(0)
      .battlefield(THIEF.name)
      .battlefield(ROGUE.name)
      .graveyard(...cardsIn(9))
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(ROGUE.name, 1, 1);
  });
});
