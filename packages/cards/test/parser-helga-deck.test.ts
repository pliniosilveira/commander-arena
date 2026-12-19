// Issue 1125 (Helga deck): the lines its cards needed, read to the engine's AST. Real Oracle lines are marked with their card; near misses are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const corpus = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const imported = (name: string) => {
  const card = corpus.find((c) => c.name === name);
  if (card === undefined) throw new Error(`no golden card ${name}`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

describe('the cards of issue 1125 this deck supports (real corpus text)', () => {
  test.each([
    'Keruga, the Macrosage',
    'Thryx, the Sudden Storm',
    'Imoti, Celebrant of Bounty',
    'Hivespine Wolverine',
    'Lilysplash Mentor',
  ])('%s is fully supported', (name) => {
    expect(imported(name).support.status).toBe('supported');
  });
});

describe("Thryx, the Sudden Storm: cost {1} less and can't be countered", () => {
  const THRYX =
    "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be countered.";

  test("lowers to a cost reduction and a can't-be-countered static of the spells you cast", () => {
    const spells = { controller: 'you', manaValue: { cmp: 'atLeast', value: 5 } };
    expect(readAll(THRYX, 'creature').abilities).toEqual([
      { kind: 'static', static: { kind: 'costReduction', spells, amount: 1 } },
      {
        kind: 'static',
        static: { kind: 'spellsCantBeCountered', spells: { ...spells, wasCast: true } },
      },
    ]);
  });

  test.each([
    "Spells your opponents cast with mana value 5 or greater cost {1} less to cast and can't be countered.",
    "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be copied.",
  ])('is not read: %s', (text) => {
    expect(read(text, 'creature').unparsed).not.toEqual([]);
  });
});

describe('Imoti, Celebrant of Bounty: spells of mana value 6 or greater have cascade', () => {
  test('lowers to a grant of cascade to the spells you cast of mana value 6 or more', () => {
    expect(
      readAll('Spells you cast with mana value 6 or greater have cascade.', 'creature').abilities,
    ).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordToSpells',
          what: { controller: 'you', manaValue: { cmp: 'atLeast', value: 6 } },
          keyword: { kind: 'cascade' },
        },
      },
    ]);
  });

  test.each([
    'Spells you cast with mana value 6 or less have cascade.',
    'Spells your opponents cast with mana value 6 or greater have cascade.',
  ])('is not read: %s', (text) => {
    expect(read(text, 'creature').unparsed).not.toEqual([]);
  });
});

describe('Hivespine Wolverine: ~ fights target creature token', () => {
  test('the fight mode targets a creature token', () => {
    const modes = JSON.stringify(imported('Hivespine Wolverine').definition.faces[0]?.abilities);
    expect(modes).toContain('"kind":"fight"');
    expect(modes).toContain('"types":["creature"],"token":true');
  });
});
