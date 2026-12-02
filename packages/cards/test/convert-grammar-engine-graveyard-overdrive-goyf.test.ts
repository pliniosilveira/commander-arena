// The Graveyard Overdrive deck (issue 116), group "goyfs": the REAL Oracle text of the Lhurgoyf family (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a
// card with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 208.2a, 604.3 (a characteristic-defining ability, in every zone), CR 205.2a (card types).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imp(name: string, text?: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const stored = fromGoldenCard(card);
  const [face, ...rest] = stored.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  return importCard(
    text === undefined ? stored : { ...stored, faces: [{ ...face, oracleText: text }, ...rest] },
    undefined,
    NO_OVERRIDES,
  );
}

function real(name: string): CardDefinition {
  const imported = imp(name);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

describe('Lhurgoyf: power is the creature cards in all graveyards, toughness that plus 1', () => {
  const NAME = 'Lhurgoyf';
  const start = (mine: string[], theirs: string[]) =>
    scenario()
      .seat(0)
      .define(real(NAME))
      .battlefield(NAME)
      .graveyard(...mine)
      .library('Plains', 'Plains')
      .seat(1)
      .graveyard(...theirs)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('empty graveyards make it 0/1', () => {
    start([], []).expect.pt(NAME, 0, 1);
  });

  test('creature cards of every player count, other cards do not', () => {
    const g = start(['Grizzly Bears', 'Lightning Bolt'], ['Llanowar Elves', 'Forest']);
    g.expect.pt(NAME, 2, 3);
  });

  test.each([
    'Lhurgoyf’s power is equal to the number of creature cards in all graveyards.',
    "~'s power is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 2.",
    "~'s power is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 0.",
    "~'s toughness is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 1.",
  ])('a wording the engine does not read stays unsupported: %s', (text) => {
    expect(imp(NAME, text).support.status).toBe('unsupported');
  });
});

describe('Polygoyf, Pyrogoyf: power is the card types among cards in all graveyards', () => {
  for (const name of ['Polygoyf', 'Pyrogoyf']) {
    test(`${name} counts each card type once across all graveyards (CR 205.2a)`, () => {
      const g = scenario()
        .seat(0)
        .define(real(name))
        .battlefield(name)
        .graveyard('Grizzly Bears', 'Lightning Bolt')
        .library('Plains', 'Plains')
        .seat(1)
        .graveyard('Llanowar Elves', 'Forest')
        .library('Plains', 'Plains')
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      // creature, instant, land = 3
      g.expect.pt(name, 3, 4);
    });
  }
});

describe('Lhurgoyf with three seats', () => {
  test('the creature cards of every player count, not only the opponent', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(real('Lhurgoyf'))
      .battlefield('Lhurgoyf')
      .library('Plains', 'Plains')
      .seat(1)
      .graveyard('Grizzly Bears')
      .library('Plains', 'Plains')
      .seat(2)
      .graveyard('Llanowar Elves', 'Grizzly Bears')
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.pt('Lhurgoyf', 3, 4);
  });
});
