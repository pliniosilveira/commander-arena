// Issue 213 (Wade into Battle), group B: the lines of Arbiter of Knollridge, Faith's Fetters and Hostility, read to the engine's AST. Real Oracle lines are marked with their
// card; near misses are SYNTHETIC.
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

describe('the group B cards are fully supported (real corpus text)', () => {
  test.each(['Arbiter of Knollridge', "Faith's Fetters", 'Hostility'])('%s', (name) => {
    expect(imported(name).support.status).toBe('supported');
  });
});

describe('Arbiter of Knollridge: each life total becomes the highest', () => {
  test('lowers to setLifeTotal of every player to the greatest life total', () => {
    expect(imported('Arbiter of Knollridge').definition?.faces[0]?.abilities.at(-1)).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'setLifeTotal',
        player: { kind: 'eachPlayer' },
        amount: { kind: 'greatestLifeTotal', players: { kind: 'eachPlayer' } },
      },
    });
  });
});

describe("Faith's Fetters: activated abilities can't be activated unless they're mana abilities", () => {
  test('lowers to the two combat restrictions and the one that spares mana abilities', () => {
    const line =
      "Enchanted permanent can't attack or block, and its activated abilities can't be activated unless they're mana abilities.";
    const restrictions = readAll(line, 'enchantment', ['Aura']).abilities.map((a) =>
      a.kind === 'static' && a.static.kind === 'restriction' ? a.static.restriction : a.kind,
    );
    expect(restrictions).toEqual(['cantAttack', 'cantBlock', 'cantActivateNonManaAbilities']);
  });

  test.each([
    "Enchanted permanent can't attack or block, and its activated abilities can't be activated unless they're loyalty abilities.",
  ])('does not read %s', (line) => {
    expect(read(line, 'enchantment').unparsed).not.toEqual([]);
  });
});

describe('Hostility: damage of a spell to an opponent is prevented for tokens', () => {
  const LINE =
    'If a spell you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste for each 1 damage prevented this way.';

  test('lowers to a static prevention with a token for each 1 damage', () => {
    expect(readAll(LINE, 'creature').abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'preventDamageAround',
          scope: 'all',
          events: 'dealtByYourSpellsToOpponents',
          perPrevented: { token: expect.objectContaining({ kind: 'custom' }) },
        },
      },
    ]);
  });

  test.each([
    LINE.replace('a spell you control', 'a source you control'),
    LINE.replace('for each 1 damage', 'for each 2 damage'),
  ])('does not read %s', (line) => {
    expect(read(line, 'creature').unparsed).not.toEqual([]);
  });
});
