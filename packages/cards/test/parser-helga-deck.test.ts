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
    "Kozilek's Unsealing",
    'Monstrous Vortex',
    'Dreamdew Entrancer',
    'Long River Lurker',
    'Helga, Skittish Seer',
    'Inga and Esika',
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

describe("Kozilek's Unsealing: a creature spell with mana value 4, 5, or 6", () => {
  test('the cast trigger reads the list as one of the mana values', () => {
    const [ability] = readAll(
      'Whenever you cast a creature spell with mana value 4, 5, or 6, draw a card.',
      'enchantment',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        by: 'you',
        filter: {
          types: ['creature'],
          anyOf: [
            { manaValue: { cmp: 'equal', value: 4 } },
            { manaValue: { cmp: 'equal', value: 5 } },
            { manaValue: { cmp: 'equal', value: 6 } },
          ],
        },
      },
    });
  });

  test.each([
    // SYNTHETIC near misses: no "or" before the last number, or two numbers only.
    'Whenever you cast a creature spell with mana value 4, 5, 6, draw a card.',
    'Whenever you cast a creature spell with mana value 4, or 5, draw a card.',
  ])('is not read: %s', (text) => {
    expect(read(text, 'enchantment').unparsed).not.toEqual([]);
  });
});

describe('Monstrous Vortex: a creature spell with power 5 or greater', () => {
  test('the cast trigger reads the power of the creature spell', () => {
    const [ability] = readAll(
      'Whenever you cast a creature spell with power 5 or greater, draw a card.',
      'enchantment',
    ).abilities;
    expect(ability).toMatchObject({
      trigger: {
        kind: 'castSpell',
        filter: { types: ['creature'], power: { cmp: 'atLeast', value: 5 } },
      },
    });
  });

  test.each([
    // SYNTHETIC: only a creature spell has a power to read.
    'Whenever you cast a spell with power 5 or greater, draw a card.',
    'Whenever you cast a noncreature spell with power 5 or greater, draw a card.',
  ])('is not read: %s', (text) => {
    expect(read(text, 'enchantment').unparsed).not.toEqual([]);
  });
});

describe('Helga, Skittish Seer: creature spells with a quality', () => {
  test('the mana ability lowers to creature spells with mana value 4 or greater or an {X}', () => {
    const card = imported('Helga, Skittish Seer');
    const mana = card.definition?.faces[0]?.abilities.find((a) => a.kind === 'mana');
    expect(mana?.kind === 'mana' ? mana.spendOnly : undefined).toEqual({
      types: ['creature'],
      qualities: [{ kind: 'manaValueAtLeast', value: 4 }, { kind: 'hasX' }],
    });
  });
});

describe('Inga and Esika: mana from creatures spent to cast it', () => {
  test('the intervening "if" counts only the mana of creature sources', () => {
    const card = imported('Inga and Esika');
    const trigger = card.definition?.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger?.kind === 'triggered' ? trigger.interveningIf : undefined).toEqual({
      kind: 'manaSpentAtLeast',
      count: 3,
      fromType: 'creature',
    });
  });
});
