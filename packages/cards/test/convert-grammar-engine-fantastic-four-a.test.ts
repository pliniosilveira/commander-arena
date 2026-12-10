// The Fantastic Four deck, group A: "At the beginning of combat on your turn, if you've cast a noncreature spell this turn, ..." (CR 603.4 intervening "if", 601.2i spells cast,
// 205.2a card types). The REAL Oracle text of The Thing (golden corpus) goes through the grammar with no override and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const LIBRARY = Array.from({ length: 12 }, () => 'Island');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('The Thing: four +1/+1 counters at the beginning of combat if you cast a noncreature spell', () => {
  const thing = real('The Thing');
  const board = () =>
    scenario()
      .define(thing)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BEARS)
      .battlefield(thing.name)
      .battlefield('Mountain', { count: 3 })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(thing)).toEqual([]);
  });

  test('a noncreature spell cast this turn: four counters (CR 603.4, 601.2i)', () => {
    const g = board();
    g.act(0)
      .cast(BOLT, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.counters(thing.name, { '+1/+1': 4 });
    g.expect.invariants();
  });

  test('no spell cast: the trigger does not trigger', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    g.expect.counters(thing.name, {});
  });

  test('a creature spell is not a noncreature spell', () => {
    const g = board();
    g.act(0).cast(BEARS).pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.expect.counters(thing.name, {});
  });
});

describe('the wording is read only as the Oracle text has it', () => {
  test.each([
    "At the beginning of combat on your turn, if you've cast a noncreature spells this turn, draw a card.",
    "At the beginning of combat on your turn, if you've cast a noncreature spell this game, draw a card.",
  ])('"%s" is not read', (text) => {
    expect(dropped(text, 'creature').text).toBe(text);
  });
});
