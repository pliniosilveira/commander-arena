// The Fantastic Four deck, group B: "the number of colors among permanents you control and spells you've cast this turn" (CR 105.2 colors, 601.2i spells cast).
// The REAL Oracle text of First Family (golden corpus) goes through the grammar with no override and is played through applyAction.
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

describe('First Family: draw X and gain X, X the colors among your permanents and the spells you cast this turn', () => {
  const family = real('First Family');
  const board = () =>
    scenario()
      .define(family)
      .seat(0)
      .library(...LIBRARY)
      .hand(family.name, 'Lightning Bolt')
      .battlefield('Grizzly Bears')
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(family)).toEqual([]);
  });

  test("the spell's own colors count, and a green permanent adds nothing new: two colors", () => {
    const g = board();
    g.act(0).cast(family.name).pay();
    g.passAll();
    g.expect.life(0, 42);
    g.expect.zone('Island', 'hand', { count: 2 });
    g.expect.invariants();
  });

  test('a red spell cast earlier this turn is a third color (CR 601.2i), though it has resolved', () => {
    const g = board();
    g.act(0)
      .cast('Lightning Bolt', { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.act(0).cast(family.name).pay();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone('Island', 'hand', { count: 3 });
    g.expect.invariants();
  });
});

describe('the wording is read only as the Oracle text has it', () => {
  test.each([
    'You draw X cards, where X is the number of colors among permanents you control and spells you cast this turn.',
    'You draw X cards, where X is the number of colors among permanents you control and spells your opponents have cast this turn.',
    "You draw X cards, where X is the number of colors among permanents you control and spells you've cast this game.",
  ])('"%s" is not read', (text) => {
    expect(dropped(text).text).toBe(text);
  });
});
